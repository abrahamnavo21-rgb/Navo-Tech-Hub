// The lessons: short 3D films about chemistry, written as a list of steps.
//
// Nothing here draws anything. Each lesson is a script, and studio.js is what
// puts it on the stage, reads it out and records it. That means a lesson can be
// written, changed and checked without touching any 3D code at all.
//
// A step can carry any of these:
//   chapter: "Title"        put a title on screen for a moment
//   show: { element: 8 }    put that atom on the stage
//   show: { molecule: "H2O" }   put that molecule on the stage
//   say: "..."              the narration, which is also the subtitle
//   aim: { x, y, zoom }     move the camera there over the step
//   spin: false             stop or start the model turning
//   puff: 0.8               grow the atoms towards their real size (molecules)
//   spread: 0.6             pull the atoms apart (molecules)
//   hold: 1200              wait this many milliseconds with nothing said
//
// How long a step lasts is worked out from the words in `say`, so the pictures
// always keep up with the voice. Add `for: 4000` to override it.
(function (root) {
  const LESSONS = [
    // ---------------------------------------------------------------------
    {
      id: "atom",
      title: "What is an atom?",
      about: "Inside the smallest piece of a thing there is: the heavy middle, and the electrons racing round it.",
      steps: [
        { chapter: "What is an atom?" },
        { show: { element: 1 }, spin: true,
          say: "Everything around you is built from atoms. This is the smallest one there is: hydrogen." },
        { aim: { zoom: 1.6 }, for: 4200,
          say: "In the middle sits one red ball. That is a proton, and it is what makes this hydrogen and not anything else." },
        { aim: { zoom: 1 } ,
          say: "Racing around it is one blue electron. The ring shows the path it keeps to." },
        { show: { element: 2 },
          say: "Add a second proton and a second electron, and the atom stops being hydrogen. It becomes helium, the gas that lifts balloons." },
        { show: { element: 6 },
          say: "Six protons, six grey neutrons, six electrons. This one is carbon, and every living thing is built around it." },
        { aim: { x: -0.7, y: 1.4, zoom: 1.3 }, for: 5200,
          say: "Look at the electrons. Two keep to an inner ring, and four more go round outside it. Atoms fill their inner rings first." },
        { show: { element: 26 }, aim: { x: -0.25, y: 0.5, zoom: 0.85 },
          say: "Here is iron, with twenty-six of each. The middle is crowded, and there are four rings of electrons now." },
        { show: { element: 92 }, for: 5600,
          say: "And this is uranium, with ninety-two protons. It is so crowded in the middle that the whole atom is unsteady, and sooner or later it breaks apart." },
        { show: { element: 1 }, aim: { x: -0.25, y: 0.5, zoom: 1 },
          say: "One proton, or ninety-two. That single number is the whole difference between every substance in the universe." }
      ]
    },

    // ---------------------------------------------------------------------
    {
      id: "water",
      title: "Why water is a strange shape",
      about: "Two hydrogens, one oxygen, and the bend that makes rivers, snowflakes and life itself possible.",
      steps: [
        { chapter: "Why water is a strange shape" },
        { show: { molecule: "H2O" }, spin: true,
          say: "This is water. One big red oxygen, and two small white hydrogens." },
        { spin: false, aim: { x: 0, y: 0, zoom: 1.5 }, for: 5200,
          say: "Now look at it face on. The hydrogens do not sit opposite each other. The whole molecule bends, by about a hundred and five degrees." },
        { say: "That bend is not an accident. The oxygen is holding two spare pairs of electrons, and they push the hydrogens down out of the way." },
        { puff: 1, aim: { x: -0.35, y: 0.6, zoom: 1 }, for: 5200,
          say: "Here are the atoms grown to the size they really are. A real molecule is not mostly empty: it is a solid little lump." },
        { puff: 0, spin: true,
          say: "Because of the bend, one end of water is slightly positive and the other slightly negative. So water molecules stick to each other, end to end." },
        { show: { molecule: "CO2" }, spin: false, aim: { x: 0, y: 0, zoom: 1.2 },
          say: "Compare it with carbon dioxide. This one is perfectly straight, so it has no positive end and no negative end, and it does not stick to itself." },
        { say: "That is why carbon dioxide is a gas you breathe out, while water is a liquid you can swim in." },
        { show: { molecule: "H2O" }, spin: true,
          say: "A bend of a hundred and five degrees. It is the reason water climbs up trees, freezes into six-sided snowflakes, and holds life together." }
      ]
    },

    // ---------------------------------------------------------------------
    {
      id: "burning",
      title: "What happens when something burns",
      about: "Follow the atoms through a gas flame: nothing is lost, everything is rearranged.",
      steps: [
        { chapter: "What happens when something burns" },
        { show: { molecule: "CH4" }, spin: true,
          say: "This is methane, the gas that burns on a cooker. One carbon in the middle, with four hydrogens spread as far apart as they can get." },
        { show: { molecule: "O2" }, aim: { x: 0, y: 0, zoom: 1.4 }, spin: false,
          say: "And this is oxygen from the air. Two atoms, holding on to each other twice over." },
        { say: "Burning is these two meeting. It takes one methane and two oxygens, and the flame pulls every one of them to pieces." },
        { show: { molecule: "CO2" }, spin: true, aim: { x: -0.25, y: 0.5, zoom: 1 },
          say: "The carbon finds two oxygens and leaves as carbon dioxide." },
        { show: { molecule: "H2O" },
          say: "The four hydrogens pair up with the oxygen that is left, and leave as two waters. A gas flame is quietly making water the whole time it burns." },
        { say: "Count them. One carbon in, one carbon out. Four hydrogens in, four hydrogens out. Four oxygens in, four oxygens out." },
        { show: { molecule: "CH4" }, spin: true, for: 5600,
          say: "Nothing was destroyed and nothing was made. The atoms were only rearranged, and the energy that held them in their old shape came out as heat and light." }
      ]
    },

    // ---------------------------------------------------------------------
    {
      id: "shapes",
      title: "The shapes molecules make",
      about: "Why some molecules are straight, some bend, and some are little pyramids: electrons pushing each other apart.",
      steps: [
        { chapter: "The shapes molecules make" },
        { show: { molecule: "CO2" }, spin: false, aim: { x: 0, y: 0, zoom: 1.3 },
          say: "Molecules are not thrown together. Their shapes follow one rule: electrons push each other as far apart as they can get." },
        { say: "Carbon dioxide has two things to hold, so they go to opposite sides. The molecule comes out straight." },
        { show: { molecule: "BF3" }, spin: true, aim: { x: -0.1, y: 0.4, zoom: 1.2 },
          say: "Boron has three, so they spread into a flat triangle, at a hundred and twenty degrees to each other." },
        { show: { molecule: "CH4" },
          say: "Carbon has four. Four cannot spread out on a flat sheet, so they push into three dimensions and make a pyramid with a triangle for a base." },
        { show: { molecule: "NH3" },
          say: "Ammonia looks like it only has three, but the nitrogen is hiding a spare pair of electrons on top, pushing down. So it sits like a little stool." },
        { show: { molecule: "H2O" },
          say: "And water is hiding two spare pairs, which is what squashes it into that bend." },
        { show: { molecule: "SF6" }, aim: { x: -0.3, y: 0.7, zoom: 1.1 }, for: 5400,
          say: "Six is the tidiest of all. Sulfur hexafluoride sends one fluorine up, one down, and four round the middle: a perfect eight-sided shape." },
        { show: { molecule: "C6H6" }, spin: false, aim: { x: 0, y: 0, zoom: 1.2 },
          say: "And six carbons can close into a flat ring. This is benzene, and its spare electrons smear right round the ring like a doughnut." },
        { spin: true,
          say: "Straight, flat, pyramid, ring. Every one of them is just electrons getting out of each other's way." }
      ]
    },

    // ---------------------------------------------------------------------
    {
      id: "carbon",
      title: "Carbon, the chain builder",
      about: "One element builds fuel, alcohol, sugar and you, because it can hold hands four ways at once.",
      steps: [
        { chapter: "Carbon, the chain builder" },
        { show: { molecule: "CH4" }, spin: true,
          say: "Carbon can hold on to four things at once. With four hydrogens, you get methane, the simplest fuel there is." },
        { show: { molecule: "C2H6" },
          say: "But carbon can also hold another carbon. Two of them, and six hydrogens, make ethane." },
        { show: { molecule: "C3H8" },
          say: "Three carbons make propane, the gas in a camping stove. Notice the chain is not straight: it zig-zags, because every carbon keeps its arms spread apart." },
        { show: { molecule: "C8H18" }, aim: { x: -0.2, y: 0.5, zoom: 0.9 },
          say: "Eight carbons make octane. Petrol is mostly chains about this long. Longer chains make diesel, then candle wax, then tar." },
        { show: { molecule: "C2H5OH" }, aim: { x: -0.25, y: 0.5, zoom: 1.1 },
          say: "Swap one hydrogen for an oxygen and a hydrogen, and the chain becomes something else entirely: this is the alcohol in beer and wine." },
        { show: { molecule: "CH3COOH" },
          say: "Push one more oxygen on and it turns sour. This is vinegar." },
        { show: { molecule: "C6H12O6" }, aim: { zoom: 0.85 },
          say: "Six carbons, with oxygens all the way along, make glucose: the sugar that nearly every living thing runs on." },
        { show: { molecule: "C2H5NO2" }, aim: { zoom: 1.1 },
          say: "And add nitrogen, and you get an amino acid. String hundreds of these together and you have a protein: hair, muscle, or the stuff that digests your dinner." },
        { show: { molecule: "CH4" }, spin: true, aim: { x: -0.25, y: 0.5, zoom: 1 }, for: 5600,
          say: "Fuel, alcohol, vinegar, sugar, and you. All of it is carbon, holding hands four ways at once." }
      ]
    }
  ];

  // Roughly how long a line takes to say, in milliseconds. Speaking runs at
  // about two and a half words a second, and a step is never shorter than a
  // beat or so, because the pictures need time to land.
  function lengthOf(step) {
    if (step.for) return step.for;
    if (step.hold) return step.hold;
    if (step.chapter) return 2600;
    if (!step.say) return 700;
    const words = step.say.trim().split(/\s+/).length;
    return Math.max(2600, Math.round(words / 2.5 * 1000) + 700);
  }

  // How long the whole lesson runs, in seconds.
  function runtime(lesson) {
    return Math.round(lesson.steps.reduce((a, s) => a + lengthOf(s), 0) / 1000);
  }

  function lesson(id) {
    return LESSONS.find((l) => l.id === id);
  }

  const API = { LESSONS, lengthOf, runtime, lesson };
  if (typeof module === "object" && module.exports) module.exports = API;
  root.Lessons = API;
})(typeof window === "object" ? window : globalThis);
