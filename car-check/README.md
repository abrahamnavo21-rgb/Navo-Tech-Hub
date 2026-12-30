# Navo Car Check

A guided car inspection for people who are about to **buy** or **sell** a used car. It works on a phone, next to the car.

1. **Photos**: it asks for 12 photos (outside, engine, inside, dashboard, VIN, tyres) and takes more if you want
2. **AI inspection** (optional): Claude looks at all photos together, puts a frame around each fault, reads the VIN and the
   mileage, and says when a photo is not good enough
3. **Checks**: simple yes or no questions about the papers, the engine and the test drive, and fault codes from an OBD reader
4. **Result**: a verdict, a score out of 100, what does not add up, the price less repairs, and a PDF report

**The AI does not decide.** It reports what it sees, and you confirm, change or reject it. The verdict and score come from
plain rules in `carcheck/rules.py`, so the same facts always give the same result.

A car is never called good while something is unchecked. It gets no score until every required photo and check is done.

"See a sample car" shows a finished inspection of an invented car. Without AI, everything else works: you look at the
photos and note the faults yourself.

## Start it

This is a server program. It cannot run on GitHub Pages like the rest of this website.

**On your own computer** (Python 3.11 or newer):

```bash
cd car-check
python3 -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
export ANTHROPIC_API_KEY=your-key                     # leave out to run without AI
uvicorn carcheck.server:app
```

Open http://localhost:8000 and create your account.

**Online**, with Docker on your own server:

```bash
docker build -t car-check car-check
docker run -d --restart unless-stopped -p 127.0.0.1:8000:8000 -v cars:/data --env-file car.env car-check
```

Put it behind a web server that provides https (Caddy or nginx), and allow request bodies of 15 MB there. Create your
account straight away: the first account is open to whoever arrives first, and then sign-up closes. Run one copy only. Set
`FORWARDED_ALLOW_IPS=<proxy address>` so that sign-in limits see each visitor's address.

A hosting service that runs Docker, such as Render, works too: use the folder `car-check`, a paid plan and a disk at `/data`.

## Settings

Set these before you start the program (in `car.env` for Docker). Never put this file in Git.

| Setting | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Turns AI on. Get a key at https://platform.claude.com |
| `CAR_AI_MODEL` | `claude-opus-5-6` | The Claude model |
| `CAR_DATA` | `data/` | Where cars, photos and accounts are kept. Back this up |
| `CAR_HTTPS` | `0` | Set to `1` when served over https |
| `CAR_ALLOW_SIGNUP` | `0` | Set to `1` to let more people create accounts. They all use your AI key |

Each AI inspection is one request with all photos, and you pay Anthropic for it. An account can start 20 an hour.

**Forgot the password?** On the machine that runs it: `python -m carcheck.admin owner@example.com`

## How the verdict is made

| Verdict (buying) | When |
|---|---|
| Do not buy until this is cleared up | The papers, the VIN or the mileage do not match, or the right to sell, loans or theft are not cleared |
| Not safe to drive | Any dangerous fault, such as brakes, steering or seat belts |
| Have a mechanic check it before you pay | Any serious fault |
| Not enough has been checked yet | A required photo, check or detail is missing, or the AI was unsure about something |
| Worth buying at the right price | Only faults that can be repaired, or an open question |
| In good condition | At most small marks |

The score starts at 100. A dangerous fault takes off 45, a serious one 22, a moderate one 8 and a minor one 2 (at most 15
for all minor ones). These numbers are a starting point: change them in `rules.py` when you have seen real cars.

It also tests the VIN itself: the letters on any 17-character VIN, and the check digit and model year on cars made for North
America. Shorter chassis numbers, as on cars built for Japan, are accepted.

## Use in any country

- Currency and km or miles are guessed from the country in the browser's language setting. People can choose any currency, and
  the app remembers the last choice (`web/region.js`)
- In Settings, each account chooses the language in which the AI writes its findings: 25 languages in the Latin, Greek and
  Cyrillic alphabets. The rest of the app and the report headings are in English
- The questions about papers are general. Registration, tax and roadworthiness rules differ by country and are not checked

## What it cannot do

- See inside the engine and gearbox, or find every crash repair. A mechanic can
- Look up theft, loans or accident records. It has no access to registers, so it asks you to check them
- Give repair prices. They differ by country, so you enter what a garage tells you
- Be right every time. The AI can miss damage or see damage that is not there. Its accuracy on real cars has not been measured

When someone rejects an AI finding, the PDF report says so.

## Privacy

- Photos are stored without their hidden data, such as the place where they were taken
- **Sent to Claude only when you press "Inspect with AI"**: the photos, make, model, year, fuel, gearbox, mileage, colour and
  the seller's words. The VIN and number plate that you type are left out, but they can be visible in photos. The default model
  needs Anthropic's 30-day data retention. Each account can turn AI off in Settings
- Everything is kept in `CAR_DATA`. It is not encrypted by this program: use an encrypted disk
- Deleting a car or an account erases its photos at once (not from backups you made). Each account sees only its own cars

## Where things are

```
carcheck/rules.py     the photos, the checks, the score and the verdict: change them here
carcheck/ai.py        everything that uses Claude
carcheck/photos.py    turns, shrinks and cleans each photo
carcheck/report.py    the PDF report
carcheck/server.py    accounts, cars and photos
carcheck/sample/      the invented car
web/                  what people see (`region.js`: currency and unit by country)
```

Tests: `pip install pytest httpx && python -m pytest` (no key needed)
