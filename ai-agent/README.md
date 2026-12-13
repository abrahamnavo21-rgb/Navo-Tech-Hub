# Navo Global AI Agent

A free AI agent anyone in the world can use through a web link. It's a real
**agent**, not just a chatbot: Claude can decide to use **tools** to answer
questions — a Navo Tech Hub service and price lookup, an exact calculator,
and a world clock.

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

## Put it online (about 15 minutes)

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

### Step 4 — Lock it to your site (important)

Right now any website could use your Worker (and your money). In
`worker/wrangler.toml`, change:

```toml
ALLOWED_ORIGIN = "https://abrahamnavo21-rgb.github.io"
```

Then run `npx wrangler deploy` again.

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
  worker/wrangler.toml    Worker settings
tests/agent.test.js       automated tests
```
