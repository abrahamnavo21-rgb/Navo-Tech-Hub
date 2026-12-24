# Navo Global AI Agent

A free AI agent anyone in the world can use through a web link. It's a real
**agent**, not just a chatbot: Claude can decide to use **tools** to answer
questions or take actions — look up Navo Tech Hub's services and prices,
send a quote request to your inbox, book free consultations, do exact math,
and tell the time anywhere.

```
 Visitor's browser          Cloudflare (300+ cities)           Anthropic
┌──────────────────┐  ask  ┌───────────────────────┐  ask  ┌───────────┐
│ index.html       │ ────▶ │ agent-worker.js       │ ────▶ │  Claude   │
│ (GitHub Pages)   │ ◀──── │ keeps your key secret │ ◀──── │ the brain │
└──────────────────┘ reply │ runs the tools        │       └───────────┘
                           └───────────────────────┘
```

**Cost:** GitHub Pages and Cloudflare Workers are free at the start. You only
pay Anthropic for the AI messages people send (see "Protecting your wallet").

---

## Deploy from your phone (no computer needed)

GitHub deploys the agent for you: the workflow in
`.github/workflows/deploy-agent.yml` runs the tests and deploys to Cloudflare
whenever something in `ai-agent/worker/` changes on `main`. You set it up once
in your phone's browser. Use "Desktop site" mode if a page is cramped.

1. **Claude API key:** on console.anthropic.com, create a key under
   **API Keys** and set a monthly limit under **Settings → Limits**.
2. **Cloudflare:** sign up at dash.cloudflare.com, open **Workers & Pages**
   once and pick your free `workers.dev` name if asked. Copy your
   **Account ID** (shown on the Workers & Pages page, or in the address bar
   after `dash.cloudflare.com/`).
3. **Cloudflare API token:** profile icon → **My Profile → API Tokens →
   Create Token** → use the **Edit Cloudflare Workers** template → choose your
   account → **Create Token**, and copy it.
4. **GitHub secrets:** in this repo, **Settings → Secrets and variables →
   Actions → New repository secret**, add three secrets:
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ANTHROPIC_API_KEY`.
5. **Deploy:** **Actions** tab → **Deploy AI agent** → **Run workflow**.
   When it's green, open the run and find the `https://navo-global-agent…workers.dev`
   address in the "Deploy to Cloudflare" step.
6. **Connect the page:** edit `ai-agent/js/config.js` on GitHub (pencil
   icon), paste that address into `workerUrl`, and commit to `main`.

After that, editing `booking.js` or `services.js` on GitHub redeploys the
agent automatically.

---

## Put it online from a computer (about 15 minutes)

You need: a free [Cloudflare account](https://dash.cloudflare.com/sign-up),
an Anthropic API key from [console.anthropic.com](https://console.anthropic.com),
and [Node.js](https://nodejs.org) on your computer.

### Step 1 — Deploy the Worker (the backend)

```bash
cd ai-agent/worker
npx wrangler login                        # opens your browser to sign in to Cloudflare
npx wrangler secret put ANTHROPIC_API_KEY # paste your key when asked (it stays secret)
npx wrangler deploy
```

The last command prints your Worker's address, like
`https://navo-global-agent.your-name.workers.dev`. Copy it.

### Step 2 — Connect the page to the Worker

Open `ai-agent/js/config.js` and paste the address:

```js
workerUrl: "https://navo-global-agent.your-name.workers.dev",
```

### Step 3 — Publish the page

Commit and push to your `main` branch. If GitHub Pages is already on for this
repo (Settings → Pages → Deploy from branch `main` / root), your agent is live at:

```
https://abrahamnavo21-rgb.github.io/Navo-Tech-Hub/ai-agent/
```

Send that link to anyone, anywhere. 🌍

### Step 4 — Only your site can use it

`worker/wrangler.toml` already sets
`ALLOWED_ORIGIN = "https://abrahamnavo21-rgb.github.io"`, so other websites
can't use your Worker (or your money). If you move to your own domain, change it
and deploy again.

---

## Your services and prices

The `lookup_service` tool answers "what do you offer?" and "how much?" from
**`worker/services.js`**. Open it to edit your services.

Every service has `startingPrice: null`, so right now the agent says prices are
a fixed quote after a free consultation, as your website does. To publish a
starting price, change it, for example:

```js
startingPrice: "$400",
```

The agent is told never to invent a price, so it only quotes what you write
there. Run `npx wrangler deploy` after any change.

---

## Quote requests (leads in your inbox)

When a visitor wants a quote, Navo collects their name, email, the service and
their project details. It shows them a summary and asks them to confirm, and
only then sends the request. It arrives in your email through
the **same Formspree form as your website's contact form**, with the subject
"New quote request: <service> — <name>". Hit Reply to answer the customer
directly.

- The form address is `QUOTE_FORM_URL` in `worker/wrangler.toml`.
- Bad details (missing name, invalid email, very long text) are never sent;
  Navo asks the visitor to fix them.
- At most one request is sent per message, so visitors can't flood your inbox
  by repeating themselves.

**If quote requests don't arrive,** check your form on formspree.io:
under Settings, turn off **reCAPTCHA** and **Restrict to domain**. The agent sends from Cloudflare's servers,
not from your website, so those settings can block it. Formspree's own spam filter still protects you.

**Test it once after you deploy:** ask Navo for a quote with your own email
address and check your inbox.

---

## Booking free consultations

Visitors can book a free 30-minute consultation in the chat. Navo asks where
they are, shows free times **in their own time zone**, collects their name,
email and topic, asks them to confirm, then books it. You get an email with the
subject "New consultation booking: <your time> — <name>", showing the time in
your time zone and theirs. Reply to send them a meeting link (Google Meet,
Zoom, WhatsApp).

### Set your hours

Edit **`worker/booking.js`**: your time zone, meeting length, opening hours
per weekday, how far ahead people can book, minimum notice, and days off.
**The hours there are a starting example (weekdays, 9:00–12:00 and
14:00–17:00 Monrovia time). Change them to when you're actually free.**

### Stop double-booking (recommended, free)

Without storage, a booking is a *request* that you confirm by email, and two
people could ask for the same time. To reserve times so nobody else can take
them, connect Cloudflare KV storage:

```bash
cd ai-agent/worker
npx wrangler kv namespace create BOOKINGS
```

Copy the `id` it prints into `wrangler.toml` (remove the `#` from the three
`[[kv_namespaces]]` lines), then `npx wrangler deploy`.

Note: Navo doesn't read your Google Calendar, so it can't see your other
plans. Put busy days in `blockedDates`. If you book something else into an
open slot, just email the customer to move it.

---

## Make it YOUR agent

All in `worker/agent-worker.js`:

| Want to change | Edit |
|---|---|
| Its personality and purpose | `SYSTEM_PROMPT` |
| The AI model | `MODEL` (smaller models cost less) |
| Cost and abuse limits | `MAX_TOKENS`, `MAX_AGENT_STEPS`, `MAX_MESSAGES` |
| Add a new ability | add a tool to `TOOLS` **and** a matching case in `runTool()` |

Colors are at the top of `css/style.css`. Redeploy the Worker after changing it.

### Adding a tool — the key agent skill

A tool is just a function Claude can choose to call. To add one:

1. Describe it in `TOOLS` (name, what it does, what input it needs). Claude
   reads the description to decide when to use it, so write it clearly.
2. Add an `if (name === "your_tool")` block in `runTool()` that does the work
   and returns text.
3. Add a friendly label in `TOOL_LABELS` in `js/agent.js`.

Ideas: look up your business's prices, check if a date is free, convert
currencies, search your FAQ.

---

## Protecting your wallet

A public agent means strangers spend your API credit. Built-in protections:
replies are capped (`MAX_TOKENS`), tool loops stop after 5 steps, and long
conversations are refused. Also:

- Set a **monthly spend limit** in the Anthropic console (Settings → Limits).
- Lock `ALLOWED_ORIGIN` to your site (Step 4).
- When it gets popular, add Cloudflare **rate limiting** so one person can't
  send thousands of messages.

---

## Navo Assist (the `assistant/` demo)

The same Worker answers for the Navo Assist demo. Pasting your address into
`ai-agent/js/config.js` connects both pages.

- Typed questions go to Claude, which answers in the person's language using
  only the facts in `assistant/js/data.js`.
- Tapped choices and step-by-step tasks (sign-in, applications, bookings,
  orders) run in the page. IDs, PINs and what people enter there are not sent
  to Claude. The steps themselves are in English.
- If the AI can't be reached, the page uses its ready-made answers.

Its instructions are in `worker/assist.js`.

---

## Tests

From the repo root: `npm test`. The agent tests use a fake Claude, so they're
free and need no key. They check the math, the tool loop, the step limit,
input checks, and that the API key never leaks.

## Files

```
ai-agent/
  index.html              the chat page
  css/style.css           design
  js/config.js            ← paste your Worker address here
  js/agent.js             page logic (sends messages, shows replies)
  worker/agent-worker.js  the agent: tools + agent loop (runs on Cloudflare)
  worker/services.js      ← your services and prices
  worker/assist.js        the AI behind the Navo Assist demo
  worker/booking.js       ← your consultation hours
  worker/scheduler.js     works out free times and time zones
  worker/wrangler.toml    Worker settings
tests/agent.test.js       automated tests
```
