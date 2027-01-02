# Navo Receptionist

An AI phone receptionist called Amara, built on ElevenLabs Agents. There are two agents:

| Agent in ElevenLabs | What it does | Its script |
|---|---|---|
| **Navo Receptionist - answers calls** | Answers callers, answers questions, takes messages | `prompt-answering.md` |
| **Navo Receptionist - calls clients** | Calls a client you choose, learns what they need, offers a consultation | `prompt-calling.md` |

Both use the same facts (`company-facts.md`) and the same tool, `send_message_to_team`,
which emails each message to you through the website's Formspree form.

The live copies are in ElevenLabs. These files are the record: **editing them here does not
change the agents.** Make the same edit in ElevenLabs.

Open `preview.html` to see three written example calls. It is a preview only and does not connect to the agents.

## Status
- Not connected to a phone number yet, so it cannot answer or make real calls.
- Passed: gives the right Staff Desk price, does not invent opening hours or an address, says it is an AI.
- Not yet run, because the account had no credits: a full enquiry call, a "do not call me again" call,
  an urgent call being transferred, and a price question not being transferred.
- Not yet tested: a real message arriving in the inbox.

## Before it takes real calls
1. **Credits.** Add credits in ElevenLabs, or wait for the monthly reset.
2. **Run the tests.** In ElevenLabs, run the seven tests (six on the first agent, one on the second).
3. **Talk to it** in the browser from the agent's page. Leave a message and check that the email arrives.
   If it does not, open the form on formspree.io and turn off **reCAPTCHA** and **Restrict to domain**.
4. **Connect a phone number.** ElevenLabs accepts numbers from Twilio, Exotel or a SIP trunk. Check that the provider
   can supply a number that suits your callers, and what calls will cost.
5. **Advertise the new number.** Clients call the new number. **+231 886 689 494** stays as the private phone
   that urgent calls ring. Do not forward it to the receptionist, or a transferred call can come straight back to her.
   When you have the new number, replace the old one in `index.html` (line 32) and `js/config.js` (the website and the Staff Desk page read
   it from there) and in the company facts, here and in ElevenLabs.

## Urgent calls
Urgent means a client's website, system or email is down, a possible hack or lost data, or a caller who says it
cannot wait until the next business day. Amara emails you the details first, then transfers the call. The
transfer runs at any hour, and the phone provider charges for the extra call to your phone. It has not been
tested, because that needs a connected phone number and credits.

## Calling clients
Each call needs two values: `client_name` and `call_reason`. For example: "Martha Kollie" and
"She asked about a website through the contact form."

- Call only people who asked you to, or who are already clients. Check the rules in each country you call.
- When someone asks not to be called, you get an email marked **do not call**. Nothing blocks the number
  automatically: take it off your list yourself.

## Using it for another company
Duplicate the agent, then replace the company name in the script and greeting, the facts document, and the
address the tool sends messages to.
