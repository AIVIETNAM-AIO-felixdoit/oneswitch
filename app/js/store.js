// Everything is kept in localStorage on the user's device. Nothing is sent anywhere.
const KEY = 'oneswitch.v1';

export const STEP_TEMPLATES = {
  study: ['Open your notes or book', 'Read for 10 minutes', 'Write 3 key points', 'Quiz yourself on one point'],
  write: ['Open the document', 'Write a 3-line outline', 'Write the first paragraph', 'Read it once and fix one thing'],
  email: ['Open your email', 'Write two sentences', 'Send it'],
  errand: ['Get your things ready', 'Go and do it', 'Put things back'],
  break: ['Stand up or stretch', 'Drink some water'],
  custom: [],
};

export const TYPES = [
  { id: 'study', label: 'Study', verb: 'Study' },
  { id: 'write', label: 'Write something', verb: 'Write' },
  { id: 'email', label: 'Email or message', verb: 'Email' },
  { id: 'errand', label: 'Errand', verb: 'Do' },
  { id: 'break', label: 'Take a break', verb: 'Break' },
  { id: 'custom', label: 'My own words', verb: '' },
];

export function defaultState() {
  return {
    version: 1,
    onboarded: false,
    tasks: [],
    currentId: null,
    settings: {
      interval: 1200,
      speech: true,
      theme: 'paper', // paper | contrast
      size: 'large', // large | xl
      input: 'key', // key | sound | blink | brows | mouth
      recipients: ['My helper', 'Study group'],
    },
    counts: {}, // learned option order
    words: {}, // learned words for prediction
    subjects: { study: ['Biology', 'Math'], write: ['Essay'], email: ['Professor'], errand: ['Groceries'] },
    stats: { presses: 0, stepsDone: 0, focusMinutes: 0, log: [] },
  };
}

export function load(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return defaultState();
    const data = JSON.parse(raw);
    const base = defaultState();
    return { ...base, ...data, settings: { ...base.settings, ...data.settings }, stats: { ...base.stats, ...data.stats } };
  } catch {
    return defaultState();
  }
}

export function save(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: keep working in memory */
  }
}

let seq = 0;
export function newTask(title, type = 'custom', steps = null) {
  const list = steps ?? [];
  return {
    id: `t${Date.now().toString(36)}${(seq++).toString(36)}`,
    title,
    type,
    steps: (list.length ? list : [title]).map((text) => ({ text, done: false })),
    done: false,
    created: Date.now(),
  };
}

export function openTasks(state) {
  return state.tasks.filter((t) => !t.done);
}

export function currentTask(state) {
  const open = openTasks(state);
  return open.find((t) => t.id === state.currentId) || open[0] || null;
}

export function nextStep(task) {
  return task?.steps.find((s) => !s.done) || null;
}

// Mark the next step done. Returns an undo function.
export function completeStep(state, task) {
  const step = nextStep(task);
  if (!step) return () => {};
  step.done = true;
  const finishedTask = !nextStep(task);
  if (finishedTask) task.done = true;
  state.stats.stepsDone += 1;
  return () => {
    step.done = false;
    task.done = false;
    state.stats.stepsDone -= 1;
  };
}

// Move the current task to the back of the queue.
export function skipTask(state, task) {
  const before = [...state.tasks];
  const prevCurrent = state.currentId;
  state.tasks = state.tasks.filter((t) => t !== task).concat(task);
  state.currentId = openTasks(state).find((t) => t !== task)?.id ?? task.id;
  return () => {
    state.tasks = before;
    state.currentId = prevCurrent;
  };
}

export function demoTasks() {
  return [
    newTask('Study Biology chapter 5', 'study', STEP_TEMPLATES.study),
    newTask('Email Professor Lee about the lab', 'email', STEP_TEMPLATES.email),
    newTask('Write History essay intro', 'write', STEP_TEMPLATES.write),
    newTask('Pick up medicine', 'errand', STEP_TEMPLATES.errand),
  ];
}
