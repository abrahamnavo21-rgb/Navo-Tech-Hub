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
- **The chemistry lab** (`chemistry/`): five libraries in one page.
  - **Elements**: all 118, on a periodic table you can colour by family, by
    solid/liquid/gas or by when each one was found, with a spinning 3D atom
    showing its protons, neutrons and rings of electrons. Edit `chemistry/js/elements.js`
  - **Molecules**: 61 molecules as 3D balls and sticks, in seven groups. Spin
    them, pull them apart, and grow the atoms to their real size. The shapes are
    not typed in by hand: each molecule is a short recipe and
    `chemistry/js/molecules.js` works out where every atom goes, from a flat
    benzene ring to the strained triangle of cyclopropane, so adding one is two
    lines
  - **Reactions**: 29 real reactions, from a gas cooker to photosynthesis, each
    balanced by the page itself and **drawn as the molecules themselves**, so a
    reaction can be read before a formula can. Edit `chemistry/js/reactions.js`
  - **Workbench**: type any formula to see it drawn, weighed and broken down, or
    any equation to have it balanced and drawn. Brackets and hydrates such as
    `CuSO4·5H2O` work
  - **Lessons**: eight narrated 3D films, about a minute each and ten minutes
    in all, built live from the same models as the rest of the lab. Each reads
    itself aloud with subtitles, and can be saved as a video file. A lesson is a
    plain list of steps in `chemistry/js/lessons.js`, so writing one needs no 3D
    code
- Contact form: opens the visitor's email app, or sends via Formspree if configured
- SEO meta tags and a favicon
- Automated tests (browser tests for the site, unit tests for the AI connector)

## Quick start
| Task | How |
|---|---|
| Change business details and chatbot answers | Edit `js/config.js` |
| Change page text | Edit `index.html` |
| Change colors | Edit the top of `css/styles.css` |
| Add a molecule or a reaction | Add a line to `chemistry/js/molecules.js` or `chemistry/js/reactions.js` |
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
chemistry/            the chemistry lab (elements, molecules, reactions, workbench)
  js/chem.js          the sums: formulas, masses, balancing, electron shells
  js/elements.js      all 118 elements
  js/molecules.js     molecule recipes, and the builder that shapes them
  js/reactions.js     the reactions, written without their numbers
  js/model.js         the 3D atom and ball-and-stick models
  js/sketch.js        the flat drawings used in equations and lists
  js/stage.js         the 3D stage the three views share
  js/lessons.js       the lesson scripts: what each film shows and says
  js/studio.js        plays a lesson, and records it as a video
tests/                automated tests
assets/favicon.svg    browser tab icon
```
