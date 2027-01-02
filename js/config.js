/* ==================================================================
   SITE SETTINGS  —  This is the main file you will edit.
   ------------------------------------------------------------------
   Change the text between the quotes "like this". Keep the quotes,
   commas and brackets exactly where they are.
   ================================================================== */
window.SITE_CONFIG = {

  // ---------- Your business details ----------
  businessName: "Navo Tech Hub",
  email: "abrahamnavo21@gmail.com",
  phone: "+231 886 689 494",
  location: "Remote · Serving clients worldwide",

  // ---------- Contact form ----------
  // Leave empty ("") and the form opens the visitor's email app instead.
  // For a proper form that sends messages to your inbox for free,
  // create a form at https://formspree.io and paste its URL here,
  // for example: "https://formspree.io/f/abcdwxyz"
  formEndpoint: "https://formspree.io/f/maejoozo",

  // ---------- AI chat assistant ----------
  // Leave empty ("") to use the built-in answers below (free, no setup).
  // To use real AI, follow "Step 6" in GUIDE.md and paste your
  // Cloudflare Worker URL here, for example:
  // "https://navo-ai.your-name.workers.dev"
  aiEndpoint: "",

  chatWelcome: "Hi! 👋 I'm the Navo Tech Hub assistant. Ask me about our services, pricing or how to get started.",

  chatSuggestions: ["What services do you offer?", "How much does it cost?", "How do I get started?"],

  // ---------- Built-in answers ----------
  // The assistant looks for these keywords in a visitor's question
  // and replies with the matching answer. Add as many as you like.
  knowledge: [
    {
      keywords: ["hello", "hi", "hey", "good morning", "good afternoon"],
      answer: "Hello! 😊 How can I help you today? You can ask about our services, prices or how we work."
    },
    {
      keywords: ["service", "offer", "do you do", "help with", "provide"],
      answer: "We offer:\n• AI Automation (chatbots, smart workflows)\n• Website Development\n• Data & Analytics\n• Cloud Solutions\n• IT Support & Security\n• AI Training for teams\nWhich one interests you?"
    },
    {
      keywords: ["school fees", "navo fees", "tuition"],
      answer: "Navo Fees helps private schools split fees into small payments, record cash and mobile money, and remind parents kindly. Open it from the Services section on this page, or use the contact form and we'll help you set it up."
    },
    {
      keywords: ["price", "cost", "how much", "pricing", "budget", "quote", "expensive", "cheap"],
      answer: "Every project gets a clear, fixed quote after a free consultation, so you know the price up front. Small projects are very affordable. Want to book a free consultation? Just use the contact form below."
    },
    {
      keywords: ["start", "begin", "get started", "consultation", "book", "meeting", "appointment"],
      answer: "Getting started is easy:\n1. Fill in the contact form on this page\n2. We'll book a free consultation\n3. You get a clear plan and quote\nNo commitment needed!"
    },
    {
      keywords: ["chatbot", "automation", "automate", "ai", "artificial intelligence", "workflow"],
      answer: "Our AI Automation service can answer customer questions 24/7, draft email replies, sort enquiries and connect your tools so repetitive tasks happen automatically. It saves time and helps you respond faster."
    },
    {
      keywords: ["website", "web site", "web design", "landing page", "online store", "shop"],
      answer: "We build fast, mobile-friendly websites that look professional and help turn visitors into customers. A simple business website usually takes 1–3 weeks."
    },
    {
      keywords: ["cloud", "email setup", "microsoft", "google workspace", "backup"],
      answer: "We help move your email, files and tools to the cloud, with automatic backups, so your team can work securely from anywhere."
    },
    {
      keywords: ["security", "secure", "safe", "privacy", "data", "hack", "virus"],
      answer: "Security is a priority. We set up backups, protection and best practices, and we use reputable AI providers. Your data is never shared without your permission."
    },
    {
      keywords: ["support", "it help", "broken", "problem", "fix", "issue"],
      answer: "Our IT Support service gives you friendly, reliable help when something goes wrong, plus regular maintenance to prevent problems in the first place."
    },
    {
      keywords: ["training", "learn", "teach", "workshop", "course"],
      answer: "We run hands-on AI workshops that teach your team to use tools like AI assistants productively and safely. Sessions are beginner-friendly."
    },
    {
      keywords: ["how long", "time", "timeline", "fast", "quick", "when"],
      answer: "Simple websites and chatbots usually take 1–3 weeks. Larger automation projects are delivered in stages so you see results quickly."
    },
    {
      keywords: ["contact", "email", "phone", "call", "reach", "talk"],
      answer: "You can reach us using the contact form at the bottom of this page, or by email or phone (listed in the Contact section). We reply within one business day."
    },
    {
      keywords: ["thank", "thanks", "great", "awesome", "perfect"],
      answer: "You're welcome! 😊 Is there anything else I can help you with?"
    }
  ],

  // Reply used when no keyword matches.
  fallbackAnswer: "Good question! I don't have a detailed answer for that yet, but our team would be happy to help. Please use the contact form below and we'll get back to you within one business day."
};
