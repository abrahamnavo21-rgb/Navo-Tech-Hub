// =========================================================================
// NAVO ASSIST: SAMPLE ORGANISATIONS
// =========================================================================
// Everything here is invented for the demo. To show a customer their own
// details, change the names, prices and answers below.
//
//   intents   what people can ask. "words" are matched against the question.
//             An intent either has an "answer" or starts a "flow".
//   flows     step-by-step tasks (see js/brain.js).
//   menu      the first choices people see.

(function (root) {
  const money = (n) => "US$" + n.toLocaleString("en-US");
  const { day, addDays, nextMonday } = root.AssistDates;

  // ---------- Steps shared by several flows ----------
  const isName = (v) => (/\p{L}.*\p{L}/u.test(v) && v.length <= 60 ? null : "Please type a name, for example Mary Kollie.");
  const isPhone = (v) => {
    const n = v.replace(/\D/g, "").length;
    return n >= 7 && n <= 15 && !/[a-z]/i.test(v) ? null : "That doesn't look like a phone number. Please type it with digits only.";
  };
  const isText = (v) => (v.length >= 3 && v.length <= 300 ? null : "Please write a short message (3 to 300 characters).");
  const phone = { key: "Phone", ask: "What phone number can we reach you on?", check: isPhone };

  const human = {
    words: ["human", "person", "someone", "staff", "speak to", "talk to", "call me", "complain", "complaint", "message", "help me"],
    flow: "message",
  };
  const message = {
    title: "Message for staff",
    steps: [
      { key: "Name", ask: "I'll pass a message to our staff. What is your name?", check: isName },
      phone,
      { key: "Message", ask: "What would you like to tell them?", check: isText },
    ],
    done: () => "Your message is with our staff. They will contact you on the number you gave.",
  };

  // ======================== SCHOOL ========================
  const LEVELS = {
    "Nursery": { fee: 120, times: "8:00 to 12:00", exams: "no written exams, teachers report on progress", homework: "Draw your family and name each person." },
    "Primary (Grades 1-6)": { fee: 180, times: "7:45 to 13:30", exams: "Mathematics, English, Science, Social Studies", homework: "Mathematics: page 24, questions 1 to 10.\nEnglish: write 8 sentences about your weekend." },
    "Junior High (Grades 7-9)": { fee: 240, times: "7:45 to 14:30", exams: "Mathematics, English, Science, Social Studies, French", homework: "Mathematics: solve the 6 equations on page 41.\nScience: label the parts of a flower." },
    "Senior High (Grades 10-12)": { fee: 310, times: "7:45 to 15:15", exams: "Mathematics, English, Biology, Chemistry, Physics, Economics", homework: "Biology: notes on photosynthesis.\nEconomics: explain supply and demand with a local market example." },
  };
  const levelFrom = (t) => {
    const names = Object.keys(LEVELS);
    const m = t.match(/\b(?:grade|class|year)\s*(\d{1,2})\b/i);
    if (m) {
      const g = +m[1];
      return g >= 1 && g <= 6 ? names[1] : g <= 9 && g > 0 ? names[2] : g <= 12 && g > 0 ? names[3] : null;
    }
    if (/nursery|kindergarten|\bkg\b/i.test(t)) return names[0];
    if (/primary|elementary/i.test(t)) return names[1];
    if (/junior/i.test(t)) return names[2];
    if (/senior/i.test(t)) return names[3];
    return null;
  };
  const level = { key: "Class", ask: "Which class?", options: () => Object.keys(LEVELS), from: levelFrom };

  // Private details need the student's ID and PIN.
  const STUDENTS = {
    104: { id: "SCS-104", pin: "2468", name: "Amara K.", level: "Grade 5", billed: 180, paid: 110, results: { Mathematics: 78, English: 84, Science: 71, "Social Studies": 88 } },
    207: { id: "SCS-207", pin: "1357", name: "Joseph T.", level: "Grade 9", billed: 240, paid: 240, results: { Mathematics: 65, English: 72, Science: 80, French: 69 } },
  };
  const signIn = { title: "Student sign-in", signIn: true };

  const school = {
    id: "school", icon: "🎓", label: "School", name: "Sunrise Community School", people: "Parents and students",
    welcome: "Hello! Welcome to Sunrise Community School. How can I help you today?",
    menu: ["Fees", "Fee balance", "Exam results", "Apply for a place", "Exam dates", "Report an absence", "More questions"],
    tryThis: ["How much are fees for grade 5?", "What is my child's fee balance?", "I want to apply for a place", "My child is absent today"],
    hint: "Sample student: ID SCS-104, PIN 2468",
    students: STUDENTS,
    intents: {
      "Fees": { words: ["fee", "fees", "tuition", "how much", "cost", "price"], flow: "fees" },
      "Fee balance": { words: ["balance", "owe", "owing", "paid", "outstanding", "remaining"], weight: 2, flow: "balance" },
      "Exam results": { words: ["result", "results", "grades", "marks", "score", "report card"], weight: 2, flow: "results" },
      "Apply for a place": { words: ["apply", "admission", "admissions", "enrol", "enroll", "register", "new student", "join", "a place"], weight: 2, flow: "apply" },
      "Exam dates": { words: ["exam", "exams", "test date", "examination"], weight: 1.5, flow: "exams" },
      "Report an absence": { words: ["absent", "absence", "not coming", "miss school", "sick", "won't be"], weight: 2, flow: "absence" },
      "More questions": { words: ["more"], answer: () => "I can also help with these:", options: ["Homework", "Class times", "How to pay", "Term dates", "Uniform and bus", "Talk to staff"] },
      "Homework": { words: ["homework", "assignment", "home work"], weight: 2, flow: "homework" },
      "Class times": { words: ["class times", "timetable", "start time", "what time", "close", "closing", "opening", "hours"], flow: "times" },
      "How to pay": { words: ["pay", "payment", "mobile money", "momo", "bank", "instal", "installment"], weight: 1.5, answer: () => "You can pay by mobile money, bank deposit or at the school office. Use the student ID as the payment reference so we can match it.\n\nFees can be paid in three parts each term." },
      "Term dates": { words: ["term", "holiday", "vacation", "resume", "reopen", "calendar"], weight: 1.5, answer: (now) => `This term ends on ${day(addDays(nextMonday(now, 5), 4))}.\nNext term starts on ${day(nextMonday(now, 8))}.` },
      "Uniform and bus": { words: ["uniform", "bus", "transport", "shoes"], weight: 1.5, answer: () => `Uniform: a full set is ${money(35)} from the school office.\nSchool bus: ${money(25)} a month, on three routes. Ask staff which route is nearest to you.` },
      "Talk to staff": human,
    },
    flows: {
      message,
      fees: {
        steps: [level],
        done: (d) => { const f = LEVELS[d.Class].fee; return `${d.Class}: ${money(f)} per term, or 3 payments of ${money(f / 3)}.\n\nThis covers tuition and exams. Uniform and bus are separate.`; },
        next: ["How to pay", "Fee balance", "Apply for a place"],
      },
      balance: {
        ...signIn,
        done: (d, bot) => { const s = bot.student, left = s.billed - s.paid; return `${s.name}, ${s.level}\nFees this term: ${money(s.billed)}\nPaid: ${money(s.paid)}\nBalance: ${money(left)}` + (left ? "" : "\n\nAll paid. Thank you!"); },
        next: ["How to pay", "Exam results", "Talk to staff"],
      },
      results: {
        ...signIn,
        done: (d, bot) => {
          const s = bot.student, marks = Object.values(s.results);
          return `${s.name}, ${s.level}, last term:\n` + Object.entries(s.results).map(([k, v]) => `${k}: ${v}%`).join("\n") + `\nAverage: ${(marks.reduce((a, b) => a + b, 0) / marks.length).toFixed(1)}%`;
        },
        next: ["Exam dates", "Fee balance", "Talk to staff"],
      },
      absence: {
        ...signIn, title: "Absence",
        steps: [
          { key: "When", ask: "Which day will the student be away?", options: () => ["Today", "Tomorrow", "Several days"] },
          { key: "Reason", ask: "What is the reason?", check: isText },
        ],
        fill: (d, bot) => ({ Student: `${bot.student.name} (${bot.student.id}, ${bot.student.level})`, ...d }),
        done: (d, bot) => `Thank you. The office has the absence for ${bot.student.name}.`,
        next: ["Homework", "Talk to staff"],
      },
      apply: {
        title: "Admission application",
        intro: "Happy to help you apply. You will need the child's birth certificate, last report card and two photos later. First, a few questions.",
        steps: [
          { key: "Parent", ask: "What is your name?", check: isName },
          { key: "Child", ask: "What is the child's name?", check: isName },
          { ...level, ask: "Which class are you applying for?" },
          phone,
        ],
        done: (d, bot) => `Application received for ${d.Child}. The school will call you to arrange a visit. Please bring the documents with you.`,
        next: ["Fees", "Uniform and bus"],
      },
      exams: { steps: [level], done: (d, bot) => `${d.Class}\nExams: ${LEVELS[d.Class].exams}.\nExam week starts on ${day(nextMonday(bot.now(), 3))}.`, next: ["Homework", "Class times"] },
      homework: { steps: [level], done: (d) => `Homework for ${d.Class}:\n${LEVELS[d.Class].homework}`, next: ["Exam dates", "Talk to staff"] },
      times: { steps: [level], done: (d) => `${d.Class}: ${LEVELS[d.Class].times}, Monday to Friday.`, next: ["Term dates", "Uniform and bus"] },
    },
  };

  // ======================== CLINIC AND HOSPITAL ========================
  const appointment = (departments) => ({
    title: "Appointment",
    steps: [
      {
        key: "For", ask: "What is the appointment for?", options: () => Object.keys(departments),
        from: (t) => Object.keys(departments).find((k) => departments[k].test(t)) || null,
      },
      {
        key: "Day", ask: "Which day suits you?",
        options: (d, bot) => {
          const out = [];
          for (let i = 1; out.length < 3; i++) { const x = addDays(bot.now(), i); if (x.getDay() % 6) out.push(day(x)); }
          return out;
        },
      },
      {
        key: "Time", ask: "Which time? These are free:",
        options: (d, bot) => ["09:00", "10:30", "13:00", "14:30", "16:00"].filter((t) => !bot.booked.has([d.For, d.Day, t].join())),
      },
      { key: "Name", ask: "What is the patient's name?", check: isName },
      phone,
    ],
    done: (d, bot) => {
      bot.booked.add([d.For, d.Day, d.Time].join());
      return `Booked: ${d.For}, ${d.Day} at ${d.Time}.\n\nPlease come 15 minutes early and bring any medicines you take.`;
    },
    next: ["Opening hours", "Talk to staff"],
  });

  // The assistant never diagnoses or suggests medicine.
  const unwell = {
    words: ["fever", "pain", "headache", "malaria", "cough", "sick", "rash", "vomit", "vomiting", "diarrhoea", "diarrhea", "symptom", "symptoms", "medicine", "dose", "tablet", "tablets", "pregnant", "wound", "treat"],
    weight: 1,
    answer: () => "I'm sorry to hear that. I can't diagnose illness or suggest medicine, but a health worker can see you.\n\nGo to the nearest emergency department now if there is trouble breathing, a seizure, heavy bleeding, or the person is confused or hard to wake.",
    options: ["Book an appointment", "Opening hours", "Talk to staff"],
  };

  const clinic = {
    id: "clinic", icon: "🩺", label: "Clinic", name: "Hope Family Clinic", people: "Patients",
    welcome: "Hello! Welcome to Hope Family Clinic. How can I help you today?",
    menu: ["Book an appointment", "Prices", "Opening hours", "Vaccinations", "I feel unwell", "Talk to staff"],
    tryThis: ["I want to see a doctor", "How much is a malaria test?", "My son has a fever", "She can't breathe"],
    intents: {
      "Book an appointment": { words: ["book", "appointment", "see a doctor", "see a nurse", "schedule", "checkup", "check-up"], weight: 2, flow: "book" },
      "Prices": { words: ["price", "prices", "cost", "how much", "charge", "test"], weight: 2, answer: () => `Consultation: ${money(8)}\nMalaria test: ${money(4)}\nBlood pressure check: free\nPregnancy check-up: ${money(10)}\n\nYou can pay with cash or mobile money.`, options: ["Book an appointment", "Opening hours"] },
      "Opening hours": { words: ["open", "opening", "hours", "close", "what time", "where", "location", "address"], weight: 1.5, answer: () => "Monday to Friday: 8:00 to 17:00\nSaturday: 9:00 to 13:00\nSunday: closed\n\nWe are on Market Road, opposite the post office." },
      "Vaccinations": { words: ["vaccine", "vaccines", "vaccination", "vaccinations", "immunisation", "immunization", "injection"], weight: 2, answer: () => "Child vaccinations are every Tuesday and Thursday, 8:30 to 12:00. Please bring the child's vaccination card. The nurse will check which ones are due.", options: ["Book an appointment", "Opening hours"] },
      "I feel unwell": unwell,
      "Talk to staff": human,
    },
    flows: { message, book: appointment({ "General check-up": /check|doctor|fever|sick/i, "Child health": /child|baby|son|daughter/i, "Pregnancy care": /pregnan|antenatal/i, "Vaccination": /vaccin|immuni/i }) },
  };

  const hospital = {
    id: "hospital", icon: "🏥", label: "Hospital", name: "Riverside General Hospital", people: "Patients and families",
    welcome: "Hello! Welcome to Riverside General Hospital. How can I help you today?",
    menu: ["Book a specialist", "Visiting hours", "Find a department", "Test results", "Bills and insurance", "I feel unwell", "Talk to staff"],
    tryThis: ["When can I visit my mother?", "I need an eye doctor", "Where is the maternity ward?", "Are my test results ready?"],
    intents: {
      "Book a specialist": { words: ["book", "appointment", "specialist", "see a doctor", "eye doctor", "eye", "dentist", "heart doctor", "surgeon"], weight: 2, flow: "book" },
      "Visiting hours": { words: ["visit", "visiting", "visitor", "visitors", "hours", "opening hours"], weight: 2, answer: () => "Visiting is every day, 11:00 to 13:00 and 16:00 to 18:30.\n\nTwo visitors at a time, please. Maternity and children's wards let one parent stay at any time.", options: ["Find a department", "Talk to staff"] },
      "Opening hours": { words: ["open", "close"], answer: () => "Emergency: open 24 hours, every day.\nOutpatient clinics: Monday to Friday, 8:00 to 16:30." },
      "Find a department": { words: ["where", "find", "department", "ward", "maternity", "laboratory", "pharmacy", "x-ray"], weight: 1.5, answer: () => "Emergency: ground floor, red entrance (24 hours)\nLaboratory and X-ray: ground floor, Block B\nMaternity: first floor, Block A\nChildren's ward: first floor, Block B\nPharmacy: next to the main entrance", options: ["Visiting hours", "Book a specialist"] },
      "Test results": { words: ["result", "results", "lab", "report"], weight: 2, answer: () => "To protect your privacy, I can't share test results in chat. Please collect them from the laboratory desk, Block B, with your ID and receipt. A doctor can explain them to you.", options: ["Book a specialist", "Find a department"] },
      "Bills and insurance": { words: ["bill", "bills", "insurance", "pay", "payment", "cost", "how much", "price"], weight: 1.5, answer: () => "Pay at the cashier, or with mobile money using your patient number as the reference.\n\nIf you have insurance, bring your card before treatment so the desk can check what is covered. Ask staff about paying in parts.", options: ["Talk to staff"] },
      "I feel unwell": { ...unwell, options: ["Book a specialist", "Find a department", "Talk to staff"] },
      "Talk to staff": human,
    },
    flows: { message, book: appointment({ "Eye clinic": /\beye|sight/i, "Dental": /dent|tooth|teeth/i, "Heart clinic": /heart/i, "Maternity": /pregnan|matern/i, "Children's clinic": /child|baby|son\b|daughter/i }) },
  };

  // ======================== BUSINESS ========================
  const PRODUCTS = {
    "Rice, 25 kg bag": { price: 18, like: /rice/i },
    "Cooking oil, 5 litres": { price: 9, like: /\boil/i },
    "Solar lamp": { price: 14, like: /solar|lamp/i },
    "Phone charger": { price: 5, like: /charger/i },
  };
  const AREAS = { "Collect from the shop": 0, "Town centre": 2, "Outside town": 5 };
  const orderTotal = (d) => PRODUCTS[d.Product].price * d.Quantity + AREAS[d.Delivery];

  const business = {
    id: "business", icon: "🛍️", label: "Business", name: "Kora Market", people: "Customers",
    welcome: "Hello! Welcome to Kora Market. How can I help you today?",
    menu: ["Products and prices", "Place an order", "Track an order", "Delivery", "Returns", "Opening hours", "Talk to staff"],
    tryThis: ["How much is a bag of rice?", "I want to order a solar lamp", "Where is my order?", "Do you deliver?"],
    hint: "Sample order number: 1001",
    intents: {
      "Products and prices": { words: ["product", "products", "price", "prices", "how much", "cost", "sell", "have", "stock"], weight: 1.5, answer: () => Object.entries(PRODUCTS).map(([k, p]) => `${k}: ${money(p.price)}`).join("\n"), options: ["Place an order", "Delivery"] },
      "Place an order": { words: ["buy", "order a", "order some", "to order", "place an order", "purchase"], weight: 2, flow: "order" },
      "Track an order": { words: ["track", "where is my", "my order", "status", "arrive", "late"], weight: 2, flow: "track" },
      "Delivery": { words: ["deliver", "delivery", "shipping", "transport"], weight: 1.5, answer: () => `Town centre: ${money(2)}, same day if you order before 13:00.\nOutside town: ${money(5)}, next day.\nCollecting from the shop is free.`, options: ["Place an order"] },
      "Returns": { words: ["return", "returns", "refund", "broken", "exchange", "faulty"], weight: 2, answer: () => "You can return unused items within 7 days with your receipt. If something arrived broken, tell our staff and they will arrange an exchange.", options: ["Talk to staff"] },
      "Opening hours": { words: ["open", "opening", "hours", "close", "location", "address"], weight: 1.5, answer: () => "Monday to Saturday: 8:00 to 19:00\nSunday: 12:00 to 17:00" },
      "Talk to staff": human,
    },
    flows: {
      message,
      order: {
        title: "Order",
        steps: [
          { key: "Product", ask: "What would you like to order?", options: () => Object.keys(PRODUCTS), from: (t) => Object.keys(PRODUCTS).find((k) => PRODUCTS[k].like.test(t)) || null },
          { key: "Quantity", ask: "How many?", check: (v) => (/^\d+$/.test(v) && +v >= 1 && +v <= 50 ? null : "Please type a number from 1 to 50. For bigger orders, ask to talk to staff.") },
          { key: "Delivery", ask: "Where should it go?", options: () => Object.keys(AREAS) },
          { key: "Name", ask: "What is your name?", check: isName },
          phone,
        ],
        fill: (d) => ({ ...d, Total: money(orderTotal(d)) }),
        done: (d) => `Thank you, ${d.Name}! Your order is in. The total is ${d.Total}, paid on delivery or by mobile money. Our staff will call you to confirm.`,
        next: ["Delivery", "Returns"],
      },
      track: {
        steps: [{ key: "Order", ask: "What is your order number?", check: (v) => (/\d/.test(v) ? null : "Please type the number from your receipt, for example 1001.") }],
        done: (d) => (d.Order.replace(/\D/g, "") === "1001" ? "Order 1001 is packed and goes out for delivery today." : "I can't find that order number. Please check your receipt, or ask to talk to staff."),
        next: ["Track an order", "Talk to staff"],
      },
    },
  };

  root.ASSIST_DATA = { school, hospital, clinic, business };
})(typeof window !== "undefined" ? window : globalThis);
