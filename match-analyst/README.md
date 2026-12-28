# Navo Match Analyst

A web service for football coaches. Upload a match video and get:

- **Player movement**: distance, speed, sprints, heatmaps, and a moving map of the pitch beside the video
- **Passes**: every pass found, successful or not, by player, type and area. Select one to watch it
- **Defensive weaknesses**: team shape, pressure, losses near goal, where opponents get in
- **Tactical mistakes**: moments with a time in the video, what happened, and a better option
- **Training plan**: sessions built from the biggest weaknesses
- **PDF report**: everything above, ready to print or send

Each coach has an account and sees only their own matches. "Try a sample match" shows the
full result without a video (the sample is invented, and says so).

## Start it

This is a server program. It cannot run on GitHub Pages like the rest of this website.

**On your own computer** (Python 3.11 or newer, and [ffmpeg](https://ffmpeg.org)):

```bash
cd match-analyst
python3 -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn matchlab.server:app
```

Open http://localhost:8000. The first analysis downloads the detection model (36 MB).

**On a server**, with Docker:

```bash
docker build -t match-analyst match-analyst
docker run -p 127.0.0.1:8000:8000 -v matches:/data -e MATCH_HTTPS=1 match-analyst
```

Put it behind a web server that provides https (Caddy or nginx), and allow request bodies of 16 MB there.
Run one copy only: it does its own queueing. Add `--proxy-headers --forwarded-allow-ips=<proxy address>` to the
command so that sign-in limits see each visitor's address.

| Setting | Default | Meaning |
|---|---|---|
| `MATCH_DATA` | `data/` | Where videos, results and accounts are kept. Back this up |
| `MATCH_ALLOW_SIGNUP` | `1` | Set to `0` to stop new accounts |
| `MATCH_HTTPS` | `0` | Set to `1` when served over https |
| `MATCH_MAX_GB` | `8` | Largest video |
| `MATCH_MAX_PER_COACH` | `50` | Saved matches per coach |

## How long it takes

On a 4-core machine without a graphics card, about **3.5 minutes per minute of video**: a full match takes
5 to 6 hours, so run it overnight. Matches wait in a queue and survive a restart. An NVIDIA card makes the detection
part many times faster: install `onnxruntime-gpu` in place of `onnxruntime`. Changing the setup or player names later
takes seconds.

## Which videos work

- Filmed from high up near the halfway line, from **one place**. The camera may turn and zoom
- 1080p or better. Most players in view, with some pitch lines
- Clearly different shirts
- Replays and close-ups are skipped. A phone at ground level will not work well

## How far to trust it

Measured with `python tools/benchmark.py` on two professional matches whose passes were labelled by hand
([Metrica Sports open data](https://github.com/metrica-sports/sample-data)):

| Tracking | Real passes found | Reported passes that were real | Right passer | Right result |
|---|---|---|---|---|
| Clean | 79–80% | 88–92% | 95–96% | 96–97% |
| Rough, like video | 68% | 83–87% | 93–94% | 91–93% |

So on real video expect about a third of passes to be missed, and the completion rate to read around 10 points too low.
This measures the pass logic, not the camera part, which was checked by eye on one 30-second professional clip.
Full amateur matches have not been measured yet: watch some of your own before relying on the numbers.

- **Player totals need names.** A player who leaves the picture comes back as a new track. A full match with a moving
  camera gives hundreds of tracks. Give tracks the same shirt number on the Players tab and they are added together.
- It sees positions, not intentions or instructions. Limits in `matchlab/analysis.py` (`CHECKS`) are rules of thumb set
  just beyond two professional matches. Change them for your level.
- Long high balls are often missed, because the ball's height is unknown.

## Privacy

Match video shows real people, often children. Get permission before you upload. Videos stay on your server and are sent
nowhere else. Deleting a match or an account erases its video and results at once.

## Where things are

```
matchlab/detector.py   finds people and the ball (YOLOX, Apache-2.0)
matchlab/camera.py     follows the camera, turns pixels into metres
matchlab/tracker.py    player tracks, teams, goalkeepers, ball path
matchlab/passes.py     who has the ball, passes
matchlab/analysis.py   movement, defence, mistakes, training plan
matchlab/drills.py     the exercises: edit or add your own
matchlab/report.py     the PDF
matchlab/pipeline.py   runs all of it for one video
matchlab/server.py     accounts, uploads, results
web/                   what the coach sees
```

Tests: `pip install pytest httpx && python -m pytest`
