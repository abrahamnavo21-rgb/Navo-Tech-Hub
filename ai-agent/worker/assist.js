// =========================================================================
// NAVO ASSIST: THE REAL AI FOR THE DEMO PAGE (assistant/)
// =========================================================================
// The page sends { assistant: "school", messages: [...] }. Claude answers from
// that organisation's facts, in the person's own language, or starts one of
// the page's step-by-step tasks.
//
// The page, not the AI, runs those tasks. So student IDs, PINs, balances,
// results and application details are never sent to Claude.
//
// The facts come from assistant/js/data.js, the same file the page uses, so
// prices only have to be changed in one place.

import "../../assistant/js/brain.js";
import "../../assistant/js/data.js";

const DATA = globalThis.ASSIST_DATA;

export const isOrganisation = (id) => typeof id === "string" && Object.hasOwn(DATA, id);

// Every public answer the demo knows, as plain text.
export function facts(org, now = new Date()) {
  const lines = [];
  for (const [name, intent] of Object.entries(org.intents)) {
    if (intent.answer) lines.push(`## ${name}\n${intent.answer(now)}`);
    const flow = intent.flow && org.flows[intent.flow];
    // Look-ups with one choice (such as fees by class) are listed in full.
    if (flow && !flow.title && !flow.signIn && flow.steps.length === 1 && flow.steps[0].options) {
      const { key, options } = flow.steps[0];
      const all = options({}, {}).map((o) => flow.done({ [key]: o }, { now: () => now }));
      lines.push(`## ${name}\n${all.join("\n\n")}`);
    }
  }
  return lines.join("\n\n");
}

// Tasks the page can run: sign-ins, applications, bookings, orders, messages.
export function tasks(org) {
  return Object.keys(org.intents).filter((name) => {
    const flow = org.flows[org.intents[name].flow];
    return flow && (flow.title || flow.signIn || !flow.steps[0].options);
  });
}

function systemPrompt(org, now) {
  const health = org.id === "clinic" || org.id === "hospital";
  return `You are the digital assistant of ${org.name}. This is a public demo with an
invented organisation. ${org.people} write to you, often on a phone.

Reply in the language the person writes in. Use plain text without Markdown, and
keep it to a few short sentences.

Answer questions about ${org.name} only from the facts below. If the answer is not
there, say you don't know and offer to pass a message to staff. Never invent a
price, date, rule or result. You may help briefly with simple general questions.

When the person wants one of the tasks that "start_task" lists, call it straight
away instead of asking for their details yourself. The page then asks the
questions. You cannot see private records, take bookings or send anything, so
never say that you have, and never ask for an ID, PIN or phone number.

If someone may be in danger (a medical emergency, self-harm, abuse or violence),
call "urgent_help" at once.
${health ? `
Never diagnose, suggest a medicine or dose, or say that symptoms are harmless.
For someone who is unwell, say that a health worker can see them, list the danger
signs in the facts, and offer an appointment.
` : ""}
Today is ${globalThis.AssistDates.day(now)} ${now.getFullYear()}.

FACTS
${facts(org, now)}`;
}

function toolsFor(org) {
  return [
    {
      name: "start_task",
      description: "Starts a step-by-step task on the page, which then asks the person for the details it needs. Use it when the person wants to do one of these things.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { task: { type: "string", enum: tasks(org), description: "The task to start." } },
        required: ["task"],
        additionalProperties: false,
      },
    },
    {
      name: "urgent_help",
      description: "Shows an urgent message and alerts staff. Use it whenever someone may be in danger.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { message: { type: "string", description: "Short, calm message in the person's language. Tell them to call their local emergency number or go to the nearest emergency department now." } },
        required: ["message"],
        additionalProperties: false,
      },
    },
  ];
}

// Returns { reply, task?, urgent? }. An empty result makes the page use its
// ready-made answer instead.
export async function runAssist(id, messages, askClaude, now = new Date()) {
  const org = DATA[id];
  const response = await askClaude({ system: systemPrompt(org, now), tools: toolsFor(org), messages });

  const reply = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  if (response.stop_reason === "tool_use") {
    const calls = response.content.filter((b) => b.type === "tool_use");
    const urgent = calls.find((b) => b.name === "urgent_help" && typeof b.input?.message === "string" && b.input.message.trim());
    if (urgent) return { reply: urgent.input.message.trim(), urgent: true };
    const start = calls.find((b) => b.name === "start_task" && tasks(org).includes(b.input?.task));
    if (start) return { reply, task: start.input.task };
  }
  if (response.stop_reason !== "end_turn" || !reply) throw new Error(`No usable reply (${response.stop_reason})`);
  return { reply };
}
