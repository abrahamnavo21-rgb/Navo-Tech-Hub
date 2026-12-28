# Navo Match Analysis

A web service for football coaches. Upload a match video, mark the pitch and a
few players, and receive:

| You asked for | What the coach gets |
|---|---|
| Player movement tracking | Players marked on the video, a live pitch view, distance, speed, sprints, heat maps |
| Successful and unsuccessful passes | Pass map and list. Unclear passes wait for the coach to confirm them |
| Defensive weaknesses | Gaps in the back line, space between lines, free opponents, no pressure, attacks down one side |
| Tactical mistakes | Losses near our goal, no support, slow reaction, too few players behind the ball |
| Recommended training | Three sessions chosen from the findings |
| PDF report | A printable report with diagrams and the moments to watch |

## Run it

Needs Python 3.11+ and ffmpeg. The detection model (121 MB) downloads itself
from Hugging Face the first time.

```
cd football
pip install -r requirements.txt
uvicorn app.server:app --port 8000
```

Open http://localhost:8000. Or with Docker:
`docker build -t navo-match . && docker run -p 8000:8000 -v navo-data:/data navo-match`

Run **one** server process (no `--workers`): it starts its own analysis worker.
GitHub Pages cannot run this. It needs a server or cloud machine.

## Speed

On a 4-core machine without a graphics card, one minute of video took about
5.5 minutes to analyse, so a full match takes around 8 hours. For regular use,
install `onnxruntime-gpu` in place of `onnxruntime` on a machine with an NVIDIA
card; the code uses it automatically (not tested yet).

## How accurate is it?

Measured on nine 30-second professional broadcast clips with known player and
ball positions (SoccerNet game-state data). Settings were tuned on five clips
("tuned") and then checked on four it had never seen ("new").

| | Tuned | New |
|---|---|---|
| Video frames placed on the pitch | 100% | 100% |
| Typical position error (median) | 0.4 to 0.7 m | 0.6 to 0.7 m |
| Players found | 83 to 95% | 95 to 98% |
| Correct team | 91 to 99% | 94 to 99.5% |
| Ball within 3 m of the truth, when shown | 65 to 98% | 69 to 84% |

Passes are the weakest part. There is no human-made pass list for these clips,
so passes were compared with the same rules run on the true positions:

- New clips: 11 of 21 passes were found. All 11 had the right result.
- All nine clips: 16 of 23 counted passes matched a true one.

So treat pass totals as a partial sample, and use the coach's check on the
Passes tab. The tactical rules are tested on a scripted match with planted
weaknesses, **not** yet checked against real coaches' opinions. No full match
and no amateur phone video has been tested yet.

## Filming tips

- Landscape, from the halfway line, as high as possible, from one spot.
- Pitch lines must be visible. Avoid ultra-wide (fisheye) lenses.
- Show as much of the pitch as possible. Team shape is only judged when at
  least seven outfield players and the back line are in view.
- Full-size 11-a-side pitches only.
- A player who leaves the picture returns with a new number. Type the same name
  on both rows to join them.

## Settings (environment variables)

| Name | Default | Meaning |
|---|---|---|
| `FOOTBALL_DATA` | `football/data` | Where videos, reports and accounts are kept |
| `FOOTBALL_FPS` | `5` | Frames analysed per second. Lower is faster and less accurate |
| `FOOTBALL_MAX_UPLOAD_MB` | `8000` | Largest upload |
| `FOOTBALL_ALLOW_SIGNUP` | `1` | `0` stops new accounts |
| `FOOTBALL_SECURE_COOKIES` | `0` | Set to `1` when served over HTTPS |

## Before real coaches use it

- Put it behind HTTPS and set `FOOTBALL_SECURE_COOKIES=1`.
- Get consent to film and store players, and a parent's consent for children.
  Deleting a match removes its video and results from the server.
- Not included yet: payments, password reset, email verification, backups.

## Change the coaching rules

- `app/analysis/tactics.py`: `LIMITS` holds every distance and time used.
- `app/analysis/drills.py`: the training exercises, in plain text.

## Tests

`pip install pytest httpx && python -m pytest`

## Licences

Detection model: RF-DETR medium, Apache 2.0. Font: DejaVu (licence in
`app/fonts`). SoccerNet clips were used only for measuring and are not included.
