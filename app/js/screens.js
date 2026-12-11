// What each screen offers, as plain data. main.js turns ids into actions and the DOM.
// Keeping this pure lets the tests and the press-count benchmark use the exact same menus
// the app shows.
import { TYPES, STEP_TEMPLATES, currentTask, nextStep, openTasks } from './store.js';
import { rankItems } from './predict.js';

const short = (s, n = 38) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function homeItems(state) {
  const task = currentTask(state);
  if (!task) {
    return [
      { id: 'add', label: 'Add a task', prior: 5 },
      { id: 'demo', label: 'Load example tasks', prior: 2 },
      { id: 'settings', label: 'Settings and switch', prior: 1 },
    ];
  }
  const step = nextStep(task);
  return [
    { id: 'done_step', label: `Done: ${short(step.text)}`, speak: 'Done', prior: 10 },
    { id: 'focus', label: 'Focus 15 minutes on this', speak: 'Focus', prior: 8 },
    { id: 'stuck', label: "I'm stuck, tell someone", speak: 'Stuck', prior: 6 },
    { id: 'later', label: 'Not now, next task', speak: 'Next task', prior: 4 },
    { id: 'tasks', label: 'All tasks', prior: 3 },
    { id: 'add', label: 'Add a task', prior: 2 },
    { id: 'settings', label: 'Settings and switch', speak: 'Settings', prior: 1 },
  ];
}

export function taskItems(state, page = 0) {
  const open = openTasks(state);
  const per = 5;
  const slice = open.slice(page * per, page * per + per);
  const items = slice.map((t, i) => {
    const left = t.steps.filter((s) => !s.done).length;
    return { id: `task:${t.id}`, label: short(t.title, 34), sub: `${left} step${left === 1 ? '' : 's'} left`, speak: t.title, prior: 10 - i };
  });
  items.push({ id: 'add', label: 'Add a task', prior: 1 });
  if (open.length > (page + 1) * per) items.push({ id: 'more', label: 'More tasks', prior: 0.5 });
  items.push({ id: 'back', label: 'Back', pin: 'last' });
  return items;
}

export function typeItems() {
  return TYPES.map((t, i) => ({ id: `type:${t.id}`, label: t.label, prior: 6 - i })).concat({ id: 'back', label: 'Back', pin: 'last' });
}

export function subjectItems(state, type) {
  const recent = (state.subjects[type] || []).slice(0, 4);
  return recent
    .map((s, i) => ({ id: `subj:${s}`, label: s, prior: 5 - i }))
    .concat({ id: 'type_it', label: 'Type something else', speak: 'Type', prior: 0.5 }, { id: 'back', label: 'Back', pin: 'last' });
}

export function stepItems(type) {
  const steps = STEP_TEMPLATES[type] || [];
  const items = [];
  if (steps.length) items.push({ id: 'steps_yes', label: `Yes, ${steps.length} small steps`, speak: 'Small steps', prior: 2 });
  items.push({ id: 'steps_no', label: 'No, keep it as one step', speak: 'One step', prior: 1 });
  items.push({ id: 'back', label: 'Back', pin: 'last' });
  return items;
}

export function focusItems(running) {
  return [
    { id: 'done_step', label: 'Done with this step', speak: 'Done', prior: 5 },
    { id: 'pause', label: running ? 'Pause timer' : 'Resume timer', prior: 3 },
    { id: 'stuck', label: "I'm stuck, tell someone", speak: 'Stuck', prior: 2 },
    { id: 'end', label: 'End focus', prior: 1 },
  ];
}

export function messageTemplates(state, hint = '') {
  const task = currentTask(state);
  const step = nextStep(task);
  const what = task ? task.title : 'my task';
  const list = [
    { id: 'm_stuck', text: `I'm stuck on "${step ? step.text : what}" (${what}). Can you help me?`, prior: hint === 'stuck' ? 9 : 3 },
    { id: 'm_done', text: `I finished: ${what}.`, prior: hint === 'done' ? 9 : 2 },
    { id: 'm_break', text: `I need a short break. Back in 10 minutes.`, prior: 1.5 },
    { id: 'm_move', text: `Can we move "${what}" to tomorrow?`, prior: 1 },
  ];
  return list;
}

export function messageItems(state, hint) {
  return messageTemplates(state, hint)
    .map((m) => ({ id: m.id, label: short(m.text, 44), speak: m.text, prior: m.prior }))
    .concat({ id: 'back', label: 'Back', pin: 'last' });
}

export function recipientItems(state) {
  return state.settings.recipients
    .map((r, i) => ({ id: `to:${r}`, label: `To ${r}`, prior: 5 - i }))
    .concat({ id: 'back', label: 'Back', pin: 'last' });
}

export function outItems(canShare) {
  const items = [
    { id: 'speak', label: 'Say it out loud again', speak: 'Say it', prior: 5 },
    { id: 'copy', label: 'Copy to paste in a chat', speak: 'Copy', prior: 4 },
  ];
  if (canShare) items.push({ id: 'share', label: 'Share to an app', speak: 'Share', prior: 3 });
  items.push({ id: 'email', label: 'Open as an email', speak: 'Email', prior: 2 });
  items.push({ id: 'home', label: 'Back to my task', speak: 'Home', prior: 1 });
  return items;
}

export function settingsItems(state) {
  const s = state.settings;
  return [
    { id: 'slower', label: `Scan slower (now ${(s.interval / 1000).toFixed(1)} s)`, speak: 'Slower', prior: 9 },
    { id: 'faster', label: 'Scan faster', speak: 'Faster', prior: 8 },
    { id: 'input', label: 'Change my switch', speak: 'Change switch', prior: 7 },
    { id: 'speech', label: `Read options aloud: ${s.speech ? 'on' : 'off'}`, speak: 'Speech', prior: 6 },
    { id: 'theme', label: `Colours: ${s.theme === 'contrast' ? 'high contrast' : 'paper'}`, speak: 'Colours', prior: 5 },
    { id: 'size', label: `Text size: ${s.size === 'xl' ? 'extra large' : 'large'}`, speak: 'Text size', prior: 4 },
    { id: 'demo', label: 'Load example tasks', speak: 'Examples', prior: 3 },
    { id: 'bench', label: 'How many presses does it save?', speak: 'Benchmark', prior: 2 },
    { id: 'back', label: 'Back', pin: 'last' },
  ];
}

export function inputItems(withBack = true) {
  const items = [
    { id: 'in:key', label: 'Space bar, any switch, or tap', speak: 'Switch or tap', prior: 5 },
    { id: 'in:sound', label: 'A sound (click, tap, hum)', speak: 'Sound', prior: 4 },
    { id: 'in:blink', label: 'A long blink (camera)', speak: 'Long blink', prior: 3 },
    { id: 'in:brows', label: 'Raise eyebrows (camera)', speak: 'Eyebrows', prior: 2 },
    { id: 'in:mouth', label: 'Open mouth (camera)', speak: 'Mouth', prior: 1 },
  ];
  if (withBack) items.push({ id: 'back', label: 'Back', pin: 'last' });
  return items;
}

export function ranked(items, state, screen, prev) {
  return rankItems(items, { counts: state.counts, screen, prev });
}
