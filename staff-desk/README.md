# Navo Staff Desk

An employee administration assistant for small businesses:

- **Document expiry dates**: IDs, passports, visas, permits, licences, contracts, certificates. See at once what has
  expired, what is due, and what is missing
- **Renewal reminders**: sent by email to the employee, with one daily summary to you. Without email, each reminder
  waits with buttons to open it in WhatsApp or your own email app
- **Employee records**: details, scans and renewal history in one place. Download any record as a PDF, or all staff as
  a spreadsheet
- **AI assistant** (optional): reads expiry dates from a scan, prepares a record from a CV or notes, writes reminders in
  other languages, and answers questions such as "whose permit runs out in March?"

The AI never saves or sends anything. It fills in a form, and you check it. Reminder dates are worked out by plain
rules, not by AI, so reminders keep going when AI is off.

"Try with sample staff" shows everything with invented people. Nothing is ever sent to them.

## Start it

This is a server program. It cannot run on GitHub Pages like the rest of this website.

**On your own computer** (Python 3.11 or newer):

```bash
cd staff-desk
python3 -m venv venv && source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn staffdesk.server:app
```

Open http://localhost:8000 and create your account. Reminders are only sent while the program is running. If it was
off, it catches up when it starts.

**Online, with Render** (the easiest way; about $7.25 a month in December 2026, check
[their prices](https://render.com/pricing)):

1. Sign up at https://render.com with your GitHub account and add a payment card
2. Choose **New**, then **Blueprint**, and pick this repository. Render reads `render.yaml` and shows what it will create
3. Press **Deploy Blueprint** and wait until the service is live
4. Open its `onrender.com` address and **create your account at once**. The first person to do so owns the app, and then
   sign-up closes
5. To turn on email or AI, open the service, then **Environment**, and add the settings below

Render encrypts the disk and keeps a daily copy for seven days. Free plans do not work: they cannot keep files or send
email.

**On your own server**, with Docker:

```bash
docker build -t staff-desk staff-desk
docker run -d --restart unless-stopped -p 127.0.0.1:8000:8000 -v staff:/data --env-file staff.env staff-desk
```

Put it behind a web server that provides https (Caddy or nginx), and allow request bodies of 10 MB there. Create your
account straight away: the first account is open to whoever arrives first, and then sign-up closes. Run one copy only.
Set `FORWARDED_ALLOW_IPS=<proxy address>` so that sign-in limits see each visitor's address.

## Settings

Set these before you start the program (in `staff.env` for Docker). Never put this file in Git.

| Setting | Default | Meaning |
|---|---|---|
| `STAFF_DATA` | `data/` | Where records, scans and accounts are kept. Back this up |
| `STAFF_HTTPS` | `0` | Set to `1` when served over https |
| `STAFF_ALLOW_SIGNUP` | `0` | Set to `1` to let more businesses create accounts |
| `STAFF_SMTP_HOST`, `STAFF_SMTP_PORT` | none, `587` | Your mail server. Email is off until the host is set |
| `STAFF_SMTP_USER`, `STAFF_SMTP_PASSWORD` | none | Sign-in for the mail server |
| `STAFF_SMTP_FROM` | the user | Address that reminders come from |
| `STAFF_SMTP_SECURITY` | `starttls` (`ssl` on port 465) | Use `none` only for a mail server on the same machine |
| `ANTHROPIC_API_KEY` | none | Turns AI on. Get a key at https://platform.claude.com |
| `STAFF_AI_MODEL` | `claude-opus-5-6` | The Claude model |

For Gmail: host `smtp.gmail.com`, your address as the user, and an
[app password](https://support.google.com/accounts/answer/185833), not your normal one. Then press **Send a test email**
in Settings.

**Forgot the password?** On the machine that runs it (on Render: the service's **Shell** page):
`python -m staffdesk.admin owner@example.com`

## When reminders go out

By default 60, 30, 14, 7 and 1 days before a document expires, on the last day, and weekly for four weeks after.
Change the days, the hour and who is reminded in Settings. Each reminder is sent once. Failed emails are tried again
every hour, five times. Reminders stop when you record a renewal, and for people who have left.

## Privacy

These are sensitive records. Tell your staff what you keep, and follow the data protection law of your country.

- Everything is kept in `STAFF_DATA` on your server. It is not encrypted by this program: use an encrypted disk, and
  protect your backups
- Deleting an employee or an account erases the record and scans at once (not from backups you made)
- **Sent to Claude only when you use the AI**: a scan, CV or notes when you press the button to read them; in the
  assistant, your questions with names, jobs, contact details, start dates and expiry dates. Document numbers, birth dates, addresses,
  emergency contacts and notes are left out of the assistant. The default model needs Anthropic's 30-day data
  retention. Each business can turn AI off in Settings
- Each account sees only its own staff. There is one sign-in per business, without separate roles

Reminders are a help, not legal advice. Check the rules for permits and licences in your country.

## Where things are

```
staffdesk/rules.py       document kinds and the reminder dates: add your own kinds here
staffdesk/reminders.py   who is reminded, the messages, the daily run
staffdesk/ai.py          everything that uses Claude
staffdesk/answers.py     the assistant's answers without AI
staffdesk/report.py      the PDF record and the spreadsheet
staffdesk/server.py      accounts, records, scans
web/                     what the manager sees
```

Tests: `pip install pytest httpx && python -m pytest` (no key or mail server needed)
