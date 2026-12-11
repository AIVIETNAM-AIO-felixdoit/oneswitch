// All the ways to "press the switch". The space bar and taps always work, so a helper
// can step in at any time. On top of that the user can turn on a sound switch or a
// camera gesture (long blink, raised eyebrows, open mouth).
import { HoldDetector, LoudnessDetector, rms, gestureScore, GESTURES } from './detect.js';

const MP_VERSION = '0.10.14';
const MP_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/vision_bundle.mjs`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export class SwitchHub {
  constructor({ onPress, onDirect, onMeter, onStatus }) {
    this.onPress = onPress; // (source) => void
    this.onDirect = onDirect; // (index) => void, number keys for keyboard users
    this.onMeter = onMeter || (() => {});
    this.onStatus = onStatus || (() => {});
    this.kind = 'key';
    this.stream = null;
    this.raf = 0;
    this.listen();
  }

  listen() {
    document.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = document.activeElement?.closest?.('button');
      if (e.code === 'Space' || (e.key === 'Enter' && !onButton)) {
        e.preventDefault();
        this.onPress('key');
      } else if (/^[1-9]$/.test(e.key)) {
        this.onDirect(Number(e.key) - 1);
      }
    });
    document.addEventListener('pointerdown', (e) => {
      // a tap anywhere that is not a button or control counts as a switch press
      if (e.target.closest('button, a, input, select, [data-no-switch]')) return;
      e.preventDefault();
      this.onPress('tap');
    });
  }

  async setInput(kind) {
    this.stop();
    this.kind = kind;
    if (kind === 'sound') return this.startSound();
    if (GESTURES[kind]) return this.startCamera(kind);
    this.onStatus({ kind, ok: true, text: 'Space bar, switch or tap' });
    return true;
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.onMeter(null);
  }

  async startSound() {
    try {
      this.onStatus({ kind: 'sound', ok: true, text: 'Stay quiet for 2 seconds…', busy: true });
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new AudioContext();
      await ctx.resume();
      const src = ctx.createMediaStreamSource(this.stream);
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const det = new LoudnessDetector();
      const quiet = [];
      const t0 = performance.now();
      const loop = () => {
        an.getFloatTimeDomainData(buf);
        const level = rms(buf);
        const now = performance.now();
        if (now - t0 < 2000) {
          quiet.push(level);
        } else {
          if (quiet.length) {
            det.calibrate(quiet);
            quiet.length = 0;
            this.onStatus({ kind: 'sound', ok: true, text: 'Make a short sound to press' });
          }
          if (det.update(level, now)) this.onPress('sound');
        }
        this.onMeter({ kind: 'sound', level: Math.min(1, level / 0.3), threshold: Math.min(1, det.threshold() / 0.3) });
        this.raf = requestAnimationFrame(loop);
      };
      loop();
      return true;
    } catch (err) {
      this.onStatus({ kind: 'sound', ok: false, text: 'Microphone blocked. Space and tap still work.' });
      this.kind = 'key';
      return false;
    }
  }

  async startCamera(gesture) {
    const g = GESTURES[gesture];
    try {
      this.onStatus({ kind: gesture, ok: true, text: 'Starting camera…', busy: true });
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: 'user' } });
      this.video = this.video || document.getElementById('cam');
      this.video.srcObject = this.stream;
      await this.video.play();
      if (!this.landmarker) {
        this.onStatus({ kind: gesture, ok: true, text: 'Loading face model (about 4 MB)…', busy: true });
        const vision = await import(/* @vite-ignore */ MP_BUNDLE);
        const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
        this.landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MP_MODEL, delegate: 'GPU' },
          outputFaceBlendshapes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
        });
      }
      const det = new HoldDetector({ threshold: g.threshold, holdMs: g.holdMs });
      this.onStatus({ kind: gesture, ok: true, text: `${g.label} to press` });
      let lastTime = -1;
      const loop = () => {
        const now = performance.now();
        if (this.video.readyState >= 2 && this.video.currentTime !== lastTime) {
          lastTime = this.video.currentTime;
          const res = this.landmarker.detectForVideo(this.video, now);
          const cats = res.faceBlendshapes?.[0]?.categories;
          const score = cats ? gestureScore(cats, gesture) : 0;
          if (det.update(score, now)) this.onPress(gesture);
          this.onMeter({ kind: 'camera', face: !!cats, level: score, threshold: g.threshold, charge: det.charge(now) });
        }
        this.raf = requestAnimationFrame(loop);
      };
      loop();
      return true;
    } catch (err) {
      console.error(err);
      this.stop();
      this.onStatus({ kind: gesture, ok: false, text: 'Camera not available. Space and tap still work.' });
      this.kind = 'key';
      return false;
    }
  }
}
