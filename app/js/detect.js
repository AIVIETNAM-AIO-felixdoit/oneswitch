// Turn noisy signals (a camera blend-shape score, a microphone level) into clean switch presses.
// Pure logic, fed one sample at a time with a timestamp in ms.

// Fires once when the score stays above `threshold` for `holdMs`.
// For blinks the default hold (400 ms) is longer than a natural blink (about 100-300 ms),
// so only a deliberate long blink counts.
export class HoldDetector {
  constructor({ threshold = 0.5, holdMs = 400, refractoryMs = 800 } = {}) {
    this.threshold = threshold;
    this.holdMs = holdMs;
    this.refractoryMs = refractoryMs;
    this.aboveSince = null;
    this.fired = false;
    this.lastFire = -Infinity;
  }

  update(score, now) {
    if (score >= this.threshold) {
      if (this.aboveSince === null) this.aboveSince = now;
      if (!this.fired && now - this.aboveSince >= this.holdMs && now - this.lastFire >= this.refractoryMs) {
        this.fired = true;
        this.lastFire = now;
        return true;
      }
    } else {
      this.aboveSince = null;
      this.fired = false;
    }
    return false;
  }

  // 0..1, how close the current hold is to firing. Drives the on-screen meter.
  charge(now) {
    if (this.aboveSince === null || this.fired) return 0;
    return Math.min(1, (now - this.aboveSince) / this.holdMs);
  }
}

// Fires on a short loud sound (a click of the tongue, a tap on the desk, a hum).
// The threshold follows the room: it is `ratio` times the measured noise floor,
// and never below `minLevel`.
export class LoudnessDetector {
  constructor({ floor = 0.01, ratio = 4, minLevel = 0.04, minMs = 60, refractoryMs = 700 } = {}) {
    this.floor = floor;
    this.ratio = ratio;
    this.minLevel = minLevel;
    this.hold = new HoldDetector({ threshold: this.threshold(), holdMs: minMs, refractoryMs });
  }

  threshold() {
    return Math.max(this.minLevel, this.floor * this.ratio);
  }

  // Calibrate from a list of RMS samples taken while the room is quiet.
  calibrate(samples) {
    if (!samples.length) return this.threshold();
    const sorted = [...samples].sort((a, b) => a - b);
    this.floor = sorted[Math.floor(sorted.length * 0.9)] || sorted[sorted.length - 1];
    this.hold.threshold = this.threshold();
    return this.hold.threshold;
  }

  update(rms, now) {
    return this.hold.update(rms, now);
  }
}

export function rms(buffer) {
  let sum = 0;
  for (let i = 0; i < buffer.length; i++) sum += buffer[i] * buffer[i];
  return Math.sqrt(sum / (buffer.length || 1));
}

// Pull one gesture score out of a MediaPipe FaceLandmarker blendshape list.
export function gestureScore(categories, gesture) {
  const get = (name) => categories.find((c) => c.categoryName === name)?.score ?? 0;
  switch (gesture) {
    case 'blink':
      // both eyes, so winking or a squint on one side does not trigger
      return Math.min(get('eyeBlinkLeft'), get('eyeBlinkRight'));
    case 'brows':
      return get('browInnerUp');
    case 'mouth':
      return get('jawOpen');
    default:
      return 0;
  }
}

export const GESTURES = {
  blink: { label: 'Long blink', threshold: 0.45, holdMs: 400 },
  brows: { label: 'Raise eyebrows', threshold: 0.5, holdMs: 250 },
  mouth: { label: 'Open mouth', threshold: 0.4, holdMs: 250 },
};
