# Navo Tech Hub

A professional business website with an AI chat assistant. Plain HTML, CSS and
JavaScript, ready to host for free on GitHub Pages.

**New here? Read [GUIDE.md](GUIDE.md) for step-by-step instructions.**

## Features
- Responsive design (desktop, tablet, phone) with an accessible mobile menu
- Sections: hero, services, how it works, about, FAQ, contact
- AI chat assistant:
  - works instantly with built-in answers (no setup)
  - optional real AI (Claude) through a free Cloudflare Worker that keeps the API key secret
  - automatic fallback to built-in answers if the AI is unavailable
- **Navo** (`avatar/`): an original isometric character (a hovering reader-bot
  with headphones, a cyan scarf and the N logo) that speaks its answers, listens
  through the microphone, reads books and text aloud, reacts with expressions,
  and answers questions (uses the AI agent when connected, built-in answers otherwise).
  Press **🎬 Record video** (or **Read & save video**) to download what Navo
  says or reads as an MP4/WebM video with subtitles (up to 10 minutes).
  **▶ Watch the tour** shows every feature with an example in about 4 minutes,
  and **🎬 Save tour as video** downloads that tour as a video. Five original
  stories are built in; edit the tour in `avatar/js/tour.js`
- **Inside a car engine** (`engine/`): an interactive 3D engine for children.
  Spin it, see through it, pull it apart, and tap any part for a simple
  explanation. Works on phones and laptops. Edit the words in
  `engine/js/parts.js`
- **Navo Assist** (`assistant/`): a sales demo of a digital assistant for
  schools, hospitals, clinics and businesses. The same conversation can be shown
  as web chat, WhatsApp, SMS or voice, and finished requests land in a staff
  inbox. It uses invented sample data and saves nothing. It works with ready-made
  answers, and uses real AI for typed questions once the agent is connected
  (see `ai-agent/README.md`). The WhatsApp and SMS views are previews, not connected to
  those services. Edit names, prices and answers in `assistant/js/data.js`
- **Navo Fees** (`fees/`): a working tool for private schools. It splits fees into
  small payments, records cash, MTN MoMo, Orange Money and bank payments (in L$ or
  US$), stops a transaction number being used twice, and prepares reminders and
  receipts for WhatsApp or SMS. It works offline. Records are saved only in the
  school's own browser, so schools must keep backup files. It does not collect
  money itself: parents pay the school directly and staff record the payment
- **Navo Match Analyst** (`match-analyst/`): a service for football coaches. Upload a
  match video and get player movement, passes, defensive weaknesses, tactical
  mistakes, a training plan and a PDF report. It needs its own server and does not
  run on GitHub Pages: see `match-analyst/README.md`
- **Navo Staff Desk** (`staff-desk/`): an employee administration assistant for small
  businesses. It tracks when documents expire, prepares employee records, sends renewal
  reminders, and has an AI assistant that reads scans and answers questions. It needs its
  own server and does not run on GitHub Pages: see `staff-desk/README.md`
- **Navo Farm** (`farm/`): a free crop helper for farmers that works without internet.
  It checks photos of cassava and corn leaves on the phone, says when it is not sure,
  and never claims more than it has been tested for. It is **not yet field-tested in
  Liberia**: see `farm/README.md` for the results and how to run that test
- **Staff Desk sales page** (`staff/`): sells Navo Staff Desk and offers a free printable
  checklist. Requests arrive through the same Formspree form as the contact form. Change
  prices and add a WhatsApp button in `staff/config.js`
- Contact form: opens the visitor's email app, or sends via Formspree if configured
- SEO meta tags and a favicon
- Automated tests (browser tests for the site, unit tests for the AI connector)

## Quick start
| Task | How |
|---|---|
| Change business details and chatbot answers | Edit `js/config.js` |
| Change page text | Edit `index.html` |
| Change colors | Edit the top of `css/styles.css` |
| Preview locally | `npm start`, or open `index.html` in a browser |
| Run tests | `npm install && npx playwright install chromium && npm test` |
| Publish | Settings → Pages → Deploy from branch `main` / root |

## Project structure
```
index.html            page content
css/styles.css        design
js/config.js          business settings + chatbot knowledge
js/main.js            menu, contact form
js/chatbot.js         chat widget
worker/ai-worker.js   optional Cloudflare Worker for Claude AI
tests/                automated tests
assets/favicon.svg    browser tab icon
```
