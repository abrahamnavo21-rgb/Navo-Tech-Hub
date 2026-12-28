# People tracker

Finds people in a video or from a camera, gives each one an ID, and follows them.

- **Paths**: a trail behind each person
- **Counts**: how many cross a line, in and out
- **Alerts**: someone stays in an area longer than you allow, with a message to your phone

```
Video → frames → person detector → tracker (assigns IDs) → paths, counts, alerts
        track.py   detector.py       tracker.py              rules.py
```

## Start it

It runs on your own computer (Python 3.11 or newer). It cannot run on GitHub Pages.

```bash
cd people-tracker
python3 -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt

python track.py my-video.mp4          # a video file
python track.py 0 --show              # the webcam; press q to stop
python track.py rtsp://...            # a network camera; press Ctrl+C to stop
```

The first run downloads the detection model (36 MB). Add `--seconds 20` to try a short part first.

Results go in `output/`: the video with everything drawn on it (open it in VLC if your
player shows no picture), and a `.csv` list of every crossing and alert that opens in Excel.

## Alerts on your phone

Uses [ntfy](https://ntfy.sh), a free app that needs no account. Set it up once:

```bash
python track.py --setup-phone
```

It gives you a private topic name to enter in the app, then sends a test. From then on, cameras send:

- a message when someone stays in the zone too long, at most one every 2 minutes (`phone_gap_seconds`)
- a message if the camera stops sending pictures

Recorded videos never send messages. Messages contain words only, no pictures, and pass through the
ntfy.sh server. Anyone with the topic name can read them, so keep it private: it is saved in
`phone.yaml`, which is not uploaded to GitHub. Delete that file to turn phone alerts off.

## At a shop entrance

- Mount the camera inside, high up, looking at the door, with **people's feet in view**
- Put the line on the floor just inside the door, away from where people stand and wait
- The zone is for people who linger. Staff who stand in it cause alerts too
- For all-day use set `save_video: false`: the list of events is small, but video fills the disk
- The computer must stay on and awake. If the program or computer stops, no alerts are sent
- Put up a sign saying that the entrance is filmed

## Set the line and the zone

Edit `settings.yaml`. Positions are fractions of the picture: `[0, 0]` is the top left and
`[1, 1]` the bottom right. Run a few seconds, look at the saved video, and adjust.

- The **yellow line** counts people. Its arrow points "in"; swap `start` and `end` to turn it round
- The **white area** raises alerts, and turns red during one. It alerts once per visit
- A person's position is the point **between their feet**, so put the line and zone on the floor

## If something is wrong

| Problem | Try |
|---|---|
| Small or distant people are missed | `model: accurate`, or move the camera closer |
| Things that are not people get an ID | Raise `confidence` |
| IDs change after someone is hidden | Raise `remember_seconds` |
| Too slow | Lower `frames_per_second` (not below about 5) |

## Limits

- **IDs can swap** when people in a group pass close to each other or behind something. The
  highest ID is not the number of different people: use the line counts instead
- Someone who leaves and comes back gets a new ID
- A phone message needs an internet connection. It is tried four times, then given up
- If a network camera drops out, the program stops and must be started again
- Do not rely on it alone for safety or security

## Privacy

Filming and tracking people is regulated in many countries: check whether you need notices or
consent. There is no face recognition, no pictures are uploaded, and heads are blurred in the saved
video. The blur misses anyone the detector misses, so treat the videos as personal data and
delete them when you no longer need them.

## Tests and licences

`pip install pytest && python -m pytest`

The detection model is YOLOX (Apache-2.0). The tracker follows the ByteTrack method.
