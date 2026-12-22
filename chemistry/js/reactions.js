// The reaction library: things that actually happen when chemicals meet.
//
// The equations here are written WITHOUT the numbers in front. The page works
// those out itself with Chem.balance, so a new reaction only needs the
// formulas. To add one, copy a block and change it:
//
//   { name: "...", kind: "...", equation: "A + B -> C",
//     watch: "what you would see", where: "where you meet it" }
//
// Every reaction is checked by the tests, so a typo in a formula shows up at
// once instead of teaching somebody something wrong.
(function (root) {
  const REACTIONS = [
    // --- Burning ------------------------------------------------------------
    { name: "Gas cooker", kind: "Burning", equation: "CH4 + O2 -> CO2 + H2O",
      watch: "A blue flame. Blue means it is getting all the oxygen it needs; a yellow flame is one that is short of air.",
      where: "Every gas hob, gas boiler and Bunsen burner." },
    { name: "Camping stove", kind: "Burning", equation: "C3H8 + O2 -> CO2 + H2O",
      watch: "Propane burns hot and clean. Shake the bottle and you can hear liquid, because squeezing the gas hard turns it into one.",
      where: "Camping stoves, patio heaters and barbecues." },
    { name: "Petrol in an engine", kind: "Burning", equation: "C8H18 + O2 -> CO2 + H2O",
      watch: "A bang, thousands of times a minute. Look at how much oxygen one petrol molecule needs: that is why an engine gulps air.",
      where: "Inside the cylinders of a petrol car." },
    { name: "Hydrogen burning", kind: "Burning", equation: "H2 + O2 -> H2O",
      watch: "An almost invisible flame and a squeaky pop. The only thing it leaves behind is water.",
      where: "Rockets, and the fuel cells in hydrogen buses." },
    { name: "Charcoal", kind: "Burning", equation: "C + O2 -> CO2",
      watch: "A red glow with no flame. Carbon burns as a solid, so it glows instead of flickering.",
      where: "A barbecue, once the lighting flames have died down." },
    { name: "Magnesium flare", kind: "Burning", equation: "Mg + O2 -> MgO",
      watch: "A blinding white light, too bright to look at, leaving a puff of white powder.",
      where: "Emergency flares, fireworks and old camera flashes." },

    // --- Acids and bases ----------------------------------------------------
    { name: "Volcano in a bottle", kind: "Acids and bases", equation: "NaHCO3 + CH3COOH -> CH3COONa + H2O + CO2",
      watch: "A great fizzing foam. The bubbles are carbon dioxide escaping, and the froth is just bubbles caught in the liquid.",
      where: "Baking soda and vinegar, the classic kitchen experiment." },
    { name: "Cake rising", kind: "Acids and bases", equation: "NaHCO3 + HCl -> NaCl + H2O + CO2",
      watch: "Gas trapped inside the batter. Each bubble pushes the cake up and then sets there, which is why cake is full of holes.",
      where: "Baking powder in a sponge cake, and indigestion tablets in a stomach." },
    { name: "Neutralising", kind: "Acids and bases", equation: "NaOH + HCl -> NaCl + H2O",
      watch: "Nothing at all to see, but the beaker goes warm. A dangerous acid and a dangerous alkali turn into salt water.",
      where: "Treating a chemical spill, and settling an acid stomach." },
    { name: "Acid on limestone", kind: "Acids and bases", equation: "CaCO3 + HCl -> CaCl2 + H2O + CO2",
      watch: "The stone fizzes and slowly disappears. Geologists drip acid on a rock to find out if it is limestone.",
      where: "Caves being eaten out of rock, and limescale coming off a tap." },
    { name: "Acid on a metal", kind: "Acids and bases", equation: "Zn + H2SO4 -> ZnSO4 + H2",
      watch: "Bubbles climbing off the metal. Hold a lit splint over them and they pop: that is hydrogen.",
      where: "A school laboratory, and rust damage inside machinery." },
    { name: "Acid rain", kind: "Acids and bases", equation: "SO2 + O2 + H2O -> H2SO4",
      watch: "Nothing, until years later: stone statues lose their faces and lakes go empty.",
      where: "Downwind of coal fires and volcanoes." },

    // --- Swapping partners --------------------------------------------------
    { name: "Iron rusting", kind: "Swapping partners", equation: "Fe + O2 -> Fe2O3",
      watch: "Orange-brown flakes. Rust takes up more room than the iron it came from, so it pushes itself off and lets the air at more iron.",
      where: "Any damp iron gate, bike chain or old car." },
    { name: "Golden rain", kind: "Swapping partners", equation: "Pb(NO3)2 + KI -> PbI2 + KNO3",
      watch: "Two clear liquids meet and a cloud of bright yellow appears from nowhere, then settles as glittering flakes.",
      where: "A chemistry demonstration. Lead is poisonous, so this one stays behind glass." },
    { name: "Silver on copper", kind: "Swapping partners", equation: "Cu + AgNO3 -> Cu(NO3)2 + Ag",
      watch: "Grey silver whiskers grow on the copper wire while the liquid turns blue. The copper is pushing the silver out.",
      where: "Silver plating, and school lessons about which metals are pushier." },
    { name: "Thermite", kind: "Swapping partners", equation: "Al + Fe2O3 -> Al2O3 + Fe",
      watch: "White-hot sparks and a dribble of molten iron. Aluminium wants the oxygen more than iron does, and takes it.",
      where: "Welding railway tracks together where they lie." },
    { name: "Sodium in water", kind: "Swapping partners", equation: "Na + H2O -> NaOH + H2",
      watch: "The metal skates about on the surface, fizzing, then often catches fire. Never try this one.",
      where: "Behind a safety screen. It is the most famous demonstration in chemistry." },
    { name: "Cloud in a test tube", kind: "Swapping partners", equation: "AgNO3 + NaCl -> AgCl + NaNO3",
      watch: "An instant white cloud that goes grey in sunlight. This test is how chemists spot salt in water.",
      where: "Testing drinking water, and old black-and-white photographic film." },

    // --- Living things ------------------------------------------------------
    { name: "Photosynthesis", kind: "Living things", equation: "CO2 + H2O -> C6H12O6 + O2",
      watch: "Bubbles of oxygen on a pond weed in sunlight. Plants build sugar out of air and water, using light as the power.",
      where: "Every green leaf. Almost all the oxygen you have ever breathed came from this." },
    { name: "Breathing out", kind: "Living things", equation: "C6H12O6 + O2 -> CO2 + H2O",
      watch: "Nothing to see, but you feel it: this reaction is where all your energy and all your warmth comes from.",
      where: "Inside every cell of your body, right now." },
    { name: "Yeast making bread", kind: "Living things", equation: "C6H12O6 -> C2H5OH + CO2",
      watch: "Dough swelling, and a smell of beer. The gas lifts the loaf; the alcohol bakes away in the oven.",
      where: "Bread dough, beer and wine." },
    { name: "Milk going sour", kind: "Living things", equation: "C6H12O6 -> C3H6O3",
      watch: "Milk thickens and tastes sharp. Bacteria turn its sugar into acid, and the acid makes the milk set.",
      where: "Yoghurt, cheese, and milk left out of the fridge." },

    // --- Making things ------------------------------------------------------
    { name: "Making fertiliser", kind: "Making things", equation: "N2 + H2 -> NH3",
      watch: "Nothing dramatic: just huge pressure and heat. Pulling nitrogen out of the air feeds about half the people alive.",
      where: "Chemical works. It is arguably the most important reaction ever invented." },
    { name: "Smelting iron", kind: "Making things", equation: "Fe2O3 + CO -> Fe + CO2",
      watch: "White-hot liquid iron running out of the bottom of a furnace.",
      where: "A blast furnace. People have done this for three thousand years." },
    { name: "Burning limestone", kind: "Making things", equation: "CaCO3 -> CaO + CO2",
      watch: "The rock does not melt, it crumbles, and gives off its carbon dioxide.",
      where: "Making cement, which is why cement works give off so much carbon dioxide." },
    { name: "Splitting water", kind: "Making things", equation: "H2O -> H2 + O2",
      watch: "Bubbles on both wires, but twice as many on one. That is the formula of water, happening in front of you.",
      where: "A battery and two pencils in salty water, and green hydrogen plants." },
    { name: "Fizzy peroxide", kind: "Making things", equation: "H2O2 -> H2O + O2",
      watch: "White foam on a cut. Your blood carries something that makes this happen thousands of times faster.",
      where: "A first aid kit, and the elephant's toothpaste experiment." },
    { name: "Airbag", kind: "Making things", equation: "NaN3 -> Na + N2",
      watch: "A bag full of nitrogen in about thirty thousandths of a second: faster than you can blink.",
      where: "The steering wheel of almost every car." },
    { name: "Making ozone", kind: "Making things", equation: "O2 -> O3",
      watch: "A sharp smell, like the air after a thunderstorm. That smell is ozone made by the lightning.",
      where: "High in the sky, where sunlight does it, and around old electric motors." }
  ];

  const KINDS = [...new Set(REACTIONS.map((r) => r.kind))];

  function byKind(kind) {
    return REACTIONS.filter((r) => r.kind === kind);
  }

  // Free text search over names, formulas and descriptions.
  function search(text) {
    const q = String(text).trim().toLowerCase();
    if (!q) return REACTIONS.slice();
    return REACTIONS.filter((r) =>
      r.name.toLowerCase().includes(q) || r.kind.toLowerCase().includes(q) ||
      r.equation.toLowerCase().includes(q) || r.watch.toLowerCase().includes(q) ||
      r.where.toLowerCase().includes(q));
  }

  const API = { REACTIONS, KINDS, byKind, search };
  if (typeof module === "object" && module.exports) module.exports = API;
  root.Reactions = API;
})(typeof window === "object" ? window : globalThis);
