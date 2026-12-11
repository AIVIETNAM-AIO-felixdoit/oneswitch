import { Scanner, SpeedTuner } from './scanner.js';
import { learn, rememberWords } from './predict.js';
import { buildRows, applyKey, keyLabel } from './keyboard.js';
import * as S from './store.js';
import * as M from './screens.js';
import { SwitchHub } from './switches.js';
import { speak, stopSpeaking, chime, muteAll } from './speech.js';
import { runBenchmark } from './sim.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

let state = S.load();
if (params.has('demo')) {
  state = S.defaultState();
  state.onboarded = true;
  state.tasks = S.demoTasks();
  state.currentId = state.tasks[0].id;
  if (params.has('quiet')) state.settings.speech = false;
}
// ?quiet silences every voice and sound (automated tests, screen recordings)
if (params.has('quiet')) muteAll();
if (params.get('interval')) state.settings.interval = Number(params.get('interval'));

const scanner = new Scanner({ interval: state.settings.interval });
const tuner = new SpeedTuner({ interval: state.settings.interval });

const ui = {
  screen: 'home',
  prev: '',
  items: [],
  ctx: {}, // per-screen data
  flow: null, // { what, presses, start }
  undo: null, // { label, fn }
  focus: null, // { endAt, left, running, timer }
  kb: null, // { text, rows, mode, row, onDone, onCancel }
};

const persist = () => S.save(state);

// ---------- rendering ----------

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
  document.documentElement.dataset.size = state.settings.size;
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function toast(text, ms = 3200) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), ms);
}

function startFlow(what) {
  // the press that opened the flow counts too
  ui.flow = { what, presses: 1, start: performance.now() };
}

function finishFlow(text) {
  const f = ui.flow;
  ui.flow = null;
  if (!f) return toast(text);
  const secs = Math.round((performance.now() - f.start) / 1000);
  const msg = `${text} · ${f.presses} press${f.presses === 1 ? '' : 'es'}, ${secs} s`;
  toast(msg, 4200);
  state.stats.log.unshift({ what: f.what, presses: f.presses, secs, at: Date.now() });
  state.stats.log = state.stats.log.slice(0, 50);
}

function contextHTML() {
  const task = S.currentTask(state);
  const step = S.nextStep(task);
  switch (ui.screen) {
    case 'onboard':
      return `<p class="kicker">Welcome</p><h1>One switch runs everything here.</h1>
        <p class="lead">A yellow highlight moves down the list. Press when it reaches what you want. Pick the switch you will use. Space bar and tapping the screen always work too.</p>`;
    case 'home': {
      if (!task) return `<p class="kicker">Nothing planned</p><h1>Add one thing you want to get done.</h1>`;
      const total = task.steps.length;
      const doneN = task.steps.filter((s) => s.done).length;
      const dots = task.steps.map((s) => `<i class="${s.done ? 'on' : s === step ? 'now' : ''}"></i>`).join('');
      return `<p class="kicker">${esc(task.title)}</p>
        <h1 class="step">${esc(step.text)}</h1>
        <div class="dots" aria-label="Step ${doneN + 1} of ${total}">${dots}<span>Step ${doneN + 1} of ${total}</span></div>`;
    }
    case 'tasks':
      return `<p class="kicker">All tasks</p><h1>${S.openTasks(state).length} open</h1>`;
    case 'add_type':
      return `<p class="kicker">Add a task</p><h1>What kind of task?</h1>`;
    case 'add_subject':
      return `<p class="kicker">Add a task</p><h1>${esc(ui.ctx.type.verb)} what?</h1>`;
    case 'add_steps': {
      const steps = S.STEP_TEMPLATES[ui.ctx.type.id] || [];
      return `<p class="kicker">${esc(ui.ctx.title)}</p><h1>Break it into small steps?</h1>
        <ol class="preview">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
    }
    case 'keyboard':
      return `<p class="kicker">${esc(ui.kb.prompt)}</p><h1 class="typed">${esc(ui.kb.text)}<b class="caret"></b></h1>`;
    case 'focus': {
      const f = ui.focus;
      const m = Math.floor(f.left / 60);
      const s = String(f.left % 60).padStart(2, '0');
      return `<p class="kicker">Focus · ${esc(task ? task.title : '')}</p>
        <div class="timer" role="timer">${m}:${s}</div>
        <h1 class="step small">${esc(step ? step.text : '')}</h1>`;
    }
    case 'msg_pick':
      return `<p class="kicker">Tell someone</p><h1>Which message?</h1>`;
    case 'msg_to':
      return `<p class="kicker">Tell someone</p><h1>Who to?</h1><p class="lead">${esc(ui.ctx.text)}</p>`;
    case 'msg_out':
      return `<p class="kicker">To ${esc(ui.ctx.to)}</p><blockquote class="msg">${esc(ui.ctx.text)}</blockquote>`;
    case 'settings':
      return `<p class="kicker">Settings</p><h1>Change how it works</h1>
        <p class="lead">${state.stats.stepsDone} steps done · ${state.stats.presses} presses so far</p>`;
    case 'input':
      return `<p class="kicker">Your switch</p><h1>How do you want to press?</h1>`;
    case 'bench':
      return benchHTML();
    default:
      return '';
  }
}

function benchHTML() {
  const r = runBenchmark({ interval: 1000 });
  const max = Math.max(...r.rows.map((x) => x.baseline.seconds)) / 0.72;
  const pr = (n) => `${n} press${n === 1 ? '' : 'es'}`;
  const rows = r.rows
    .map(
      (x) => `<div class="brow"><div class="bname">${esc(x.task)}</div>
      <div class="bbar one" style="--w:${(x.oneswitch.seconds / max) * 100}%"><span>${x.oneswitch.seconds.toFixed(1)} s · ${pr(x.oneswitch.presses)}</span></div>
      <div class="bbar base" style="--w:${(x.baseline.seconds / max) * 100}%"><span>${x.baseline.seconds.toFixed(1)} s · ${pr(x.baseline.presses)}</span></div></div>`,
    )
    .join('');
  return `<p class="kicker">Model, 1 s scan step</p><h1>${(r.total.base / r.total.one).toFixed(1)}× less waiting</h1>
    <div class="legend"><span class="k one"></span>OneSwitch <span class="k base"></span>Typical to-do app with switch scanning</div>
    <div class="bench">${rows}</div>`;
}

function renderList() {
  const list = $('list');
  list.innerHTML = ui.items
    .map(
      (it, i) => `<li><button class="item" data-i="${i}" type="button">
        <span class="num" aria-hidden="true">${i + 1}</span>
        <span class="label">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>
        <span class="bar" aria-hidden="true"></span></button></li>`,
    )
    .join('');
}

function renderKeyboard() {
  const kb = ui.kb;
  $('kb').innerHTML = kb.rows
    .map(
      (row, r) =>
        `<div class="krow ${row[0].startsWith('word:') ? 'pred' : ''}" data-r="${r}">${row
          .map((k, c) => `<button class="key k-${k.replace(/[^a-z0-9]/gi, '')}" data-r="${r}" data-c="${c}" type="button">${esc(keyLabel(k))}</button>`)
          .join('')}${kb.mode === 'cells' && kb.row === r ? `<button class="key kback" type="button" data-r="${r}" data-c="${row.length}">↩ Rows</button>` : ''}</div>`,
    )
    .join('');
}

function show(screen, ctx = {}) {
  ui.prev = ui.screen === screen ? ui.prev : ui.screen;
  ui.screen = screen;
  ui.ctx = { ...ui.ctx, ...ctx };
  let items = [];
  switch (screen) {
    case 'onboard':
      items = M.inputItems(false);
      break;
    case 'home':
      items = M.homeItems(state);
      break;
    case 'tasks':
      items = M.taskItems(state, ui.ctx.page || 0);
      break;
    case 'add_type':
      items = M.typeItems();
      break;
    case 'add_subject':
      items = M.subjectItems(state, ui.ctx.type.id);
      break;
    case 'add_steps':
      items = M.stepItems(ui.ctx.type.id);
      break;
    case 'focus':
      items = M.focusItems(ui.focus.running);
      break;
    case 'msg_pick':
      items = M.messageItems(state, ui.ctx.hint);
      break;
    case 'msg_to':
      items = M.recipientItems(state);
      break;
    case 'msg_out':
      items = M.outItems(!!navigator.share);
      break;
    case 'settings':
      items = M.settingsItems(state);
      break;
    case 'input':
      items = M.inputItems(true);
      break;
    case 'bench':
      items = [{ id: 'back', label: 'Back', pin: 'last' }];
      break;
  }
  items = M.ranked(items, state, screen, ui.prev);
  if (ui.undo && screen === 'home') items.unshift({ id: 'undo', label: `Undo: ${ui.undo.label}`, pin: 'first' });
  ui.items = items;
  document.body.dataset.screen = screen;
  $('kb').hidden = true;
  $('list').hidden = false;
  $('context').innerHTML = contextHTML();
  renderList();
  scanner.reset(items.length, performance.now());
  if (screen === 'focus' && ui.focus.running) {
    scanner.paused = true;
    setBanner('Focusing. Press your switch to open the menu.');
  } else setBanner('');
  highlight(true);
}

// ---------- keyboard screen ----------

function openKeyboard(prompt, onDone, onCancel) {
  ui.prev = ui.screen;
  ui.screen = 'keyboard';
  document.body.dataset.screen = 'keyboard';
  ui.kb = { prompt, text: '', rows: [], mode: 'rows', row: 0, onDone, onCancel };
  kbRefresh();
}

function kbRefresh() {
  const kb = ui.kb;
  kb.rows = buildRows(kb.text, state.words);
  if (kb.mode === 'cells' && kb.row >= kb.rows.length) kb.mode = 'rows';
  $('context').innerHTML = contextHTML();
  $('list').hidden = true;
  $('kb').hidden = false;
  renderKeyboard();
  const n = kb.mode === 'rows' ? kb.rows.length : kb.rows[kb.row].length + 1;
  ui.items = new Array(n).fill(0).map((_, i) => ({ id: `k${i}` }));
  scanner.reset(n, performance.now());
  setBanner('');
  highlight(true);
}

function kbSelect(index) {
  const kb = ui.kb;
  if (kb.mode === 'rows') {
    kb.mode = 'cells';
    kb.row = index;
    return kbRefresh();
  }
  const row = kb.rows[kb.row];
  kb.mode = 'rows';
  if (index >= row.length) return kbRefresh(); // back to rows
  const key = row[index];
  if (key === 'done') {
    const text = kb.text.trim();
    if (!text) return kbRefresh();
    rememberWords(state.words, text);
    return kb.onDone(text);
  }
  if (key === 'cancel') return kb.onCancel();
  kb.text = applyKey(kb.text, key);
  if (state.settings.speech) speak(key.startsWith('word:') ? key.slice(5) : key === 'space' ? 'space' : key === 'delete' ? 'delete' : key);
  kbRefresh();
}

// ---------- highlight, scanning loop ----------

function setBanner(text) {
  $('banner').textContent = text;
  $('banner').hidden = !text;
}

function highlight(announce) {
  document.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
  if (scanner.paused) return;
  let el;
  let say = '';
  if (ui.screen === 'keyboard') {
    const kb = ui.kb;
    if (kb.mode === 'rows') {
      el = $('kb').querySelector(`.krow[data-r="${scanner.index}"]`);
      say = kb.rows[scanner.index].slice(0, 3).map(keyLabel).join(' ');
    } else {
      el = $('kb').querySelector(`.key[data-r="${kb.row}"][data-c="${scanner.index}"]`);
      say = scanner.index < kb.rows[kb.row].length ? keyLabel(kb.rows[kb.row][scanner.index]) : 'back to rows';
    }
  } else {
    el = $('list').querySelector(`.item[data-i="${scanner.index}"]`);
    const it = ui.items[scanner.index];
    say = it ? it.speak || it.label : '';
  }
  if (!el) return;
  el.classList.add('hl');
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  if (announce) {
    $('live').textContent = say;
    if (state.settings.speech) speak(say);
  }
}

function frame(now) {
  if (scanner.tick(now)) {
    highlight(true);
    if (scanner.paused) {
      stopSpeaking();
      setBanner(ui.screen === 'focus' ? 'Focusing. Press your switch to open the menu.' : 'Scanning paused. Press your switch to start again.');
    }
  }
  document.documentElement.style.setProperty('--p', scanner.progress(now).toFixed(3));
  requestAnimationFrame(frame);
}

// ---------- input ----------

function countPress() {
  state.stats.presses += 1;
  if (ui.flow) ui.flow.presses += 1;
  $('presscount').textContent = state.stats.presses;
}

// Optional on-screen press indicator (?keys) for demos and for a helper watching.
const hud = params.has('keys') ? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'presshud' })) : null;
function showPress(source) {
  if (!hud) return;
  hud.textContent = { key: 'SPACE', tap: 'TAP', sound: 'SOUND', blink: 'BLINK', brows: 'EYEBROWS', mouth: 'MOUTH', test: 'SPACE' }[source] || 'PRESS';
  hud.classList.remove('go');
  void hud.offsetWidth;
  hud.classList.add('go');
}

function onPress(source) {
  countPress();
  showPress(source);
  const flash = $('pressflash');
  flash.classList.remove('go');
  void flash.offsetWidth;
  flash.classList.add('go');
  const r = scanner.press(performance.now());
  if (r.type === 'resume') {
    setBanner('');
    highlight(true);
    return;
  }
  if (r.type === 'select') select(r.index, r.fraction);
}

function onDirect(index) {
  if (index >= ui.items.length) return;
  countPress();
  select(index, 0);
}

document.addEventListener('click', (e) => {
  const item = e.target.closest('.item');
  const key = e.target.closest('.key');
  if (item) onDirect(Number(item.dataset.i));
  else if (key && ui.screen === 'keyboard') {
    // direct pick on the on-screen keyboard: jump straight to that key
    const r = Number(key.dataset.r);
    const c = Number(key.dataset.c);
    countPress();
    ui.kb.mode = 'cells';
    ui.kb.row = r;
    kbSelect(c);
  }
});

function select(index, fraction) {
  if (ui.screen === 'keyboard') {
    chime('press');
    return kbSelect(index);
  }
  const item = ui.items[index];
  if (!item) return;
  const miss = item.id === 'undo';
  const change = tuner.record({ miss, fraction });
  if (change) {
    state.settings.interval = tuner.interval;
    scanner.interval = tuner.interval;
    toast(change.change === 'slower' ? `Scanning a bit slower (${(tuner.interval / 1000).toFixed(1)} s) after two undos` : `You're quick, scanning a bit faster (${(tuner.interval / 1000).toFixed(1)} s)`);
  }
  learn(state.counts, { screen: ui.screen, prev: ui.prev, id: item.id });
  if (!miss) ui.undo = null;
  chime('press');
  act(item);
  persist();
}

// ---------- actions ----------

function setUndo(label, fn) {
  ui.undo = { label, fn };
}

function addTask(title, type, withSteps) {
  rememberWords(state.words, title);
  const steps = withSteps ? S.STEP_TEMPLATES[type.id] : null;
  const task = S.newTask(title, type.id, steps);
  state.tasks.push(task);
  if (!S.currentTask(state) || S.openTasks(state).length === 1) state.currentId = task.id;
  chime('done');
  finishFlow(`Added "${title}"`);
  if (state.settings.speech) speak(`Added ${title}`);
  setUndo(`add "${title}"`, () => {
    state.tasks = state.tasks.filter((t) => t !== task);
  });
  show('home');
}

function startFocus(minutes = 15) {
  clearInterval(ui.focus?.timer);
  ui.focus = { left: minutes * 60, minutes, running: true, timer: null };
  ui.focus.timer = setInterval(() => {
    if (!ui.focus.running) return;
    ui.focus.left -= 1;
    if (ui.screen === 'focus') {
      const t = document.querySelector('.timer');
      if (t) t.textContent = `${Math.floor(ui.focus.left / 60)}:${String(ui.focus.left % 60).padStart(2, '0')}`;
    }
    if (ui.focus.left <= 0) {
      clearInterval(ui.focus.timer);
      state.stats.focusMinutes += ui.focus.minutes;
      ui.focus.running = false;
      chime('done');
      speak('Focus time is up. Nice work.');
      persist();
      show('focus');
    }
  }, 1000);
  show('focus');
}

function endFocus() {
  if (ui.focus) {
    clearInterval(ui.focus.timer);
    const used = Math.round((ui.focus.minutes * 60 - ui.focus.left) / 60);
    state.stats.focusMinutes += Math.max(0, used);
  }
  ui.focus = null;
}

function doneStep() {
  const task = S.currentTask(state);
  if (!task) return show('home');
  const step = S.nextStep(task);
  const undo = S.completeStep(state, task);
  chime('done');
  const finished = task.done;
  if (finished) {
    toast(`Task finished: ${task.title}`);
    if (state.settings.speech) speak(`Task finished. ${task.title}.`);
    state.currentId = S.openTasks(state)[0]?.id ?? null;
  } else {
    toast(`Done: ${step.text}`);
    if (state.settings.speech) speak(`Done. Next: ${S.nextStep(task).text}`);
  }
  setUndo(`done "${step.text.slice(0, 24)}"`, () => {
    undo();
    state.currentId = task.id;
  });
  show('home');
}

async function chooseInput(kind) {
  state.settings.input = kind;
  persist();
  updateInputChip();
  await hub.setInput(kind);
}

function act(item) {
  const id = item.id;
  if (id === 'undo') {
    ui.undo?.fn();
    toast('Undone');
    ui.undo = null;
    return show('home');
  }
  if (id === 'back') {
    if (ui.screen === 'add_steps') return show('add_subject');
    if (['msg_to'].includes(ui.screen)) return show('msg_pick');
    if (['bench', 'input'].includes(ui.screen)) return show('settings');
    if (ui.screen === 'add_subject') return show('add_type');
    ui.flow = null;
    return show('home');
  }
  if (id.startsWith('in:')) {
    const kind = id.slice(3);
    const first = ui.screen === 'onboard';
    chooseInput(kind);
    if (first) {
      state.onboarded = true;
      persist();
    }
    return show(first ? 'home' : 'settings');
  }
  switch (ui.screen) {
    case 'home':
    case 'focus':
      if (id === 'done_step') {
        if (ui.screen === 'focus' && ui.focus?.running) {
          doneStep();
          const task = S.currentTask(state);
          if (task) return show('focus');
          endFocus();
          return show('home');
        }
        if (ui.screen === 'focus') endFocus();
        return doneStep();
      }
      if (id === 'focus') return startFocus(15);
      if (id === 'pause') {
        ui.focus.running = !ui.focus.running;
        return show('focus');
      }
      if (id === 'end') {
        endFocus();
        return show('home');
      }
      if (id === 'stuck') {
        startFlow('message');
        return show('msg_pick', { hint: 'stuck' });
      }
      if (id === 'later') {
        const task = S.currentTask(state);
        const undo = S.skipTask(state, task);
        setUndo('skip', undo);
        toast(`Moved "${task.title}" to later`);
        return show('home');
      }
      if (id === 'tasks') return show('tasks', { page: 0 });
      if (id === 'add') {
        startFlow('add');
        return show('add_type');
      }
      if (id === 'settings') return show('settings');
      if (id === 'demo') return loadDemo();
      break;
    case 'tasks':
      if (id.startsWith('task:')) {
        state.currentId = id.slice(5);
        return show('home');
      }
      if (id === 'add') {
        startFlow('add');
        return show('add_type');
      }
      if (id === 'more') return show('tasks', { page: (ui.ctx.page || 0) + 1 });
      break;
    case 'add_type': {
      const type = S.TYPES.find((t) => `type:${t.id}` === id);
      if (type.id === 'custom') {
        return openKeyboard(
          'Type your task',
          (text) => addTask(text[0].toUpperCase() + text.slice(1), type, false),
          () => show('add_type'),
        );
      }
      if (type.id === 'break') return show('add_steps', { type, title: 'Take a break' });
      return show('add_subject', { type });
    }
    case 'add_subject': {
      const type = ui.ctx.type;
      if (id.startsWith('subj:')) return show('add_steps', { title: `${type.verb} ${id.slice(5)}` });
      if (id === 'type_it') {
        return openKeyboard(
          `${type.verb} …`,
          (text) => {
            const subj = text.replace(/\b\w/g, (c) => c.toUpperCase());
            const list = state.subjects[type.id] || (state.subjects[type.id] = []);
            state.subjects[type.id] = [subj, ...list.filter((s) => s !== subj)].slice(0, 6);
            ui.ctx.title = `${type.verb} ${subj}`;
            show('add_steps');
          },
          () => show('add_subject'),
        );
      }
      break;
    }
    case 'add_steps':
      return addTask(ui.ctx.title, ui.ctx.type, id === 'steps_yes');
    case 'msg_pick': {
      const m = M.messageTemplates(state, ui.ctx.hint).find((x) => x.id === id);
      if (state.settings.recipients.length === 1) return sendTo(state.settings.recipients[0], m.text);
      return show('msg_to', { text: m.text });
    }
    case 'msg_to':
      return sendTo(id.slice(3), ui.ctx.text);
    case 'msg_out':
      return outAction(id);
    case 'settings':
      return settingsAction(id);
  }
  show('home');
}

function sendTo(to, text) {
  show('msg_out', { to, text });
  finishFlow('Message ready');
  speak(text);
}

async function outAction(id) {
  const text = ui.ctx.text;
  if (id === 'speak') speak(text);
  if (id === 'copy') {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied. Paste it in any chat.');
    } catch {
      toast('Copy was blocked by the browser.');
    }
  }
  if (id === 'share') navigator.share?.({ text }).catch(() => {});
  if (id === 'email') location.href = `mailto:?subject=${encodeURIComponent('Quick note')}&body=${encodeURIComponent(text)}`;
  if (id === 'home') return show('home');
  show('msg_out');
}

function settingsAction(id) {
  const s = state.settings;
  if (id === 'slower' || id === 'faster') {
    s.interval = Math.max(500, Math.min(4000, Math.round(s.interval * (id === 'slower' ? 1.2 : 0.83))));
    scanner.interval = tuner.interval = s.interval;
    toast(`Scan step: ${(s.interval / 1000).toFixed(1)} s`);
  }
  if (id === 'speech') s.speech = !s.speech;
  if (id === 'theme') s.theme = s.theme === 'contrast' ? 'paper' : 'contrast';
  if (id === 'size') s.size = s.size === 'xl' ? 'large' : 'xl';
  if (id === 'input') return show('input');
  if (id === 'demo') return loadDemo();
  if (id === 'bench') return show('bench');
  applyTheme();
  persist();
  show('settings');
}

function loadDemo() {
  state.tasks = S.demoTasks();
  state.currentId = state.tasks[0].id;
  persist();
  toast('Loaded 4 example tasks');
  show('home');
}

// ---------- switch hub ----------

function updateInputChip() {
  const names = { key: 'Switch / tap', sound: 'Sound', blink: 'Long blink', brows: 'Eyebrows', mouth: 'Mouth' };
  $('inputchip').textContent = names[state.settings.input] || 'Switch';
}

const hub = new SwitchHub({
  onPress,
  onDirect,
  onStatus: ({ text, ok }) => {
    $('hint').textContent = ok ? `${text}. Space and tap always work.` : text;
    if (!ok) {
      state.settings.input = 'key';
      updateInputChip();
    }
  },
  onMeter: (m) => {
    const box = $('meter');
    if (!m) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.dataset.kind = m.kind;
    box.style.setProperty('--level', m.level.toFixed(3));
    box.style.setProperty('--thr', m.threshold.toFixed(3));
    box.style.setProperty('--charge', (m.charge || 0).toFixed(3));
    $('meterlabel').textContent = m.kind === 'camera' ? (m.face ? 'Face found' : 'Looking for a face…') : 'Sound level';
  },
});

// ---------- start ----------

applyTheme();
updateInputChip();
$('presscount').textContent = state.stats.presses;
if (!state.onboarded) show('onboard');
else {
  show('home');
  if (state.settings.input !== 'key') {
    // camera and mic need a user gesture in some browsers; offer it on first press
    const kind = state.settings.input;
    $('hint').textContent = `Press once to turn on your ${kind === 'sound' ? 'sound' : 'camera'} switch.`;
    const once = () => {
      hub.setInput(kind);
      document.removeEventListener('keydown', once);
      document.removeEventListener('pointerdown', once);
    };
    document.addEventListener('keydown', once);
    document.addEventListener('pointerdown', once);
  }
}
requestAnimationFrame(frame);

// for automated demos and tests
window.oneswitch = { state, ui, scanner, press: () => onPress('test') };
