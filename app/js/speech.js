// Text to speech with the browser's built-in voices. Works offline in most browsers.
let voice = null;
let muted = false;
export function muteAll() {
  muted = true;
}

function pickVoice() {
  const voices = globalThis.speechSynthesis?.getVoices() || [];
  voice =
    voices.find((v) => /en[-_]US/i.test(v.lang) && /natural|online|google/i.test(v.name)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    null;
}

if (globalThis.speechSynthesis) {
  pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
}

export function speak(text, { rate = 1.05 } = {}) {
  const synth = globalThis.speechSynthesis;
  if (muted || !synth || !text) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = rate;
  synth.speak(u);
}

export function stopSpeaking() {
  globalThis.speechSynthesis?.cancel();
}

let ctx = null;
// Short two-note chime made with Web Audio, so there is no sound file to load.
export function chime(kind = 'select') {
  if (muted) return;
  try {
    ctx = ctx || new AudioContext();
    const notes = kind === 'done' ? [660, 880, 1100] : kind === 'press' ? [520] : [440, 660];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = ctx.currentTime + i * 0.12;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.3);
    });
  } catch {
    /* audio not allowed yet */
  }
}
