# Beginner's Guide: Your Navo Tech Hub Website

This guide assumes **no coding experience**. Follow the steps in order.
Everything here is **free**.

---

## Step 1: Understand what you have

A website is just a few text files that a web browser knows how to display:

| File | What it is | Do you edit it? |
|---|---|---|
| `index.html` | The **content**: headings, paragraphs, services, FAQ | Yes, to change wording |
| `js/config.js` | **Settings**: your email, phone and the chatbot's answers | **Yes, start here** |
| `css/styles.css` | The **design**: colors, spacing, fonts | Only to change colors |
| `js/main.js` | Makes the menu and contact form work | No |
| `js/chatbot.js` | Makes the AI chat assistant work | No |
| `worker/ai-worker.js` | Optional link to real AI (Step 6) | Only the instructions text |
| `tests/` | Automatic checks that the site works | No |
| `assets/favicon.svg` | The small icon in the browser tab | Optional |

---

## Step 2: Edit your details directly on GitHub (no software needed)

1. Open your repository on **github.com**.
2. Click the `js` folder, then `config.js`.
3. Click the **pencil icon ✏️** (top-right of the file) to edit.
4. Change the text **inside the quotes**, for example:
   ```js
   email: "hello@example.com",   →   email: "you@yourbusiness.com",
   ```
   ⚠️ Keep the quotes `" "` and the comma `,` at the end of each line.
5. Scroll down, click **Commit changes**, then **Commit changes** again.

Do the same in `index.html` to change headings and descriptions. Only change
the words **between** the tags, for example the words between `<h1>` and `</h1>`.

**To change the brand colors:** open `css/styles.css` and change the codes after
`--primary:` and `--accent:` at the top (e.g. `#5b8cff`). You can pick colors at
https://htmlcolorcodes.com.

---

## Step 3: Publish the website with GitHub Pages (free)

My changes are on a separate branch called `claude/wonderful-fermat-q8xigr`.
First, move them into your main branch:

1. On your repository page, click **Pull requests** → **New pull request**.
2. Set **base** to `main` and **compare** to `claude/wonderful-fermat-q8xigr`.
3. Click **Create pull request**, then **Merge pull request** → **Confirm merge**.

Now turn on GitHub Pages:

1. Click **Settings** (top of your repository).
2. In the left menu, click **Pages**.
3. Under **Build and deployment** → **Source**, choose **Deploy from a branch**.
4. Under **Branch**, choose `main` and folder `/ (root)`, then click **Save**.
5. Wait 1–2 minutes and refresh the page. A link appears at the top:
   `https://YOUR-USERNAME.github.io/Navo-Tech-Hub/`

🎉 **Your website is live!** Every time you commit a change to `main`, the site
updates automatically within a minute or two.

> **Note:** GitHub Pages is free for **public** repositories. If your repository
> is private, either make it public (Settings → General → Danger Zone → Change
> visibility) or use Netlify instead (see the end of this guide).

---

## Step 4: Make the contact form deliver to your inbox (free)

Out of the box, the contact form opens the visitor's email app. For a smoother
form that sends messages straight to your inbox:

1. Sign up for free at **https://formspree.io** (50 messages/month free).
2. Click **New Form**, give it a name and enter your email.
3. Copy the form URL. It looks like `https://formspree.io/f/abcdwxyz`.
4. Paste it into `js/config.js`:
   ```js
   formEndpoint: "https://formspree.io/f/abcdwxyz",
   ```
5. Commit. Send yourself a test message from the live site.

---

## Step 5: Customise the chat assistant's answers (free)

The assistant works immediately using answers stored in `js/config.js`
under `knowledge:`. Each answer has **keywords**. When a visitor's question
contains one of the keywords, that answer is shown.

To add a new answer, copy this block and paste it inside the `knowledge: [ ... ]`
list (mind the commas between blocks):

```js
{
  keywords: ["opening hours", "open", "hours"],
  answer: "We're available Monday to Friday, 9am to 5pm."
},
```

---

## Step 6 (optional): Connect the chat to real AI (Claude)

With this step, the assistant can understand **any** question and answer it
naturally, instead of only matching keywords.

**Cost:** Cloudflare Workers is free (100,000 requests/day). The Claude API is
pay-as-you-go: you add credit (a few dollars goes a long way for a small
business website). You can set a monthly spending limit in the Claude Console.

**Why not put the AI key directly in the website?** Anyone can see a website's
code. If your secret key were in it, people could copy it and spend your money.
The Worker keeps the key hidden on Cloudflare's servers.

### 6a. Get a Claude API key
1. Go to **https://platform.claude.com** and create an account.
2. Add a small amount of credit under **Billing**, and set a spend limit.
3. Go to **API Keys** → **Create Key**. Copy the key (starts with `sk-ant-`).
   Keep it secret and never paste it into your website files.

### 6b. Create the Worker on Cloudflare
1. Sign up for free at **https://dash.cloudflare.com**.
2. In the left menu, open **Workers & Pages** → **Create** → **Create Worker**
   (choose the "Hello World" starter). Name it e.g. `navo-ai`, click **Deploy**.
3. Click **Edit code**. Delete everything in the editor, then paste the whole
   contents of `worker/ai-worker.js` from your repository. Click **Deploy**.
4. Go back to the Worker → **Settings** → **Variables and Secrets** → **Add**:
   type **Secret**, name `ANTHROPIC_API_KEY`, value: your `sk-ant-...` key.
   Click **Deploy** to save. (Your website address is already built into the
   code, so only your own site can use the assistant.)
5. Copy your Worker's address, shown on its page, e.g.
   `https://navo-ai.your-name.workers.dev`.

### 6c. Connect your website to the Worker
In `js/config.js`, paste the Worker address:
```js
aiEndpoint: "https://navo-ai.your-name.workers.dev",
```
Commit, wait a minute, open your live site and ask the assistant a question.

If the AI is ever unavailable, the assistant automatically falls back to the
built-in answers, so visitors always get a reply.

**To change how the AI talks**, edit the `SYSTEM_PROMPT` text near the top of the
Worker code in Cloudflare, then click **Deploy**. Keep it updated with your real
services, so the AI doesn't describe things you don't offer.

---

## Step 7 (optional): Use your own domain name

Buy a domain (e.g. `navotechhub.com`) from any registrar (~$10–15/year).
Then in GitHub: **Settings → Pages → Custom domain**, type your domain and
follow GitHub's instructions for the DNS settings. HTTPS is free and automatic.
Then, in your Worker's settings, add a **Text** variable named `ALLOWED_ORIGIN`
with both addresses separated by a comma, e.g.
`https://abrahamnavo21-rgb.github.io,https://navotechhub.com`.

---

## Running the site and tests on your own computer (optional)

You don't need this to publish. It's useful if you want to preview changes first.

1. Install **Node.js** (LTS version) from https://nodejs.org.
2. Download your repository: on GitHub click **Code → Download ZIP**, and unzip it.
3. Open a terminal in that folder and run:
   ```bash
   npm install                  # one time: downloads the testing tools
   npx playwright install chromium   # one time: downloads a test browser
   npm start                    # preview at http://localhost:8080
   npm test                     # runs the 14 automatic checks
   ```
   Press `Ctrl + C` to stop the preview.

Simplest preview of all: double-click `index.html` to open it in your browser.

---

## Alternative free hosting: Netlify

1. Sign up at **https://app.netlify.com** with your GitHub account.
2. **Add new site → Import an existing project → GitHub** → pick this repository.
3. Leave the build settings empty and click **Deploy**.

This also works with private repositories.

---

## Checklist before you share your site

- [ ] Real email, phone and location in `js/config.js`
- [ ] Services and "About us" text in `index.html` match what you really offer
- [ ] Contact form tested (Step 4)
- [ ] Chatbot answers reviewed (Step 5)
- [ ] Page title and description at the top of `index.html` updated (helps Google)
