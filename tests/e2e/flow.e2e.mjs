// End-to-end test in a real browser. Every action is done with the space bar only,
// waiting for the scan highlight like a switch user would. Then the sound switch is
// tested with Chrome's fake microphone playing a file of short taps.
//
// Run: python -m http.server 5173 -d app   (in another terminal)
//      python tests/e2e/make-claps.py tests/e2e/claps.wav
//      node tests/e2e/flow.e2e.mjs
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import path from 'node:path';

const BASE = process.env.BASE || 'http://localhost:5173/';
const claps = path.resolve(process.env.CLAPS || 'tests/e2e/claps.wav');

const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${claps}`, '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(`${BASE}?demo&quiet&interval=250`);
await page.waitForFunction(() => window.oneswitch);

// wait until the highlight is on the item with this id, then press space once
async function pick(id) {
  await page.waitForFunction(
    (id) => {
      const o = window.oneswitch;
      return !o.scanner.paused && o.ui.items[o.scanner.index]?.id === id;
    },
    id,
    { timeout: 15000 },
  );
  await page.keyboard.press('Space');
  await page.waitForTimeout(60);
}

async function pickIndex(i) {
  await page.waitForFunction((i) => !window.oneswitch.scanner.paused && window.oneswitch.scanner.index === i, i, { timeout: 15000 });
  await page.keyboard.press('Space');
  await page.waitForTimeout(60);
}

async function typeKey(key) {
  const where = await page.evaluate((key) => {
    const rows = window.oneswitch.ui.kb.rows;
    for (let r = 0; r < rows.length; r++) {
      const c = rows[r].indexOf(key);
      if (c !== -1) return { r, c };
    }
    return null;
  }, key);
  assert.ok(where, `key ${key} on keyboard`);
  await pickIndex(where.r);
  await pickIndex(where.c);
}

const screen = () => page.evaluate(() => window.oneswitch.ui.screen);
const t0 = Date.now();

// 1. mark a step done, then undo it
await pick('done_step');
assert.match(await page.textContent('#context h1'), /Read for 10 minutes/);
await pick('undo');
assert.match(await page.textContent('#context h1'), /Open your notes or book/);
console.log('ok  done + undo');

// 2. add a task in my own words with the scanning keyboard, using one prediction
await pick('add');
await pick('type:custom');
assert.equal(await screen(), 'keyboard');
for (const k of ['c', 'a', 'l', 'l', 'space', 'm', 'o', 'm']) await typeKey(k);
assert.equal(await page.evaluate(() => window.oneswitch.ui.kb.text), 'call mom');
await typeKey('space');
await typeKey('t');
await typeKey('o');
await typeKey('m');
// "tom" -> the prediction row should offer "tomorrow"
await typeKey('word:tomorrow');
await typeKey('done');
assert.equal(await screen(), 'home');
const titles = await page.evaluate(() => window.oneswitch.state.tasks.map((t) => t.title));
assert.ok(titles.includes('Call mom tomorrow'), titles.join(', '));
const toast = await page.textContent('#toast');
assert.match(toast, /Added "Call mom tomorrow" · \d+ presses/);
console.log('ok  add task by scanning keyboard:', toast);

// 3. tell someone I'm stuck
await pick('stuck');
await pick('m_stuck');
await pick('to:My helper');
assert.equal(await screen(), 'msg_out');
assert.match(await page.textContent('.msg'), /I'm stuck on "Open your notes or book"/);
await pick('home');
console.log('ok  stuck message');

// 4. focus timer starts paused-scanning, a press opens the menu
await pick('focus');
assert.equal(await screen(), 'focus');
assert.equal(await page.evaluate(() => window.oneswitch.scanner.paused), true);
await page.keyboard.press('Space');
await pick('end');
console.log('ok  focus');

// 5. scanning pauses after 3 idle loops
await page.waitForFunction(() => window.oneswitch.scanner.paused, null, { timeout: 20000 });
assert.equal(await page.isVisible('#banner'), true);
await page.keyboard.press('Space');
assert.equal(await page.evaluate(() => window.oneswitch.scanner.paused), false);
console.log('ok  idle pause and resume');

// 6. benchmark page renders numbers
await pick('settings');
await pick('bench');
assert.match(await page.textContent('#context h1'), /[\d.]+× less waiting/);
await pick('back');
console.log('ok  benchmark');

// 7. sound switch: calibrate on 3 s of room noise, then each tap is a press
await pick('input');
const before = await page.evaluate(() => window.oneswitch.state.stats.presses);
await pick('in:sound');
await page.waitForTimeout(2500);
const duringQuiet = await page.evaluate(() => window.oneswitch.state.stats.presses);
await page.waitForTimeout(5000);
const after = await page.evaluate(() => window.oneswitch.state.stats.presses);
assert.ok(after - duringQuiet >= 2, `sound presses: ${after - duringQuiet}`);
console.log(`ok  sound switch: ${after - duringQuiet} presses from taps (quiet period: ${duringQuiet - before - 1})`);

assert.deepEqual(errors, []);
console.log(`\nall e2e checks passed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await browser.close();
