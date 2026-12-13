// =========================================================================
// NAVO TECH HUB — SERVICES & PRICES
// =========================================================================
// The agent's "lookup_service" tool reads this list to answer questions
// about what you offer and what it costs. Edit it to match your business,
// then run `npx wrangler deploy` again.
//
// startingPrice:
//   - Leave as null  -> the agent says the price is a fixed quote after a
//                       free consultation (your current policy).
//   - Set a text      -> e.g. "$400" — the agent quotes it as a STARTING price.
// The agent is told never to invent a price that isn't written here.

export const BUSINESS = {
  name: "Navo Tech Hub",
  howToBook:
    "Book a free consultation through the contact form at " +
    "https://abrahamnavo21-rgb.github.io/Navo-Tech-Hub/#contact",
};

export const SERVICES = [
  {
    id: "ai-automation",
    name: "AI Automation",
    description:
      "Chatbots that answer customers 24/7, drafted email replies, sorted " +
      "enquiries, and connected tools so repetitive tasks happen automatically.",
    timeline: "1–3 weeks for a chatbot; larger projects are delivered in stages",
    startingPrice: null,
    keywords: ["ai", "automation", "automate", "chatbot", "bot", "workflow", "agent"],
  },
  {
    id: "websites",
    name: "Website Development",
    description:
      "Fast, mobile-friendly, professional websites that turn visitors into customers.",
    timeline: "1–3 weeks for a simple business website",
    startingPrice: null,
    keywords: ["website", "web", "site", "landing page", "online store", "shop", "design"],
  },
  {
    id: "data",
    name: "Data & Analytics",
    description:
      "Turning your business numbers into clear dashboards and reports that help you decide.",
    timeline: "Depends on your data; agreed in the consultation",
    startingPrice: null,
    keywords: ["data", "analytics", "dashboard", "report", "excel", "numbers"],
  },
  {
    id: "cloud",
    name: "Cloud Solutions",
    description:
      "Moving your email, files and tools to the cloud with automatic backups, " +
      "so your team can work securely from anywhere.",
    timeline: "Agreed in the consultation",
    startingPrice: null,
    keywords: ["cloud", "email", "backup", "google workspace", "microsoft", "files"],
  },
  {
    id: "it-security",
    name: "IT Support & Security",
    description:
      "Friendly help when something breaks, regular maintenance, backups and " +
      "security best practices to keep your business safe.",
    timeline: "Ongoing support; setup agreed in the consultation",
    startingPrice: null,
    keywords: ["support", "it", "security", "secure", "fix", "virus", "hack", "maintenance"],
  },
  {
    id: "ai-training",
    name: "AI Training",
    description:
      "Hands-on, beginner-friendly workshops that teach your team to use AI " +
      "tools productively and safely.",
    timeline: "Sessions scheduled to suit your team",
    startingPrice: null,
    keywords: ["training", "workshop", "course", "learn", "teach", "lesson"],
  },
];
