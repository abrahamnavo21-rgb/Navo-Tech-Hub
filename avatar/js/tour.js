// =========================================================================
// Navo — the guided tour (about 3 minutes)
// =========================================================================
// Navo shows everything it can do, one chapter at a time, with a clear
// example of each. Press "Watch the tour" to see it, or "Save tour as video"
// to record it straight to a video file.
//
// To change the tour, edit the STEPS list below. Each step can:
//   chapter: "Title"          show a chapter title
//   say: "Text", mood: "..."  Navo says the text with that expression
//   ask: "Question"           Navo answers it like a visitor's question
//   read: "Text"              Navo holds its book and reads the text aloud
//   wave: true                Navo waves
//   pause: 800                wait (milliseconds)

(function () {
  const STORY_OPENING =
    "In a narrow street that smelled of oil and cinnamon, an old clockmaker named Sefa found a robin with a broken wing. " +
    "She could not mend feathers, but she could mend almost anything that ticked. " +
    "So she built the robin a tiny wing of brass and silk, with a spring no bigger than a grain of rice. " +
    "The first time the robin flapped it, the wing went tick, tick, tick, and the bird looked at her in surprise. " +
    "By spring, the robin was singing on her windowsill every morning, exactly on the hour.";

  const STEPS = [
    { chapter: "Welcome" },
    { wave: true, say: "Hi! I'm Navo, the hovering reader-bot from Navo Tech Hub.", mood: "happy" },
    { say: "In this tour, I'll show you everything I can do, with a real example of each. It takes about three minutes.", mood: "neutral" },

    { chapter: "1 · Speaking" },
    { say: "First, speaking. I say every answer out loud, and I show the words in a speech bubble, so you can read along.", mood: "neutral" },
    { say: "In the Voice tab you can pick my voice, and make me faster, slower, higher or lower. You can also mute me and just read.", mood: "happy" },

    { chapter: "2 · Expressions" },
    { say: "Next, my expressions. I react to what I hear, what I say, and what I read.", mood: "neutral" },
    { say: "This is me happy. My eyes smile, my cheeks glow pink, and my data cubes spin a little faster.", mood: "happy" },
    { say: "This is me thinking. My head tilts, one eyebrow goes up, and my cubes turn yellow while I work it out.", mood: "thinking" },
    { say: "And this is me surprised! Big round eyes, a little jump, and bright pink cubes.", mood: "surprised" },
    { say: "When the news is bad, I look sad. My eyes droop, my head drops, and my cubes slow right down.", mood: "sad" },
    { say: "When you press the microphone, I listen. I lean towards you, and sound waves appear by my ear.", mood: "listening" },
    { wave: true, say: "And when you say hello, or tap me, I wave!", mood: "happy" },

    { chapter: "3 · Answering questions" },
    { say: "Now, answering questions. You can type a question, or press the microphone and just say it. Here are a few examples.", mood: "neutral" },
    { ask: "What services do you offer?" },
    { ask: "What is (18 + 6) * 4?" },
    { ask: "What time is it?" },
    { ask: "Tell me a joke" },
    { say: "When my full AI brain is connected, I can answer almost anything, not only these.", mood: "happy" },

    { chapter: "4 · Reading aloud" },
    { say: "Next, reading. Give me any text, open a text file, or pick one of my five stories, and I'll read it aloud and highlight each sentence.", mood: "neutral" },
    { say: "Here's the beginning of an original story, called The Clockmaker's Robin.", mood: "happy" },
    { read: STORY_OPENING },

    { chapter: "5 · Questions about the book" },
    { say: "After I read, you can ask me about it. Watch.", mood: "neutral" },
    { ask: "How big was the spring in the robin's wing?" },
    { ask: "How does it end?" },
    { ask: "How long is it?" },

    { chapter: "6 · Saving videos" },
    { say: "Finally, you can save all of this as a video. Press Record video, or Read and save video, and I'll make a video file with subtitles, just like this one.", mood: "happy" },
    { say: "On a computer, share this tab's audio when your browser asks, and my voice goes into the video too.", mood: "neutral" },

    { chapter: "Thanks for watching!" },
    { wave: true, say: "That's everything! Ask me anything you like, or open the Read tab and pick a story. See you soon!", mood: "happy" },
    { pause: 1200 },
  ];

  const card = document.getElementById("tour-card");
  const chapterEl = card.querySelector(".tour-chapter");
  const askedEl = card.querySelector(".tour-asked");
  const bookBox = document.getElementById("book");
  let running = false;
  let cancelled = false;

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function play({ onStart, onEnd } = {}) {
    if (running) return;
    const bot = window.NavoBot;
    const scene = window.Scene;
    running = true;
    cancelled = false;
    card.hidden = false;
    askedEl.hidden = true;
    if (onStart) await onStart();
    const savedBook = bookBox.value;

    try {
      for (let i = 0; i < STEPS.length && !cancelled; i++) {
        const step = STEPS[i];
        card.dataset.step = String(i);
        if (step.chapter) {
          chapterEl.textContent = step.chapter;
          askedEl.hidden = true;
          await wait(500);
        }
        if (step.wave) scene.wave();
        if (step.say) await bot.say(step.say, step.mood);
        if (step.ask) {
          askedEl.textContent = `You ask: “${step.ask}”`;
          askedEl.hidden = false;
          await wait(900);
          if (cancelled) break;
          await bot.ask(step.ask);
          await wait(300);
        }
        if (step.read) {
          bookBox.value = step.read; // so the questions afterwards are about this text
          await bot.readAloud(step.read);
        }
        if (step.pause) await wait(step.pause);
        if (!cancelled) await wait(250);
      }
    } finally {
      running = false;
      card.hidden = true;
      bookBox.value = savedBook || bookBox.value;
      if (onEnd) await onEnd(cancelled);
    }
  }

  function stop() {
    if (!running) return;
    cancelled = true;
    window.NavoBot.hush();
  }

  window.Tour = { play, stop, steps: STEPS, get running() { return running; } };
})();
