<p align="center"><img src="docs/banner.jpg" alt="OneSwitch: plan your day with one press" width="100%"></p>

# OneSwitch

**A task planner that students with very limited movement can run with one switch: a key, a tap, a sound, or a long blink.**

[![Live demo](https://img.shields.io/badge/demo-live-0d6b62)](https://aivietnam-aio-felixdoit.github.io/oneswitch/)
[![Video](https://img.shields.io/badge/video-YouTube-c4302b)](https://youtu.be/E2Ed7v03uCc)
[![Plain JavaScript](https://img.shields.io/badge/plain-JavaScript-f7df1e)](app/js)
[![Taskforge](https://img.shields.io/badge/Devpost-Taskforge-003e54)](https://taskforge.devpost.com/)
[![License: MIT](https://img.shields.io/badge/license-MIT-1d1b16)](LICENSE)

- **[Live demo](https://aivietnam-aio-felixdoit.github.io/oneswitch/)**: runs in the browser, no install, no account. Add `?demo` to start with example tasks.
- **[Demo video](https://youtu.be/E2Ed7v03uCc)**: 2 min 20 s, the real app driven by one switch
- **[Press-count benchmark](app/js/sim.js)**: the model behind the "8.6× less waiting" number
- **[Devpost submission](https://devpost.com/software/h-38o9rh)**: project story and gallery
- Built during **[Taskforge](https://taskforge.devpost.com/)** (Devpost, December 2026)

## The problem

Some students can only move one thumb, one finger, or their eyes. Spinal muscular atrophy, ALS, cerebral palsy and spinal cord injuries all lead here. They use a switch: one big button, or a sensor that turns a blink or a sound into a press.

Phones and laptops already support this through switch scanning. A highlight steps through every button on the screen, one at a time, and the user presses when it lands on the one they want. That works, but every step is a wait. A normal to-do app has 30 or more buttons. To tick off the fourth task in a list, the user waits for the highlight to pass everything above it. Typing "I'm stuck, can you help" on a QWERTY on-screen keyboard takes over five minutes of scanning.

The tool is not the problem. The app on top of it was designed for a mouse.

## What OneSwitch does

OneSwitch is built for scanning from the first line. Every screen has at most a handful of options, and the most likely option comes first.

<img src="docs/home.jpg" alt="Home screen with one next step and the highlighted Done option" width="49%"> <img src="docs/stuck.jpg" alt="A help message built in three presses" width="49%">

| Feature | Example |
|---|---|
| One next step | The home screen shows only the next small step of the current task. "Done" is the first option, so finishing a step is one press, about 1.5 seconds. |
| Small steps on creation | "Study Biology" becomes 4 steps: open your notes, read for 10 minutes, write 3 key points, quiz yourself. 4 presses in total. |
| Undo at the top | After a step is ticked off, "Undo" waits at the top of the list, so a mistimed press is one press to fix. |
| Focus timer | 15 minutes. Scanning goes quiet during focus, so the moving highlight does not distract. One press opens the menu again. |
| I'm stuck | Three presses build a message that names the exact step ("I'm stuck on 'Read for 10 minutes' (Study Biology chapter 5). Can you help me?"), read it aloud, then copy, share or open it as an email. |
| Scanning keyboard | For your own words. Letters are placed by how common they are in English (space, E, T, A, O, I in the first row), and a prediction row offers whole words, including words you have typed before. |
| Many kinds of switch | Space bar, any USB or Bluetooth switch that sends a key, a tap anywhere on the screen, a short sound, a long blink, raised eyebrows, or an open mouth. Space and tap always keep working, so a helper can step in. |
| Adapts to you | Two undos in the last five picks slow the scan down by 15%. Six clean, early presses in a row speed it up by 7%. Options you pick often move up. |
| Readable | Atkinson Hyperlegible font, large text, a high-contrast mode, an extra-large size, and the highlight is shown with shape and motion as well as colour. Every option can be read aloud. |
| Private | Tasks stay in your browser's local storage. The face model runs on your device; no camera or microphone data leaves it. |

<img src="docs/keyboard.jpg" alt="Scanning keyboard offering the word tomorrow after typing tom" width="60%">

## How it works

```mermaid
flowchart LR
  subgraph Switches [switches.js]
    K[Space / switch / tap]
    S[Microphone] --> L[LoudnessDetector]
    C[Camera] --> F[MediaPipe FaceLandmarker<br/>blendshapes] --> H[HoldDetector]
  end
  K --> P((press))
  L --> P
  H --> P
  P --> SC[Scanner<br/>scanner.js]
  SC --> T[SpeedTuner]
  SC --> UI[main.js<br/>screens + actions]
  UI --> R[rankItems<br/>predict.js]
  UI --> KB[row-column keyboard<br/>keyboard.js]
  UI --> ST[(localStorage<br/>store.js)]
```

- [scanner.js](app/js/scanner.js): the scanning state machine. Time is passed in, so it is fully testable. The first item waits 1.5× longer so the user can get ready. After 3 full passes with no press, scanning pauses instead of looping forever.
- [detect.js](app/js/detect.js): turns noisy signals into clean presses. A blink only counts when both eyes stay closed for 400 ms; natural blinks last about 100 to 300 ms. The sound switch measures the room for 2 seconds and sets its threshold at 4× the noise floor.
- [predict.js](app/js/predict.js): orders each screen's options by a designer prior plus how often you picked that option on that screen after the same previous action. Undo stays first and Back stays last.
- [screens.js](app/js/screens.js): every menu as plain data. The app, the tests and the benchmark all use these same menus.
- [sim.js](app/js/sim.js): the press-and-time model below.
- No framework and no build step. The app is static files in [app/](app).

## Results

I modelled four everyday tasks with the same scan timing (1 second per step, 1.5 seconds on the first item) for both sides. The baseline is [TodoMVC](https://todomvc.com/), the reference to-do app, used through switch scanning over its focusable elements in tab order, with a QWERTY row-column keyboard and no prediction. The full model is in [sim.js](app/js/sim.js) and it is also shown inside the app (Settings, "How many presses does it save?").

| Task | OneSwitch presses | OneSwitch time | Baseline presses | Baseline time | Less waiting |
|---|---|---|---|---|---|
| Mark the next step as done | 1 | 1.5 s | 1 | 10.5 s | 7.0× |
| Add "Study Biology" as a task | 4 | 11.0 s | 29 | 133.5 s | 12.1× |
| Add "Call the pharmacy" in your own words | 18 | 54.0 s | 37 | 156.5 s | 2.9× |
| Tell a helper you're stuck | 3 | 6.5 s | 71 | 327.5 s | 50.4× |
| **Total** | **26** | **73 s** | **138** | **628 s** | **8.6×** |

One concrete case: asking for help. On the baseline the user scans to a chat box, then types 34 letters and spaces on a QWERTY keyboard, two presses each, waiting for the highlight every time. That is 71 presses and over five minutes. In OneSwitch it is "I'm stuck", then the message, then the person: 3 presses, 6.5 seconds, and the message already names the step.

<img src="docs/benchmark.jpg" alt="Benchmark screen inside the app" width="60%">

This is a model, not a user study. It assumes the user presses at the end of each item's dwell and never misses.

## Tests

```
npm test                      # 15 unit tests, node:test, no dependencies
```

The unit tests cover the scanner timing, the speed tuner, the blink and sound detectors (a 150 ms natural blink is ignored, a 600 ms blink fires once), option ranking, word prediction, the keyboard, task steps with undo and skip, storage with corrupt data, and the benchmark.

There is also an end-to-end test in a real Chrome. It does everything with the space bar only, waiting for the highlight like a switch user: tick a step and undo it, add "Call mom tomorrow" on the scanning keyboard using a predicted word, send a stuck message, run the focus timer, check the idle pause, open the benchmark. Then it turns on the sound switch with Chrome's fake microphone playing a file of short taps, and checks that the taps become presses and the quiet calibration period does not.

```
python -m http.server 5173 -d app            # terminal 1
python tests/e2e/make-claps.py tests/e2e/claps.wav
npm install
node tests/e2e/flow.e2e.mjs                  # terminal 2
```

Last run: all checks passed in 51 s, 3 presses from 3 taps, 0 presses during calibration.

## Error handling

| Problem | What happens | Where |
|---|---|---|
| Wrong item picked | Undo is the first option on the next screen; two undos slow the scan | [main.js](app/js/main.js), `SpeedTuner` |
| User stops responding | Scanning pauses after 3 passes and says "Press your switch to start again" | `Scanner.tick` |
| Natural blinks | Ignored: a press needs both eyes closed for 400 ms | `HoldDetector`, test "long blink fires once" |
| Background noise | Threshold set from 2 s of room noise | `LoudnessDetector.calibrate`, test "ignores steady noise" |
| Camera or microphone blocked | Message shown, falls back to space and tap | `SwitchHub.startCamera`, `startSound` |
| Browser tab in the background | Scanner catches up without skipping the pause rule | test "pauses after maxLoops" |
| Corrupt saved data | Starts fresh instead of crashing | `store.load`, test "survives bad data" |

## Run it yourself

Needs any modern browser. Chrome or Edge is best for the camera switch.

```
git clone https://github.com/AIVIETNAM-AIO-felixdoit/oneswitch
cd oneswitch
python -m http.server 5173 -d app
```

Open http://localhost:5173/?demo. There is no `.env` and no API key. URL options:

| Option | Default | Meaning |
|---|---|---|
| `?demo` | off | Start with four example tasks |
| `&quiet` | off | Silence all speech and sounds (for tests and recordings) |
| `&interval=900` | 1200 | Scan step in milliseconds |
| `&keys` | off | Show each press on screen (useful for a helper or a demo) |

Unit tests need Node 18 or newer: `npm test`.

## Limitations

- I have not tested OneSwitch with switch users yet. The numbers above come from a model. The next step is to try it with a few students and an occupational therapist.
- The camera switch needs a decent front camera and light. I tested the face model pipeline with Chrome's fake camera and the blink logic with recorded score streams, not with a wide range of faces.
- The face model (about 4 MB) is downloaded from Google's MediaPipe CDN the first time the camera switch is turned on, so that step needs internet.
- Messages are copied, shared or opened in the email app. OneSwitch does not send them by itself.
- English only for now, including word prediction and read-aloud.
- Tasks live in one browser on one device. There is no sync.

## Third-party code and assets

- [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) 0.10.14 and its Face Landmarker model, Apache 2.0, loaded from jsDelivr and Google Cloud Storage
- [Atkinson Hyperlegible](https://fonts.google.com/specimen/Atkinson+Hyperlegible) by the Braille Institute, SIL Open Font License, via Google Fonts
- [Playwright](https://playwright.dev/), Apache 2.0, for the end-to-end test only
- Everything else is written from scratch for this project and released under the [MIT License](LICENSE).
