// Press-and-time model: OneSwitch versus a typical to-do app used through
// operating-system switch scanning (one switch, auto-scan over every focusable element).
//
// Baseline app: TodoMVC (todomvc.com), the reference to-do app. With n todos its focusable
// elements in tab order are: new-todo input, toggle-all, then a checkbox and a delete button
// per todo, then three filter links and "Clear completed". Typing uses a QWERTY on-screen
// keyboard with row-column scanning and no word prediction.
//
// This is a model, not a user study. Both sides use the same scan timing (Scanner.timeToSelect).
import { Scanner } from './scanner.js';
import { typingCost } from './keyboard.js';
import { defaultState, demoTasks } from './store.js';
import { homeItems, typeItems, subjectItems, stepItems, messageItems, recipientItems, outItems, ranked } from './screens.js';

function pos(items, id) {
  const i = items.findIndex((x) => x.id === id);
  if (i === -1) throw new Error(`missing ${id}`);
  return i;
}

function walk(picks, interval) {
  let seconds = 0;
  for (const i of picks) seconds += Scanner.timeToSelect(i, interval) / 1000;
  return { presses: picks.length, seconds };
}

function add(a, b) {
  return { presses: a.presses + b.presses, seconds: a.seconds + b.seconds };
}

export function runBenchmark({ interval = 1000, todos = 8 } = {}) {
  const state = defaultState();
  state.tasks = demoTasks();
  const home = ranked(homeItems(state), state, 'home', '');
  const todoFocusables = (k) => 2 + 2 * k; // index of todo k's checkbox
  const avgTodoIndex = todoFocusables((todos - 1) / 2);
  const typeQwerty = (p) => typingCost(p, { layout: 'qwerty', interval, predict: false });
  const typeOne = (p) => typingCost(p, { layout: 'oneswitch', interval, predict: true });

  const rows = [];

  rows.push({
    task: 'Mark the next step as done',
    oneswitch: walk([pos(home, 'done_step')], interval),
    baseline: walk([avgTodoIndex], interval),
    note: `Baseline: checkbox of an average todo in a list of ${todos}`,
  });

  rows.push({
    task: 'Add "Study Biology" as a task',
    oneswitch: walk(
      [
        pos(home, 'add'),
        pos(ranked(typeItems(), state, 'add_type', ''), 'type:study'),
        pos(ranked(subjectItems(state, 'study'), state, 'add_subject', ''), 'subj:Biology'),
        pos(ranked(stepItems('study'), state, 'add_steps', ''), 'steps_yes'),
      ],
      interval,
    ),
    baseline: add(walk([0], interval), typeQwerty('study biology')),
    note: 'OneSwitch also splits it into 4 small steps',
  });

  rows.push({
    task: 'Add "Call the pharmacy" in your own words',
    oneswitch: add(
      walk([pos(home, 'add'), pos(ranked(typeItems(), state, 'add_type', ''), 'type:custom')], interval),
      typeOne('call the pharmacy'),
    ),
    baseline: add(walk([0], interval), typeQwerty('call the pharmacy')),
    note: 'Frequency keyboard with word prediction vs QWERTY',
  });

  rows.push({
    task: "Tell a helper you're stuck",
    oneswitch: walk(
      [
        pos(home, 'stuck'),
        pos(ranked(messageItems(state, 'stuck'), state, 'msg_pick', 'stuck'), 'm_stuck'),
        pos(ranked(recipientItems(state), state, 'msg_to', ''), `to:${state.settings.recipients[0]}`),
      ],
      interval,
    ),
    baseline: add(walk([0], interval), typeQwerty('i am stuck on biology can you help')),
    note: 'Baseline: typing the message in a chat box; OneSwitch also reads it aloud',
  });

  for (const r of rows) {
    r.savedSeconds = r.baseline.seconds - r.oneswitch.seconds;
    r.speedup = r.baseline.seconds / r.oneswitch.seconds;
  }
  const total = rows.reduce(
    (acc, r) => ({ one: acc.one + r.oneswitch.seconds, base: acc.base + r.baseline.seconds, p1: acc.p1 + r.oneswitch.presses, p0: acc.p0 + r.baseline.presses }),
    { one: 0, base: 0, p1: 0, p0: 0 },
  );
  return { interval, todos, rows, total };
}
