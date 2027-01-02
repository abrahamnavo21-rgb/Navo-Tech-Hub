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

## Status
- Not connected to a phone number yet, so it cannot answer or make real calls.
- Passed: gives the right Staff Desk price, does not invent opening hours or an address, says it is an AI.
- Not yet run, because the account had no credits: a full enquiry call, and a "do not call me again" call.
- Not yet tested: a real message arriving in the inbox.

## Before it takes real calls
1. **Credits.** Add credits in ElevenLabs, or wait for the monthly reset.
2. **Run the tests.** In ElevenLabs, run the five tests (four on the first agent, one on the second).
3. **Talk to it** in the browser from the agent's page. Leave a message and check that the email arrives.
   If it does not, open the form on formspree.io and turn off **reCAPTCHA** and **Restrict to domain**.
4. **Connect a phone number.** ElevenLabs accepts numbers from Twilio, Exotel or a SIP trunk. Check that the provider
   can supply a number that suits your callers, and what calls will cost.
5. **Forward your business line.** To keep your current number, ask your mobile network to forward calls
   to the new number, and ask what forwarding costs.

## Calling clients
Each call needs two values: `client_name` and `call_reason`. For example: "Martha Kollie" and
"She asked about a website through the contact form."

- Call only people who asked you to, or who are already clients. Check the rules in each country you call.
- When someone asks not to be called, you get an email marked **do not call**. Nothing blocks the number
  automatically: take it off your list yourself.

## Using it for another company
Duplicate the agent, then replace the company name in the script and greeting, the facts document, and the
address the tool sends messages to.
