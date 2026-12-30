// Navo Idea Lab: the words and starter content. Edit this file to change ideas, tools or plans.
// Scores, prices and costs are starting guesses, not market research.
window.LAB = (() => {
  // [name, what for, devices, plan]
  const TOOLS = {
    chat: ["Claude, ChatGPT or Gemini", "Write, plan, research and check work", "Phone and laptop", "Free plan"],
    canva: ["Canva", "Posters, slides and simple videos", "Phone and laptop", "Free plan"],
    capcut: ["CapCut", "Edit short videos and add captions", "Phone and laptop", "Free plan"],
    wa: ["WhatsApp Business", "Talk to customers, show a catalogue, save quick replies", "Phone and laptop", "Free app"],
    docs: ["Google Docs and Sheets", "Documents, records and simple reports", "Phone and laptop", "Free"],
    forms: ["Google Forms", "Collect answers and sign-ups", "Phone and laptop", "Free"],
    yt: ["YouTube", "Publish lessons and build an audience", "Phone and laptop", "Free"],
    fb: ["Facebook page", "Reach local people and post samples", "Phone and laptop", "Free"],
    gh: ["GitHub Pages", "Put a simple website online", "Laptop is easier", "Free for public projects"],
    note: ["NotebookLM", "Turn your own notes into study guides", "Phone and laptop", "Free plan"],
    obs: ["OBS Studio", "Record your screen for lessons", "Laptop only", "Free"],
    meet: ["Google Meet", "Teach or talk to customers online", "Phone and laptop", "Free plan"],
    gum: ["Gumroad", "Sell digital downloads", "Phone and laptop", "No monthly fee; takes a cut of each sale"]
  };
  const CHANNELS = {
    wa: ["WhatsApp contacts and groups", "Send a personal message to 5 people who fit. Ask before you post in a group."],
    visit: ["Visit people in person", "Visit 3 places this week. Ask about the problem before you mention your service."],
    ref: ["Ask for introductions", "Ask 3 people you know: who do you know with this problem?"],
    fb: ["Facebook page and groups", "Post one before-and-after example, then ask one question."],
    short: ["Short videos (TikTok, Reels, Shorts)", "Record one 30 to 45 second video that solves one small problem."],
    yt: ["YouTube lessons", "Publish one lesson that answers a question people really ask."],
    li: ["LinkedIn", "Share one useful tip and message 3 people in your field."],
    part: ["Schools, churches and community groups", "Offer one leader a free 30-minute session for their members."],
    demo: ["Free live demo", "Invite 5 people to watch you solve the problem live."]
  };
  const G = { e: "AI entrepreneur", c: "AI content creator", t: "AI educator" };
  // s = problem frequency, cost to start, demand, difficulty, income potential (1 to 5)
  const L = (id, name, goals, s, problem, who, where, solution, first, tools, budget, price, per, channels, watch) =>
    ({ id, name, goals: [...goals], s, problem, who, where, solution, first, tools: tools.split(" "), budget, price, per, channels: channels.split(" "), watch });
  const net = ["Internet data", 0, 10];
  const LIBRARY = [
    L("wa-setup", "WhatsApp reply setup for small shops", "e", [5,1,4,2,4],
      "Shop owners get the same questions all day about price, stock and opening times. Late replies lose sales.",
      "Shops, salons, food sellers and repair businesses that already sell through WhatsApp",
      "Local markets, business WhatsApp groups, shops you already buy from",
      "Set up their WhatsApp Business profile, product catalogue and ready-made replies written with AI.",
      "Do it for one shop: a profile, 10 products and 8 ready-made replies.",
      "wa chat canva", [net, ["Transport to visit shops", 10, 5]], 40, "job", "visit wa ref", "Get the owner to check every price and reply before it goes live."),
    L("posts", "Monthly social posts for local businesses", "ec", [4,1,4,2,4],
      "Business owners know they should post online but do not have the time or ideas.",
      "Restaurants, salons, clinics, schools and shops with a quiet Facebook page",
      "Facebook pages that have not posted for weeks",
      "Make 12 ready-to-post pictures and captions each month using their own photos.",
      "Make 3 free sample posts for one business you know.",
      "canva chat fb", [net], 50, "month", "fb visit wa", "Use the business's real photos and offers. Do not promise a number of sales."),
    L("website", "Simple websites for small businesses", "e", [2,1,3,3,5],
      "Customers cannot find clear information about a business, so they go to one that looks more trusted.",
      "Small businesses, schools and clinics with no website or a broken one",
      "Businesses with a Facebook page but no website link",
      "Build a one-page website with services, prices, map and a WhatsApp button.",
      "Build one demo page for a type of business you know well.",
      "gh chat canva", [net, ["Domain name for your own site", 12, 0]], 150, "job", "visit ref fb", "Agree in writing what is included and how many changes are free."),
    L("records", "Turn paper sales books into clear reports", "e", [5,1,3,3,4],
      "Owners write sales in a book but cannot quickly see profit, debts or best sellers.",
      "Shops, pharmacies and wholesalers that keep paper records",
      "Markets and local business associations",
      "Set up an easy sales sheet and send a one-page summary every week.",
      "Enter one week of sales for one shop and show the owner the summary.",
      "docs chat wa", [net, ["Transport to visit shops", 10, 5]], 30, "month", "visit ref wa", "Sales records are private. Remove names before you use an AI tool, and check every total yourself."),
    L("cv", "CV and job letter help", "et", [3,1,4,1,2],
      "Job seekers have real skills but their CV does not show them clearly.",
      "Graduates and people changing jobs",
      "Universities, training centres and job groups",
      "Interview the person for 20 minutes, then write a clear CV and letter with AI help.",
      "Improve 3 CVs for free and ask for honest feedback.",
      "chat docs wa", [net], 10, "job", "wa fb part", "Only write true facts. Never let AI add skills or jobs the person does not have."),
    L("proposals", "Proposal and report writing for organisations", "e", [3,1,3,3,4],
      "Small organisations lose funding because writing proposals and reports takes too long.",
      "NGOs, churches, community groups and small schools",
      "Community meetings, NGO networks and LinkedIn",
      "Turn their notes into a clear proposal or report that they check and approve.",
      "Rewrite one old report and show the before and after.",
      "chat docs", [net], 75, "job", "ref li part", "Numbers and promises must come from the client. Do not guarantee funding."),
    L("teachers", "AI basics workshop for teachers", "t", [4,2,4,3,4],
      "Teachers spend evenings making lesson plans and tests, and nobody has shown them how AI can help safely.",
      "Private school teachers and school owners",
      "Schools near you and teacher WhatsApp groups",
      "Run a 2-hour hands-on class where each teacher leaves with a finished lesson plan.",
      "Teach 5 teachers for free and collect feedback.",
      "chat canva forms", [net, ["Printed handouts", 15, 0], ["Room and snacks", 25, 0]], 15, "person", "part visit wa", "Teach people to check AI answers and to keep student names out of AI tools."),
    L("staff", "AI skills class for small business teams", "et", [4,2,3,3,5],
      "Staff lose hours on emails, reports and customer replies that AI could help them draft.",
      "Offices with 5 to 30 staff",
      "LinkedIn, business associations and people you have worked with",
      "Teach one half-day class using the team's own daily tasks.",
      "Run a free 30-minute demo for one office.",
      "chat canva meet", [net, ["Printed handouts", 15, 0]], 150, "class", "li ref demo", "Ask what private information staff must never put into AI tools."),
    L("study", "Exam study groups with AI help", "t", [5,1,4,2,3],
      "Students do not have enough practice questions or someone to explain mistakes.",
      "Senior high students and their parents",
      "Schools, churches and parent groups",
      "Run a weekly small group with practice tests and simple explanations.",
      "Run one free session for 4 students in one subject.",
      "note chat meet", [net, ["Printed practice tests", 10, 5]], 12, "month", "part wa ref", "Get a parent's permission. Check every AI answer before students see it."),
    L("videos", "Short AI how-to videos", "ct", [5,1,3,2,3],
      "Beginners hear about AI every day but do not know the first useful thing to do with it.",
      "Phone users who are new to AI",
      "TikTok, YouTube Shorts and Facebook Reels",
      "Publish short videos that each show one useful task from start to finish.",
      "Publish 5 videos in 2 weeks and see which one people save or share.",
      "capcut yt chat", [net, ["Phone stand and small light", 20, 0]], 25, "sponsor or class", "short yt fb", "Views may take months to earn money. Use the videos to sell a class or service first."),
    L("captions", "Captions and clips for churches and speakers", "ec", [4,1,3,2,3],
      "Long talks are recorded but few people watch them, and there are no short clips to share.",
      "Churches, coaches and public speakers who record long videos",
      "YouTube and Facebook pages with long videos",
      "Turn one long video into 5 captioned clips each week.",
      "Make 2 free clips from one public talk, with the owner's permission.",
      "capcut chat", [["Internet data for video uploads", 0, 20]], 40, "month", "ref fb wa", "Get permission first. Never change what the speaker meant."),
    L("templates", "Ready-made AI prompt and template packs", "ct", [3,1,2,2,2],
      "Beginners waste time because they do not know what to ask an AI tool.",
      "Teachers, students or shop owners. Choose one group.",
      "The audience you build through videos and classes",
      "Sell a small pack of tested prompts and Canva templates for one job.",
      "Give 10 prompts to 5 people and ask which ones they used again.",
      "chat canva gum", [net], 7, "pack", "short yt wa", "Hard to sell without an audience. Works better after you start teaching or posting.")
  ];
  const PLAN = [
    ["Write the problem in one simple sentence", "List 10 people who may have this problem", "Talk to 3 of them. Ask questions, do not sell", "Post one short video or tip about the problem"],
    ["Talk to 4 more people", "Make the smallest version of your solution", "Show it to 2 people and ask what is missing", "Write down what you learned as a short lesson"],
    ["Talk to 3 more people so you reach 10", "Let 3 people try your solution", "Tell people your price and ask one to buy", "Share one real result, with permission"],
    ["Follow up with everyone who showed interest", "Deliver your first paid job well", "Ask for feedback and one introduction", "Decide: keep going, change it, or try the next idea"]
  ];
  const SPOT = ["What do people around me complain about every week?", "What task takes someone hours but follows the same steps each time?", "What do people already pay someone else to do?", "What do friends ask me to help with on a phone or laptop?", "Where do businesses lose customers by being slow?", "What was hard for me to learn that I can now teach?"];
  const CRIT = [
    ["freq", "How often the problem happens", ["Once a year", "A few times a year", "Every month", "Every week", "Every day"], 0],
    ["cost", "Cost to start", ["Almost free", "Low", "Medium", "High", "Very high"], 1],
    ["demand", "How much people want it", ["No one has asked", "A few people", "Some people", "Many people", "People already pay"], 0],
    ["diff", "How hard it is for me", ["Very easy", "Easy", "Medium", "Hard", "Very hard"], 1],
    ["income", "Income potential", ["Very small", "Small", "Useful extra money", "Good income", "Could be full-time"], 0]
  ];
  return { TOOLS, CHANNELS, G, LIBRARY, PLAN, SPOT, CRIT };
})();
