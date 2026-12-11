# Writes a WAV for Chrome's fake microphone: 3 s of quiet room noise, then a short
# "tap" sound every 1.5 s. Used by flow.e2e.mjs to test the sound switch.
import sys, wave, struct, random, math
out = sys.argv[1]
single = len(sys.argv) > 2 and sys.argv[2] == 'single'  # one tap at 3.0 s, for the demo video
sr = 48000
dur = 12.0
random.seed(1)
frames = []
for n in range(int(sr * dur)):
    t = n / sr
    v = random.uniform(-0.004, 0.004)  # room noise
    if t >= 3.0 and (not single or t < 3.5):
        k = (t - 3.0) % 1.5
        if k < 0.12:
            v += 0.5 * math.sin(2 * math.pi * 700 * t) * math.exp(-k * 25)
    frames.append(struct.pack('<h', int(max(-1, min(1, v)) * 32767)))
with wave.open(out, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
    w.writeframes(b''.join(frames))
