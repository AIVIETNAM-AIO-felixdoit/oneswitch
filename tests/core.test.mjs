import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Scanner, SpeedTuner } from '../app/js/scanner.js';
import { HoldDetector, LoudnessDetector, gestureScore, rms } from '../app/js/detect.js';
import { rankItems, learn, predictWords, rememberWords } from '../app/js/predict.js';
import { buildRows, applyKey, typingCost, currentWord } from '../app/js/keyboard.js';
import * as S from '../app/js/store.js';
import { homeItems, messageTemplates, ranked } from '../app/js/screens.js';
import { runBenchmark } from '../app/js/sim.js';

test('scanner moves through items and the first item waits longer', () => {
  const s = new Scanner({ interval: 1000, firstDwell: 1.5 });
  s.reset(3, 0);
  s.tick(1400);
  assert.equal(s.index, 0);
  s.tick(1500);
  assert.equal(s.index, 1);
  s.tick(2500);
  assert.equal(s.index, 2);
  const r = s.press(2700);
  assert.equal(r.type, 'select');
  assert.equal(r.index, 2);
  assert.ok(Math.abs(r.fraction - 0.2) < 1e-9);
});

test('scanner pauses after maxLoops with no press, and a press resumes at the top', () => {
  const s = new Scanner({ interval: 100, firstDwell: 1, maxLoops: 2 });
  s.reset(2, 0);
  s.tick(10_000); // a long gap, like a background tab
  assert.equal(s.paused, true);
  assert.deepEqual(s.press(10_001), { type: 'resume' });
  assert.equal(s.index, 0);
  assert.equal(s.paused, false);
});

test('timeToSelect matches what the scanner actually does', () => {
  for (const i of [0, 1, 4]) {
    const s = new Scanner({ interval: 800 });
    s.reset(6, 0);
    const t = Scanner.timeToSelect(i, 800);
    s.tick(t - 1);
    assert.equal(s.index, i, `item ${i} is highlighted just before its dwell ends`);
  }
});

test('speed tuner slows down after two undos and speeds up after clean early presses', () => {
  const t = new SpeedTuner({ interval: 1000 });
  t.record({ miss: false, fraction: 0.8 });
  const slow = t.record({ miss: true }) || t.record({ miss: true });
  assert.equal(slow.change, 'slower');
  assert.equal(t.interval, 1150);
  let fast = null;
  for (let i = 0; i < 6; i++) fast = t.record({ miss: false, fraction: 0.3 }) || fast;
  assert.equal(fast.change, 'faster');
  assert.equal(t.interval, Math.round(1150 * 0.93));
});

test('long blink fires once; a natural blink does not', () => {
  const d = new HoldDetector({ threshold: 0.5, holdMs: 400 });
  // natural blink: 150 ms closed
  let fired = 0;
  for (let t = 0; t <= 150; t += 30) fired += d.update(0.9, t);
  fired += d.update(0.1, 180);
  assert.equal(fired, 0);
  // deliberate blink: 600 ms closed
  for (let t = 1000; t <= 1600; t += 30) fired += d.update(0.9, t);
  assert.equal(fired, 1);
  d.update(0.1, 1700);
  // refractory: another hold right away still needs the full hold time
  for (let t = 1750; t <= 2300; t += 30) fired += d.update(0.9, t);
  assert.equal(fired, 2);
});

test('sound switch calibrates to the room and ignores steady noise', () => {
  const d = new LoudnessDetector({ minLevel: 0.02 });
  const thr = d.calibrate(new Array(100).fill(0).map((_, i) => 0.01 + (i % 5) * 0.001));
  assert.ok(thr > 0.05 && thr < 0.06);
  let fired = 0;
  for (let t = 0; t < 1000; t += 16) fired += d.update(0.03, t); // fan noise
  assert.equal(fired, 0);
  for (let t = 1000; t < 1200; t += 16) fired += d.update(0.2, t); // a tap on the desk
  assert.equal(fired, 1);
  assert.equal(rms([0.5, -0.5]), 0.5);
});

test('gestureScore needs both eyes for a blink', () => {
  const cats = [
    { categoryName: 'eyeBlinkLeft', score: 0.9 },
    { categoryName: 'eyeBlinkRight', score: 0.2 },
    { categoryName: 'browInnerUp', score: 0.7 },
  ];
  assert.equal(gestureScore(cats, 'blink'), 0.2);
  assert.equal(gestureScore(cats, 'brows'), 0.7);
  assert.equal(gestureScore(cats, 'mouth'), 0);
});

test('ranking moves learned choices up but keeps pinned items in place', () => {
  const items = [
    { id: 'a', prior: 3 },
    { id: 'b', prior: 2 },
    { id: 'c', prior: 1 },
    { id: 'back', pin: 'last' },
    { id: 'undo', pin: 'first' },
  ];
  const counts = {};
  for (let i = 0; i < 3; i++) learn(counts, { screen: 'x', prev: 'home', id: 'c' });
  const out = rankItems(items, { counts, screen: 'x', prev: 'home' }).map((i) => i.id);
  assert.deepEqual(out, ['undo', 'c', 'a', 'b', 'back']);
});

test('word prediction prefers words the user has typed', () => {
  assert.ok(predictWords('ch').includes('chapter'));
  const h = rememberWords({}, 'Chem lab with Chen');
  h.chen = 5;
  assert.equal(predictWords('ch', h)[0], 'chen');
});

test('keyboard: predicted word replaces the partial word and adds a space', () => {
  assert.equal(currentWord('study bio'), 'bio');
  assert.equal(applyKey('study bio', 'word:biology'), 'study biology ');
  assert.equal(applyKey('a ', 'space'), 'a ');
  assert.equal(applyKey('ab', 'delete'), 'a');
  const rows = buildRows('ch');
  assert.ok(rows[0][0].startsWith('word:'));
  assert.equal(buildRows('')[0][0], 'space');
});

test('frequency keyboard with prediction beats QWERTY scanning', () => {
  const q = typingCost('call the pharmacy', { layout: 'qwerty', predict: false });
  const o = typingCost('call the pharmacy', { layout: 'oneswitch', predict: true });
  assert.ok(o.seconds < q.seconds / 2, `${o.seconds} vs ${q.seconds}`);
  assert.ok(o.presses < q.presses);
});

test('tasks: complete steps, finish, undo, skip', () => {
  const st = S.defaultState();
  st.tasks = S.demoTasks();
  const t = S.currentTask(st);
  assert.equal(S.nextStep(t).text, S.STEP_TEMPLATES.study[0]);
  const undo = S.completeStep(st, t);
  assert.equal(S.nextStep(t).text, S.STEP_TEMPLATES.study[1]);
  undo();
  assert.equal(S.nextStep(t).text, S.STEP_TEMPLATES.study[0]);
  for (let i = 0; i < 4; i++) S.completeStep(st, t);
  assert.equal(t.done, true);
  assert.equal(S.openTasks(st).length, 3);
  const first = S.currentTask(st);
  const undoSkip = S.skipTask(st, first);
  assert.notEqual(S.currentTask(st), first);
  undoSkip();
  assert.equal(S.currentTask(st), first);
});

test('store survives bad data and round-trips', () => {
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = v; } };
  mem.setItem('oneswitch.v1', '{not json');
  assert.equal(S.load(mem).tasks.length, 0);
  const st = S.defaultState();
  st.tasks.push(S.newTask('Read'));
  S.save(st, mem);
  assert.equal(S.load(mem).tasks[0].title, 'Read');
});

test('home screen puts "Done" first, and the stuck message names the step', () => {
  const st = S.defaultState();
  st.tasks = S.demoTasks();
  const items = ranked(homeItems(st), st, 'home', '');
  assert.equal(items[0].id, 'done_step');
  const m = messageTemplates(st, 'stuck')[0];
  assert.match(m.text, /Open your notes or book/);
});

test('benchmark: OneSwitch needs less time than the baseline for every task', () => {
  const r = runBenchmark({ interval: 1000 });
  assert.equal(r.rows.length, 4);
  for (const row of r.rows) assert.ok(row.oneswitch.seconds < row.baseline.seconds, row.task);
  assert.ok(r.total.base / r.total.one > 5);
});
