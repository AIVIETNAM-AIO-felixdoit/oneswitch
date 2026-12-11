// Auto-scanning state machine. Pure logic: time is passed in, nothing touches the DOM.
// The highlight moves through `count` items. One press selects the highlighted item.

export class Scanner {
  constructor({ interval = 1200, firstDwell = 1.5, maxLoops = 3 } = {}) {
    this.interval = interval;
    this.firstDwell = firstDwell; // the first item waits longer so the user can get ready
    this.maxLoops = maxLoops; // stop after this many full passes with no press
    this.count = 0;
    this.index = 0;
    this.loops = 0;
    this.paused = false;
    this.itemStart = 0;
  }

  dwellFor(index) {
    return index === 0 && this.loops === 0 ? this.interval * this.firstDwell : this.interval;
  }

  reset(count, now) {
    this.count = count;
    this.index = 0;
    this.loops = 0;
    this.paused = count === 0;
    this.itemStart = now;
  }

  // Advance the highlight if its time is up. Returns true when the index changed.
  tick(now) {
    if (this.paused || this.count === 0) return false;
    let changed = false;
    // A while loop so a long frame gap (background tab) cannot skip the pause rule.
    while (!this.paused && now - this.itemStart >= this.dwellFor(this.index)) {
      this.itemStart += this.dwellFor(this.index);
      this.index += 1;
      if (this.index >= this.count) {
        this.index = 0;
        this.loops += 1;
        if (this.loops >= this.maxLoops) {
          this.paused = true;
          this.itemStart = now;
        }
      }
      changed = true;
    }
    return changed;
  }

  // How far through the current item's dwell we are, 0..1. Used for the progress bar
  // and for the speed tuner (an early press means the user is comfortable).
  progress(now) {
    if (this.paused || this.count === 0) return 0;
    return Math.min(1, Math.max(0, (now - this.itemStart) / this.dwellFor(this.index)));
  }

  // Returns { type: 'select', index, fraction } or { type: 'resume' }.
  press(now) {
    if (this.count === 0) return { type: 'none' };
    if (this.paused) {
      this.paused = false;
      this.index = 0;
      this.loops = 0;
      this.itemStart = now;
      return { type: 'resume' };
    }
    return { type: 'select', index: this.index, fraction: this.progress(now) };
  }

  // Time it takes for the highlight to reach item i and finish its dwell, from a fresh reset.
  static timeToSelect(i, interval, firstDwell = 1.5) {
    return interval * firstDwell + interval * i;
  }
}

// Adjusts scan speed from how the user actually performs.
// Undo right after a selection counts as a miss. Two misses in the last five
// selections slow the scan down. A run of early, clean presses speeds it up a little.
export class SpeedTuner {
  constructor({ interval = 1200, min = 500, max = 4000 } = {}) {
    this.interval = interval;
    this.min = min;
    this.max = max;
    this.recent = []; // true = miss
    this.cleanStreak = 0;
  }

  record({ miss = false, fraction = 1 }) {
    this.recent.push(miss);
    if (this.recent.length > 5) this.recent.shift();
    const misses = this.recent.filter(Boolean).length;
    if (misses >= 2) {
      const before = this.interval;
      this.interval = Math.min(this.max, Math.round(this.interval * 1.15));
      this.recent = [];
      this.cleanStreak = 0;
      return this.interval !== before ? { change: 'slower', interval: this.interval } : null;
    }
    if (!miss && fraction <= 0.5) this.cleanStreak += 1;
    else this.cleanStreak = 0;
    if (this.cleanStreak >= 6) {
      const before = this.interval;
      this.interval = Math.max(this.min, Math.round(this.interval * 0.93));
      this.cleanStreak = 0;
      return this.interval !== before ? { change: 'faster', interval: this.interval } : null;
    }
    return null;
  }
}
