# Inside the Human Body — 3D explainer video

A 5½-minute narrated, 3D-animated video that tours every major system of the human body, starting with the brain.
Everything is made with **free, open-source tools**. There are no paid AI credits, stock footage or licensed music.

| Step | Free tool | What it does |
|---|---|---|
| 3D models & animation | [Three.js](https://threejs.org) | Procedural anatomy: brain, nerves, bones, muscles, heart & vessels, lungs, digestive tract, kidneys, glands, lymph nodes, skin cross-section |
| Voice-over | [eSpeak NG](https://github.com/espeak-ng/espeak-ng) + [MBROLA](https://github.com/numediart/MBROLA) | Offline text-to-speech narration |
| Rendering | Headless Chromium via [Playwright](https://playwright.dev) | Renders every frame of the WebGL scene |
| Encoding, music & mixing | [FFmpeg](https://ffmpeg.org) | H.264 video, a synthesized ambient music bed, voice ducking, final MP4 |
| Fonts | Outfit & Inter (SIL Open Font License) | On-screen titles, labels and subtitles |

## Chapters

| # | System | What the video shows in 3D |
|---|---|---|
| — | Intro | Rotating holographic body with all systems inside |
| 01 | Nervous | Folded brain (cerebrum, cerebellum, brain stem), spinal cord, nerves with signals firing |
| 02 | Skeletal | Skull, spine, rib cage, limbs, glowing marrow in the femurs |
| 03 | Muscular | Major muscle groups; biceps contracting |
| 04 | Circulatory | Beating heart, red arteries and blue veins with blood flowing |
| 05 | Respiratory | Breathing lungs, trachea, bronchial tree, alveoli, moving diaphragm |
| 06 | Digestive | Esophagus, stomach, liver, small and large intestine with food moving through |
| 07 | Urinary | Kidneys, ureters, bladder |
| 08 | Endocrine | Pituitary (growth hormone), thyroid, adrenals, pancreas releasing hormones |
| 09 | Immune & lymphatic | Lymph nodes, spleen, thymus, white cells; germs being caught |
| 10 | Integumentary (skin) | Body turns to skin; 3D cross-section of epidermis, dermis and fat layer |
| 11 | Reproductive | Reproductive glands releasing hormones (non-graphic) |
| — | Outro | All systems together |

## Rebuild or edit the video

Requirements: Node 18+, FFmpeg, and `espeak-ng` with the `mbrola-us2` voice.
On Debian/Ubuntu: `sudo apt install ffmpeg espeak-ng mbrola mbrola-us2`.

```bash
cd human-body-3d
npm install
npx playwright install chromium   # skip if Chromium is already installed
npm run preview                   # writes still frames to out/preview_*.png
npm run build                     # writes out/inside-the-human-body-3d.mp4
```

- **Change the narration:** edit `chapters.mjs`. Timings, subtitles and audio follow automatically. Delete `out/vo_*.wav` first so the voice is regenerated.
- **Change visuals, camera moves, labels or facts:** edit the `VIS`, `CAM`, `LABELS` and `FACTS` tables near the end of `scene.js`.
- **Watch it live in a browser:** run `npx serve .`, open `scene.html`, then call `renderAt(seconds)` from the console. `timeline.json` must exist, so run a build or preview first.
