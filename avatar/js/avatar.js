// =========================================================================
// Navo — the page: speaking, listening, reading and reacting
// =========================================================================
// Speaking and listening use the browser's built-in Web Speech API, so they
// are free and need no account. If a browser can't speak, Navo still
// moves its mouth and shows the words in a speech bubble.

(function () {
  const $ = (id) => document.getElementById(id);
  const scene = window.Scene;
  const brain = window.Brain;
  const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  const ui = {
    status: $("status"), speech: $("speech"), reactions: $("reactions"), log: $("log"),
    form: $("ask-form"), q: $("question"), mic: $("mic"), chips: $("chips"),
    book: $("book"), page: $("page"), file: $("file"), samples: $("samples"),
    read: $("read"), pause: $("pause"), stop: $("stop"),
    voice: $("voice"), rate: $("rate"), pitch: $("pitch"), mute: $("mute"),
  };

  // Five original stories written for Navo. Add your own: "Title": "Text",
  const SAMPLES = {
    "The Lighthouse Robot":
      "On a rocky island far out at sea, there lived a small robot named Pip. Pip was not built for adventure. It was built to polish brass, sweep stairs and wind the old clock in the lighthouse kitchen. " +
      "Every night, Pip climbed all one hundred and twelve spiral steps to the top of the tower and polished the great lamp until it shone like a second moon. " +
      "The keeper, an old woman called Auntie Grace, would sit by the window with her tea and say, a light is only a light, Pip, until somebody needs it. Then it is a promise. " +
      "One stormy evening, the wind howled so hard that the windows rattled in their frames. Just as the first boats were heading home, the great lamp flickered, buzzed, and went dark. " +
      "Pip searched every drawer and cupboard, but there was no spare bulb anywhere. Out in the black water, it could hear a fishing boat calling, lost in the waves. " +
      "Pip thought about what Auntie Grace had said. Then it opened the little door on its chest, where its heart light glowed a soft blue, and turned it up as bright as it could possibly go. " +
      "It climbed onto the lamp stand and began to turn slowly, around and around, so that its beam swept across the sea. " +
      "Its battery grew hot. Its joints began to ache. But Pip kept turning, all through the storm, until at last the fishing boat bumped safely against the harbour wall. " +
      "In the morning, the fishermen climbed the hill with a brand new bulb and a bright red scarf they had knitted on the boat. " +
      "From that day on, the island had two lights: the great lamp at the top of the tower, and the little robot who kept the promise.",

    "Why the Sky Is Blue":
      "Sunlight looks white, but it is really a mix of every colour of the rainbow, all travelling together. You can see this for yourself when sunlight passes through a glass of water and splits into a rainbow on the table. " +
      "Each colour of light travels as a wave. Red light has long, lazy waves. Blue and violet light have short, quick waves. " +
      "When sunlight enters our air, it bumps into tiny gas molecules, much smaller than a speck of dust. These molecules are just the right size to bounce short waves around, but they let long waves slip past. " +
      "So blue light gets scattered in every direction, all across the sky. Wherever you look, some of that scattered blue light is heading towards your eyes, and the whole sky looks blue. " +
      "You might wonder why the sky is not violet, since violet waves are even shorter. Part of the reason is that sunlight has less violet in it, and part is that our eyes are much better at seeing blue. " +
      "At sunset, everything changes. The sun is low, so its light has to travel sideways through much more air before it reaches you. " +
      "By the time it arrives, most of the blue has been scattered away. What is left are the long waves: the warm yellows, oranges and reds that paint the evening clouds. " +
      "So every blue morning and every orange evening is the same sunlight, telling the same story, through a different amount of air.",

    "The Seed and the Stone":
      "A seed fell from a passing bird and landed in a crack between two stones at the edge of a busy road. " +
      "The stones were very old and very proud. Nothing can grow here, said the first stone. The road is too dusty and the carts are too heavy. You might as well give up, said the second. " +
      "The seed did not argue. Seeds are not good at arguing. Instead, it waited. " +
      "When the rain came, it drank every drop that trickled into the crack. When the sun came, it turned towards the warmth. Slowly, a thin green shoot pushed its way up into the light. " +
      "The stones laughed. A cart will crush you by Tuesday, they said. But the carts rolled past, and the little shoot bent, and straightened, and grew. " +
      "Seasons turned. The shoot became a sapling, and the sapling became a young tree. Its roots wriggled deep into the ground, gently and patiently, until one spring morning there was a loud crack. The two proud stones had split apart. " +
      "Years later, a tall tree stood beside the road. Travellers rested in its shade, children climbed its branches, and birds built nests where the seed had once been dropped. " +
      "None of them knew it had started as something so small. But the tree remembered. Patience, it would have said, if trees could talk, is a kind of strength that grows quietly, until one day everyone can see it.",

    "The Clockmaker's Robin":
      "In a narrow street that smelled of oil and cinnamon, an old clockmaker named Sefa found a robin with a broken wing lying beside her door. " +
      "She was not a doctor, and she could not mend feathers. But she could mend almost anything that ticked. " +
      "So she carried the robin inside, set it in a teacup lined with cotton, and began to work. For seven nights, her lamp burned late. " +
      "She cut a wing of thin brass, lined it with silk, and fitted it with a spring no bigger than a grain of rice. She tested it a hundred times on her workbench, adjusting a screw here and a gear there. " +
      "The first time the robin flapped its new wing, it went tick, tick, tick, and the bird looked at her in complete surprise. Sefa laughed so hard that she had to sit down. " +
      "The robin learned to fly again, a little crooked at first, then straight and strong. It could have flown away. Instead, it chose to stay. " +
      "Every morning, it perched on her windowsill and sang, exactly on the hour, never a second early and never a second late. " +
      "The neighbours began to set their clocks by it. People came from other towns to hear the robin that kept perfect time. " +
      "When Sefa grew too old to climb the ladder to her highest shelves, the robin fetched the tiny screws for her, one at a time, in its beak. " +
      "And when people asked her which was the finest clock she had ever made, Sefa would smile and point to the windowsill.",

    "The Rainy Season Library":
      "In a small town where the rainy season lasted for months, a girl named Musu loved books more than anything. The trouble was that the town had only six of them, and she had read every one eleven times. " +
      "When the rains came, the roads turned to red mud, the power often went out, and the evenings grew long and dark. " +
      "One afternoon, a delivery truck slid to a stop outside the school. Inside were four wooden crates. The first held books. The second held more books. The third held even more books. " +
      "The fourth crate held something Musu had never seen before: a solar lamp, with a small panel that could drink the sunlight during the day and glow all through the night. " +
      "But there was a problem. There was no library, only an empty storeroom with a leaking roof. " +
      "So Musu made a plan. She asked her uncle for spare roofing sheets. She asked the carpenter for planks. She asked her friends for their afternoons. " +
      "Together, they patched the roof, built shelves, and sorted every book by colour, because nobody could agree on any other way. " +
      "Every morning, Musu set the solar panel on the window ledge, catching what sun the clouds allowed. Every evening, the little lamp glowed, and children came through the rain with their sandals in their hands. " +
      "They read about deserts and oceans, about stars and engines, about children in faraway cities who also loved stories. " +
      "By the end of the rainy season, the library had a name painted over the door, in Musu's best handwriting: The Light That Stays On.",
  };
  Object.keys(SAMPLES).forEach((t) => ui.samples.add(new Option(t, t)));

  // ---- Status ---------------------------------------------------------------
  function setStatus(text) { ui.status.textContent = text; }
  $("brain-info").textContent = brain.connected
    ? "🧠 Connected to the Navo AI agent (Claude)."
    : "🧠 Using built-in answers. To give Navo full AI answers, deploy the AI agent and paste its address into ai-agent/js/config.js (see ai-agent/README.md).";

  // ---- Voices -----------------------------------------------------------------
  let voices = [];
  function loadVoices() {
    if (!synth) return;
    voices = synth.getVoices().filter((v) => /^en/i.test(v.lang));
    if (!voices.length) voices = synth.getVoices();
    const saved = localStorage.getItem("navobot-voice");
    ui.voice.innerHTML = "";
    voices.forEach((v, i) => ui.voice.add(new Option(`${v.name} (${v.lang})`, String(i))));
    let pick = voices.findIndex((v) => v.name === saved);
    if (pick < 0) pick = voices.findIndex((v) => /google|natural|samantha|daniel|aria|jenny/i.test(v.name));
    ui.voice.value = String(Math.max(0, pick));
  }
  if (synth) {
    loadVoices();
    synth.addEventListener?.("voiceschanged", loadVoices);
  } else {
    ui.voice.add(new Option("Speech isn't supported in this browser", ""));
    ui.voice.disabled = true;
  }
  ui.voice.addEventListener("change", () => {
    const v = voices[+ui.voice.value];
    if (v) localStorage.setItem("navobot-voice", v.name);
  });
  ui.rate.addEventListener("input", () => { $("rate-val").textContent = (+ui.rate.value).toFixed(1); });
  ui.pitch.addEventListener("input", () => { $("pitch-val").textContent = (+ui.pitch.value).toFixed(1); });
  $("test-voice").addEventListener("click", () => say("Hello! I'm Navo. This is how I sound.", "happy"));

  // ---- Speaking -----------------------------------------------------------------
  // Removes emoji and symbols that would sound odd when read aloud.
  function forSpeech(text) {
    return text
      .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
      .replace(/https?:\/\/\S+/g, "the link on screen")
      .replace(/[*_#`>]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  let speakToken = 0;
  // Speaks one piece of text. Resolves when finished (or cancelled).
  function speakChunk(text, onWord) {
    const token = speakToken;
    return new Promise((resolve) => {
      const clean = forSpeech(text);
      const done = () => resolve(token === speakToken);
      if (!clean) return done();
      // How long it would take to say: used when there is no voice to hear.
      const ms = Math.min(12000, (380 * clean.split(" ").length) / +ui.rate.value);
      if (!synth || ui.mute.checked || !synth.getVoices().length) {
        return setTimeout(done, ms);
      }
      const u = new SpeechSynthesisUtterance(clean);
      const v = voices[+ui.voice.value];
      if (v) u.voice = v;
      u.rate = +ui.rate.value;
      u.pitch = +ui.pitch.value;
      u.onboundary = (e) => { if (e.name !== "sentence") { scene.mouthPulse(); onWord && onWord(e.charIndex); } };
      u.onend = done;
      // If the voice fails, keep the mouth moving as if it spoke.
      u.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? done() : setTimeout(done, ms));
      synth.speak(u);
      // Chrome sometimes never fires "end"; this keeps us from waiting forever.
      setTimeout(done, 2000 + (clean.length * 160) / u.rate);
    });
  }

  function stopSpeaking() {
    speakToken++;
    if (synth) synth.cancel();
    scene.setSpeaking(false);
  }

  let bubbleTimer = null;
  function showBubble(text) {
    clearTimeout(bubbleTimer);
    ui.speech.textContent = text.length > 260 ? text.slice(0, 257) + "…" : text;
    ui.speech.hidden = false;
  }
  function hideBubbleSoon() {
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { ui.speech.hidden = true; }, 2500);
  }

  // Says a whole reply, sentence by sentence (long utterances get cut off in some browsers).
  async function say(text, mood) {
    stopSpeaking();
    stopReading(true);
    const token = ++speakToken;
    scene.setMood(mood || brain.moodOf(text));
    react(mood || brain.moodOf(text));
    showBubble(text);
    scene.setSpeaking(true);
    setStatus("Speaking…");
    for (const s of brain.sentences(text)) {
      if (token !== speakToken) return;
      await speakChunk(s);
    }
    if (token !== speakToken) return;
    scene.setSpeaking(false);
    setStatus("Ready");
    hideBubbleSoon();
    setTimeout(() => { if (token === speakToken && !reading) scene.setMood("neutral"); }, 2500);
  }

  // ---- Reactions (floating emoji) --------------------------------------------
  const REACT = { happy: ["💖", "✨", "😊"], surprised: ["❗", "😮", "⚡"], thinking: ["💡", "❓", "🤔"], sad: ["💧", "🥺"], listening: ["👂", "🎵"], neutral: [] };
  function react(mood, count = 2) {
    const set = REACT[mood] || [];
    for (let i = 0; i < Math.min(count, set.length); i++) {
      const el = document.createElement("span");
      el.textContent = set[Math.floor(Math.random() * set.length)];
      el.style.left = 40 + Math.random() * 20 + "%";
      el.style.animationDelay = i * 0.25 + "s";
      ui.reactions.appendChild(el);
      setTimeout(() => el.remove(), 2600);
    }
  }

  // ---- Conversation ----------------------------------------------------------------
  function addLog(role, text, note) {
    const div = document.createElement("div");
    div.className = `msg ${role}`;
    div.textContent = text;
    if (note) {
      const small = document.createElement("small");
      small.textContent = note;
      div.appendChild(small);
    }
    ui.log.appendChild(div);
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  let busy = false;
  async function ask(question) {
    question = question.trim();
    if (!question || busy) return;
    busy = true;
    stopSpeaking();
    addLog("user", question);
    ui.q.value = "";
    scene.setMood("thinking");
    react("thinking", 1);
    setStatus("Thinking…");
    showBubble("…");
    try {
      const { reply, mood, source, action } = await brain.respond(question, { book: currentBook() });
      addLog("bot", reply, source === "ai" ? "🧠 AI agent" : "");
      if (action === "wave") scene.wave();
      busy = false;
      await say(reply, mood);
    } catch (err) {
      busy = false;
      addLog("bot", "Oops, something went wrong. Please try again.");
      say("Oops, something went wrong. Please try again.", "sad");
    }
  }

  ui.form.addEventListener("submit", (e) => { e.preventDefault(); ask(ui.q.value); });
  ui.chips.addEventListener("click", (e) => { if (e.target.matches(".chip")) ask(e.target.textContent); });
  $("example-chips").addEventListener("click", (e) => { if (e.target.matches("button.chip")) ask(e.target.textContent); });

  // ---- Listening (microphone) --------------------------------------------------------
  let recognizer = null;
  if (!Recognition) {
    ui.mic.disabled = true;
    ui.mic.title = "Voice input isn't supported in this browser (try Chrome or Edge)";
  }
  ui.mic.addEventListener("click", () => {
    if (!Recognition) return;
    if (recognizer) { recognizer.stop(); return; }
    stopSpeaking();
    recognizer = new Recognition();
    recognizer.lang = navigator.language || "en-US";
    recognizer.interimResults = true;
    recognizer.maxAlternatives = 1;
    let finalText = "";
    recognizer.onstart = () => {
      ui.mic.classList.add("on");
      scene.setMood("listening");
      setStatus("Listening…");
      showBubble("I'm listening… 👂");
    };
    recognizer.onresult = (e) => {
      let text = "";
      for (const r of e.results) text += r[0].transcript;
      ui.q.value = text;
      if (e.results[e.results.length - 1].isFinal) finalText = text;
    };
    recognizer.onerror = (e) => {
      if (e.error === "not-allowed") addLog("bot", "I need permission to use your microphone. You can allow it in the browser's address bar.");
    };
    recognizer.onend = () => {
      ui.mic.classList.remove("on");
      recognizer = null;
      const text = finalText || ui.q.value;
      if (text.trim()) ask(text);
      else { scene.setMood("neutral"); setStatus("Ready"); ui.speech.hidden = true; }
    };
    recognizer.start();
  });

  // ---- Reading ------------------------------------------------------------------------
  let reading = false;
  let paused = false;
  let readIndex = 0;
  let readSentences = [];
  let lastBook = "";

  function currentBook() { return (ui.book.value.trim() || lastBook).slice(0, 20000); }

  ui.samples.addEventListener("change", () => {
    if (!ui.samples.value) return;
    stopReading();
    ui.book.value = SAMPLES[ui.samples.value];
  });
  ui.file.addEventListener("change", async () => {
    const f = ui.file.files[0];
    if (!f) return;
    if (f.size > 2_000_000) { addLog("bot", "That file is too big for me. Please pick a text file under 2 MB."); return; }
    stopReading();
    ui.book.value = (await f.text()).slice(0, 200000);
    ui.samples.value = "";
    scene.setMood("surprised");
    react("surprised", 1);
    setTimeout(() => scene.setMood("neutral"), 1200);
  });

  function renderPage() {
    ui.page.innerHTML = "";
    readSentences.forEach((s, i) => {
      const span = document.createElement("span");
      span.textContent = s + " ";
      span.dataset.i = i;
      ui.page.appendChild(span);
    });
  }
  function highlight(i) {
    ui.page.querySelectorAll(".now").forEach((el) => el.classList.remove("now"));
    const el = ui.page.querySelector(`[data-i="${i}"]`);
    if (el) {
      el.classList.add("now");
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }
  // Click a sentence to jump there.
  ui.page.addEventListener("click", (e) => {
    const i = e.target.dataset && e.target.dataset.i;
    if (i === undefined) return;
    readIndex = +i;
    if (reading) { stopSpeaking(); paused = false; readLoop(); }
  });

  async function readLoop() {
    const token = ++speakToken;
    reading = true;
    scene.setReading(true);
    scene.setSpeaking(true);
    scene.setMood("happy");
    setStatus(`Reading ${readIndex + 1}/${readSentences.length}`);
    while (readIndex < readSentences.length) {
      const s = readSentences[readIndex];
      highlight(readIndex);
      setStatus(`Reading ${readIndex + 1}/${readSentences.length}`);
      showBubble(s);
      // React to what's happening in the story.
      const m = brain.moodOf(s);
      scene.setMood(m === "neutral" ? "happy" : m);
      if (m !== "neutral") react(m, 1);
      const finished = await speakChunk(s);
      if (!finished || token !== speakToken) return;
      readIndex++;
    }
    if (quietEnd) { stopReading(true); return; } // the tour carries on by itself
    stopReading(true);
    await say("The end! Did you enjoy it? Ask me anything about it.", "happy");
    if (autoRecord) finishRecording();
  }

  // Reads a text aloud and resolves when it is finished or stopped (used by the tour).
  let quietEnd = false;
  let readDone = null;
  function readAloud(text) {
    return new Promise((resolve) => {
      stopReading(false);
      ui.book.value = text;
      quietEnd = true;
      readDone = resolve;
      startReading();
    });
  }

  function startReading() {
    const text = ui.book.value.trim();
    if (!text) {
      say("Please give me something to read first! Paste some text or pick a sample story.", "thinking");
      return;
    }
    stopSpeaking();
    if (text !== lastBook || readIndex >= readSentences.length) {
      lastBook = text;
      readSentences = brain.sentences(text);
      readIndex = 0;
      renderPage();
    }
    ui.book.hidden = true;
    ui.page.hidden = false;
    paused = false;
    ui.read.textContent = "▶ Read aloud";
    ui.pause.disabled = false;
    ui.stop.disabled = false;
    ui.pause.textContent = "⏸ Pause";
    readLoop();
  }

  function pauseReading() {
    if (!reading) return;
    if (!paused) {
      paused = true;
      stopSpeaking(); // resume restarts the current sentence: works in every browser
      scene.setReading(true);
      scene.setMood("neutral");
      ui.pause.textContent = "▶ Resume";
      setStatus("Paused");
    } else {
      paused = false;
      ui.pause.textContent = "⏸ Pause";
      readLoop();
    }
  }

  // keepPlace: true pauses the story where it is (to answer a question);
  // false closes the book and goes back to the text box.
  function stopReading(keepPlace) {
    if (reading) {
      reading = false;
      paused = false;
      stopSpeaking();
      scene.setReading(false);
      ui.pause.disabled = true;
      ui.stop.disabled = true;
      ui.pause.textContent = "⏸ Pause";
      ui.speech.hidden = true;
      setStatus("Ready");
    }
    if (readDone) {
      const done = readDone;
      readDone = null;
      quietEnd = false;
      done();
    }
    if (!keepPlace) {
      readIndex = 0;
      ui.page.hidden = true;
      ui.book.hidden = false;
      highlight(-1);
    }
  }

  ui.read.addEventListener("click", startReading);
  ui.pause.addEventListener("click", pauseReading);
  ui.stop.addEventListener("click", () => {
    stopReading(false);
    scene.setMood("neutral");
    if (autoRecord) finishRecording();
  });

  // ---- Video recording --------------------------------------------------------------------
  const rec = window.Recorder;
  const recBtn = $("rec");
  const recTime = $("rec-time");
  const recSound = $("rec-sound");
  let autoRecord = false; // true when "Read & save video" started the recording

  if (!rec.supported) {
    recBtn.disabled = true;
    $("read-rec").disabled = true;
    recBtn.title = "This browser can't record video. Try Chrome, Edge, Firefox or Safari 15+.";
  }
  if (!rec.canAskForSound) {
    recSound.checked = false;
    recSound.disabled = true;
    $("rec-hint").textContent = "This browser can't record the voice, so videos are silent with subtitles.";
  }
  rec.onTick = (secs) => {
    const m = Math.floor(secs / 60), sec = Math.floor(secs % 60);
    recTime.textContent = `● REC ${m}:${String(sec).padStart(2, "0")}`;
  };

  async function beginRecording() {
    if (rec.recording) return true;
    recBtn.disabled = true;
    const result = await rec.start({ sound: recSound.checked });
    recBtn.disabled = false;
    if (!result) return false;
    recBtn.classList.add("on");
    recBtn.textContent = "⏹ Stop & download";
    recTime.hidden = false;
    if (recSound.checked && !result.withSound) {
      addLog("bot", "🎬 Recording without sound (the tab audio wasn't shared). The video will have subtitles.");
    }
    return true;
  }

  async function finishRecording() {
    autoRecord = false;
    recBtn.classList.remove("on");
    recBtn.textContent = "🎬 Record video";
    recTime.hidden = true;
    const file = await rec.stop();
    if (!file) return;
    const div = document.createElement("div");
    div.className = "msg bot";
    div.textContent = "🎬 Your video is ready! It should download by itself. If not, use the button.";
    const video = document.createElement("video");
    video.src = file.url;
    video.controls = true;
    video.playsInline = true;
    const a = document.createElement("a");
    a.className = "download";
    a.href = file.url;
    a.download = file.name;
    a.textContent = `⬇ Download ${file.name}`;
    div.append(video, a);
    ui.log.appendChild(div);
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  recBtn.addEventListener("click", async () => {
    if (rec.recording) return finishRecording();
    if (await beginRecording()) say("Recording! Ask me something or let me read to you.", "happy");
  });

  $("read-rec").addEventListener("click", async () => {
    if (!ui.book.value.trim()) {
      say("Please give me something to read first! Paste some text or pick a sample story.", "thinking");
      return;
    }
    if (!(await beginRecording())) return;
    autoRecord = true;
    startReading();
  });

  // ---- Guided tour ----------------------------------------------------------------------------
  const tourBtn = $("tour");
  const tourRecBtn = $("tour-rec");
  function tourButtons(running) {
    tourBtn.textContent = running ? "⏹ Stop tour" : "▶ Watch the tour";
    tourRecBtn.disabled = running || !rec.supported;
    recBtn.disabled = (running && !rec.recording) || !rec.supported;
  }
  function showTab(name) {
    const tab = document.querySelector(`.tab[data-tab="${name}"]`);
    if (tab) tab.click();
  }
  tourBtn.addEventListener("click", () => {
    if (window.Tour.running) { window.Tour.stop(); return; }
    stopReading(false);
    showTab("talk");
    tourButtons(true);
    window.Tour.play({ onEnd: () => tourButtons(false) });
  });
  tourRecBtn.addEventListener("click", async () => {
    if (window.Tour.running || rec.recording) return;
    stopReading(false);
    showTab("talk");
    if (!(await beginRecording())) return;
    tourButtons(true);
    window.Tour.play({
      onEnd: async () => {
        tourButtons(false);
        await finishRecording();
      },
    });
  });

  // ---- Tabs -------------------------------------------------------------------------------
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((t) => { t.classList.toggle("active", t === tab); t.setAttribute("aria-selected", t === tab); });
      document.querySelectorAll(".tab-body").forEach((b) => { b.hidden = b.id !== `tab-${tab.dataset.tab}`; });
    });
  });

  // ---- Poke the robot -------------------------------------------------------------------
  const POKES = [
    ["Hehe, that tickles! 😄", "happy"],
    ["Whoa! You surprised me! ❗", "surprised"],
    ["Hello! Need anything? 👋", "happy"],
    ["Beep boop! I'm awake! 🤖", "surprised"],
  ];
  let pokeIndex = 0;
  $("scene").addEventListener("click", () => {
    if (reading || busy || (window.Tour && window.Tour.running)) return;
    const [line, mood] = POKES[pokeIndex++ % POKES.length];
    scene.wave();
    say(line, mood);
  });

  // ---- Eyes follow the pointer ----------------------------------------------------------
  window.addEventListener("pointermove", (e) => scene.lookAt(e.clientX, e.clientY));

  // Say hello once the visitor interacts (browsers block sound before that).
  let greeted = false;
  function greet() {
    if (greeted) return;
    greeted = true;
    scene.wave();
  }
  setTimeout(greet, 800);
  window.addEventListener("beforeunload", () => synth && synth.cancel());

  // For automated tests.
  window.NavoBot = { beginRecording, finishRecording, ask, say, startReading, stopReading, readAloud,
    hush() { stopReading(true); stopSpeaking(); }, get reading() { return reading; } };
})();
