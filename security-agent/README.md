# AI Vulnerability-Report Agent

A beginner security tool. It takes raw output from a security scanner and uses
Claude (Anthropic's AI) to write a clean, plain-English report with severity
ratings and fixes — the kind of report a small-business owner can actually read.

This is **learning project #1** on the path to building AI security tools.

---

## ⚠️ Legal & ethical use — read this first

Only scan systems you **own** or have **written permission** to test. Safe,
legal practice targets:

- Your own test website
- **OWASP Juice Shop** running on your own computer
- **TryHackMe** / **Hack The Box** labs
- An official **bug-bounty program** (HackerOne, Bugcrowd) that invites testing

Scanning someone else's system without permission is a crime. The trust you
build by staying legal is the whole value of a security career — don't trade it.

---

## Setup (one time)

You need Python 3 installed. Then, inside this folder:

```bash
# 1. (Recommended) create a private workspace for the libraries
python3 -m venv venv
source venv/bin/activate        # on Windows: venv\Scripts\activate

# 2. install the Anthropic library
pip install -r requirements.txt

# 3. add your Claude API key (get one at console.anthropic.com)
export ANTHROPIC_API_KEY="your-key-here"     # Windows: set ANTHROPIC_API_KEY=your-key-here
```

> Your API key is a password. Never paste it into the code and never commit it.
> The `.gitignore` here already blocks `.env` and `*.key` files.

---

## Run it

```bash
python report_agent.py sample_scan.txt
```

You'll see a report printed on screen, and a copy saved as `report_<date>.md`.

The included `sample_scan.txt` is **fake data** so you can try the tool without
scanning anything. Later, replace it with real output from a scan of a system
you're allowed to test.

---

## How it works (3 simple steps)

1. **Read** — opens the scan text file.
2. **Analyze** — sends the text to Claude with instructions to explain, rate,
   and suggest fixes.
3. **Save** — writes a tidy report file.

All three steps are in `report_agent.py`, heavily commented so you can read and
change them.

---

## Try these next (small experiments)

- Edit the `prompt` text in `report_agent.py` and re-run. Notice how the report
  changes. **This is the core skill: good instructions = good output.**
- Make your own `sample_scan.txt` with different issues.
- Install **Nmap** and scan your *own* machine:
  `nmap -sV localhost > my_scan.txt`, then run the agent on `my_scan.txt`.

---

## Where this is heading

Once this works, the next versions add:
- Running the scanner automatically from inside Python
- A nicer report format (HTML/PDF)
- A simple web page so clients can upload a scan themselves

That's a real service you could offer under Navo Tech Hub.
