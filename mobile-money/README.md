# Navo Pay: mobile money app

A phone app (front end) and a server (back end) for sending, receiving and
exchanging money in 200 countries and territories and 145 currencies.

**This is a test version. All money in it is pretend.** "Navo Pay" is a working
name: check that nobody else owns it before you launch.

## What it does
- Create an account with a phone number and a 6-digit PIN
- Send money by phone number, in the same currency or to another country
- Request money, and pay or decline requests
- Add money, withdraw, exchange currencies, hold many currencies
- History and receipts to share
- English, French, Spanish, Portuguese, Arabic and Swahili
- Admin page: accounts, freezing, exchange rates, fees earned, ledger check
- Installs on Android and iPhone from the browser (needs an https address)

## Try it
**In the browser, nothing to install:** on GitHub press **Code → Codespaces →
Create codespace**. In the terminal at the bottom type `npm run money`, then
press **Open in Browser**.

**On your computer:** install Node.js 22.13 or newer, then run `npm run money`
in this project's main folder and open http://localhost:3000.

Create two accounts with different numbers (use a private window for the second)
and send money between them.

**Become admin:** register in the app, stop the server with Ctrl+C, then run
`npm run money:admin -- +231886000000` (your number) and start it again.
The Admin button is in Profile.

## Connect MTN's free test area
Without this, adding and withdrawing money is simulated. With it, the "Mobile
money" choice goes through MTN MoMo's test system. **Still no real money.**

1. Sign up free at https://momodeveloper.mtn.com
2. Under **Products**, subscribe to **Collections** (add money) and
   **Disbursements** (withdraw). Each gives you a **primary key**.
3. Give the app the keys, in one of two ways. **Never** put them in a file on
   GitHub or in a chat.
   - **Codespaces:** GitHub → your photo → Settings → Codespaces → New secret.
     Add `MTN_COLLECTION_KEY` and `MTN_DISBURSEMENT_KEY`, allow this
     repository, then stop and restart the codespace.
   - **Your computer:** make a file `mobile-money/.env` (Git ignores it):
     ```
     MTN_COLLECTION_KEY=your-key
     MTN_DISBURSEMENT_KEY=your-key
     ```
4. Run `npm run money`. It should say `add money connected, withdraw connected`.

Good to know:
- MTN's test area accepts only euros, so LRD 500 is sent to it as "EUR 500".
  The app itself still shows LRD.
- No phone rings: MTN's test system answers by itself.
- To see a refusal, register an account in Sweden with one of MTN's test
  numbers, such as `46733123451`. Type it as `733123451`.
- The app sends the account's phone number to MTN, so use made-up numbers.
- If payments stay "Waiting", read the messages in the terminal. "answered 401"
  means a key is wrong.

## Change things
| What | Where |
|---|---|
| Name, fees, limits, second currencies, blocked countries | `server/config.js` |
| Name on the phone's home screen | `public/app.webmanifest` |
| Words and languages | `public/js/words.js` |
| Colors | top of `public/css/app.css` |
| Exchange rates | Admin page in the app |

## Hosting
GitHub Pages cannot run it, because the server needs to run all the time. Use a
host that runs Node.js and has a **permanent disk**. Start command:
`npm run money`. Settings:

| Setting | Meaning |
|---|---|
| `PORT` | Port to listen on (many hosts set this for you) |
| `DB_FILE` | Where to keep the database, on the permanent disk |
| `TRUST_PROXY=1` | Set this if the host puts a proxy in front (most do) |

## How the money is kept safe
- Every movement is written to a ledger whose lines must add up to zero
- Amounts are whole cents, never decimals
- A payment sent twice because of a bad signal is made only once
- The database refuses to let a balance go below zero
- PINs are stored scrambled (scrypt) and lock after 5 wrong tries
- People pay exactly the amount they were shown, or the payment is refused

## Before real money
Do not use this with real money until all of these are done:

1. **Licence.** Moving money for the public needs a licence, or a licensed
   partner, in each country. For Liberia, see [LIBERIA.md](LIBERIA.md).
   Start with one or two countries.
2. **Payment partner.** The MTN connection (`server/mtn.js`) works only with
   MTN's test area. Going live needs MTN's approval, live keys and a review of
   this code. Bank, card and cash are still simulated.
3. **Phone check.** The app does not yet send an SMS code, so anyone can
   register any number. There is also no "forgot my PIN".
4. **Identity checks** (KYC), sanctions screening and fraud monitoring.
5. **Live exchange rates.** The rates here are rough samples.
6. **Terms, privacy policy, backups, and an outside security test.**
7. **Database.** SQLite suits a trial on one server. Move to PostgreSQL to grow.
8. **Translations** checked by native speakers.
