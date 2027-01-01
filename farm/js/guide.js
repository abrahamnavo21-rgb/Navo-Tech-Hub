/* ==================================================================
   THE FARM GUIDE  —  all the advice farmers read. Edit the words here.
   ------------------------------------------------------------------
   Rules we keep:
   - Short sentences. Simple English. One action per line.
   - Never name a spray, a dose or a mixing rate. A wrong dose can
     poison people. Send the farmer to an extension officer instead.
   - "checks" are questions the farmer answers after a photo. The
     normal answer for this problem is YES. A NO makes the app unsure.
   - REVIEW below stays empty until an agronomist has checked the words.
   ================================================================== */
(function () {
  const SRC = {
    cmd: ["Plantwise and Pacific Pests: cassava mosaic disease", "https://apps.lucidcentral.org/pppw_v11/text/web_full/entities/cassava_mosaic_diseases_520.htm"],
    cbb: ["Pacific Pests: cassava bacterial blight", "https://apps.lucidcentral.org/pppw_v10/pdf/web_full/cassava_bacterial_blight_173.pdf"],
    iita: ["IITA field guide: cassava diseases", "https://biblio.iita.org:443/documents/U00ManMsikitaDiseaseNothomDev.pdf-076369f4489dbe608835d4e6f819e693.pdf"],
    faw: ["FAO: fall armyworm guidance for smallholders", "https://www.fao.org/3/cb3890en/cb3890en.pdf"],
    msv: ["Maize streak virus review", "https://pmc.ncbi.nlm.nih.gov/articles/PMC6640477"],
    tom: ["Clemson Extension: tomato diseases", "https://hgic.clemson.edu/factsheet/tomato-diseases-disorders/"],
    rymv: ["Rice yellow mottle virus review", "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11598978/"],
    general: ["General good farming practice. No single source", ""],
  };

  window.FARM_GUIDE = {
    // When an agronomist has checked this guide, write who and when, for example:
    // { by: "Name, CARI", on: "2027-03-01" }. Until then the app says it is unchecked.
    REVIEW: null,

    // "photo: true" = the model was taught this crop. The app still turns the photo check off
    // when the crop did badly in the last test ("off" in model/model.json).
    crops: {
      cassava: { name: "Cassava", photo: true },
      maize: { name: "Corn (maize)", photo: true },
      tomato: { name: "Tomato", photo: true },
      rice: { name: "Rice", photo: false },
      any: { name: "Every farm", photo: false },
    },

    topics: [
      // ---------------- CASSAVA ----------------
      {
        id: "cassava.mosaic", crop: "cassava", name: "Cassava mosaic disease", words: "virus yellow twisted leaf small curl whitefly cuttings sticks",
        look: ["Light green or yellow patches mixed with dark green on the leaf.", "Leaves are twisted or smaller than normal.", "The plant may stay short."],
        mistaken: "Green mites also make pale marks, but those are tiny dots and the leaf is not badly twisted.",
        act: ["If the plant is young (under 3 months), pull it out and take it off the farm.", "If the plant is older, leave it to grow, but mark it with a stick or cloth.", "Look at the plants around it. Count how many are sick."],
        never: ["Never cut planting sticks from a marked plant. This is the main way the sickness spreads.", "Do not buy spray for it. No spray cures this sickness."],
        prevent: ["Take planting sticks only from plants that stayed clean all season.", "Ask your extension officer about varieties that resist mosaic.", "Check young cassava every week for the first 3 months."],
        checks: ["Do the leaves have yellow or pale patches mixed with green?", "Are some leaves twisted, or smaller than normal?"],
        urgent: true, src: ["cmd"],
      },
      {
        id: "cassava.bacterial_blight", crop: "cassava", name: "Cassava bacterial blight", words: "wet spots wilt gum dying tips brown rot",
        look: ["Brown spots with straight edges that look wet, best seen under the leaf.", "Spots join together and the leaf wilts and hangs.", "Sticky gum may come from the stem. The tip of the plant may die."],
        mistaken: "Brown leaf spot is round and dry, and the plant does not wilt.",
        act: ["Cut off the sick parts when the plants are dry, not after rain.", "Burn or bury what you cut.", "Clean your cutlass before you touch a healthy plant."],
        never: ["Never take planting sticks from this plant.", "Do not work in the field when leaves are wet. Water carries the sickness."],
        prevent: ["Plant clean sticks from a healthy farm.", "After harvest, clear and burn the old cassava stems and leaves.", "Ask about varieties that resist blight."],
        checks: ["Are some leaves wilting, or hanging down?", "Do the spots look wet, or have straight edges, when you look under the leaf?"],
        urgent: true, src: ["cbb", "iita"],
      },
      {
        id: "cassava.brown_spot", crop: "cassava", name: "Cassava brown leaf spot", words: "round spots old leaves fungus dry",
        look: ["Round brown spots with a dark edge.", "Mostly on the older, lower leaves.", "Old leaves turn yellow and fall."],
        mistaken: "Blight spots look wet and the plant wilts.",
        act: ["Most times you can leave it. It usually does little harm to the roots.", "Clear weeds so air can pass between the plants."],
        never: ["Do not spend money on spray for this without asking an officer."],
        prevent: ["Do not plant too close.", "Plant clean sticks.", "Clear fallen leaves after harvest."],
        checks: ["Are the spots mostly on the old, lower leaves?", "Is the rest of the plant standing strong, not wilting?"],
        src: ["iita"],
      },
      {
        id: "cassava.green_mite", crop: "cassava", name: "Cassava green mite", words: "tiny dots pale insects dry season small",
        look: ["Many tiny pale dots on the young leaves.", "Young leaves are small and the top of the plant looks thin.", "It gets worse in the dry time."],
        mistaken: "Mosaic makes big yellow patches and twists the leaf.",
        act: ["Look under the young leaves for very small green moving dots.", "Wait for the rain if it is near. Heavy rain washes many mites off."],
        never: ["Do not spray. Spray also kills the small creatures that eat the mites."],
        prevent: ["Plant early in the rains so plants are strong before the dry time.", "Use clean planting sticks."],
        checks: ["Do you see many tiny pale dots, like pin pricks?", "Is it mostly on the young leaves at the top?"],
        src: ["iita", "general"],
      },

      // ---------------- MAIZE ----------------
      {
        id: "maize.fall_armyworm", crop: "maize", name: "Fall armyworm", words: "worm caterpillar holes eating corn sawdust",
        look: ["Ragged holes in the young leaves.", "Wet droppings like sawdust in the heart of the plant.", "A caterpillar with a light upside-down Y on its head."],
        mistaken: "Grasshoppers eat from the edge of the leaf and leave no sawdust in the heart.",
        act: ["Walk the farm today. Look into the heart of 10 plants in 5 places.", "Crush the egg groups and the worms by hand. Do it twice a week.", "Many farmers put a little dry soil, sand or ash in the heart of the plant. It helps in some tests, not in all."],
        never: ["Do not mix your own spray. If many plants have worms, call the officer first."],
        prevent: ["Plant at the same time as your neighbors, early in the rains.", "Plant corn with cassava or beans.", "Leave ants, wasps and birds alone. They eat the worms."],
        checks: ["Are there fresh ragged holes in the young leaves?", "Do you see droppings like wet sawdust, or a worm?"],
        urgent: true, src: ["faw"],
      },
      {
        id: "maize.streak_virus", crop: "maize", name: "Maize streak virus", words: "lines yellow stripes short corn leafhopper",
        look: ["Thin broken yellow or white lines that run along the leaf.", "Young leaves are worst.", "Plants that got sick early stay short."],
        mistaken: "Hungry corn (no fertilizer) turns evenly yellow, without broken lines.",
        act: ["Pull out sick young plants early. You can feed them to animals.", "Clear grass around the farm. The insect that carries the virus lives there."],
        never: ["Do not buy medicine for the plant. Nothing cures a sick plant."],
        prevent: ["Plant early, when the rains start.", "Ask for streak-resistant seed. This works best.", "Do not plant new corn beside old sick corn."],
        checks: ["Do you see thin broken lines along the leaf?", "Are the lines on the young leaves too?"],
        urgent: true, src: ["msv"],
      },
      {
        id: "maize.leaf_blight", crop: "maize", name: "Maize leaf blight", words: "long grey brown dead patches corn fungus",
        look: ["Long grey or brown dead patches on the leaf.", "Starts on the lower leaves and climbs."],
        mistaken: "Leaf spot has many small spots, not long patches.",
        act: ["Check if the patches are reaching the leaves near the cob. If yes, tell the officer.", "Take off badly dead lower leaves if you have few plants."],
        never: ["Do not leave sick stalks lying in the field after harvest."],
        prevent: ["Next season, plant another crop there, such as beans or cassava.", "Bury or clear old corn stalks.", "Ask for resistant seed."],
        checks: ["Are the dead patches long, along the leaf?", "Did it start on the lower leaves?"],
        src: ["general"],
      },
      {
        id: "maize.leaf_spot", crop: "maize", name: "Maize leaf spot", words: "small spots corn fungus dots",
        look: ["Many small pale or brown spots on the leaf.", "Spots may join and the leaf dries."],
        mistaken: "Blight has long patches. Streak has thin lines.",
        act: ["Watch it for one week. Mark a plant and see if the spots climb.", "Clear weeds so leaves dry fast after rain."],
        never: ["Do not use seed or stalks from badly spotted plants."],
        prevent: ["Change the crop on that land next season.", "Bury or clear old corn stalks.", "Give plants enough space."],
        checks: ["Do you see many small separate spots?"],
        src: ["general"],
      },
      {
        id: "maize.grasshopper", crop: "maize", name: "Grasshoppers", words: "insect jumping eating leaf edge locust",
        look: ["Leaves eaten from the edge.", "Grasshoppers on the plants, mostly in the morning."],
        mistaken: "Armyworm leaves wet sawdust in the heart of the plant.",
        act: ["Pick them by hand early in the morning, when they are cold and slow.", "Clear tall grass beside the farm."],
        never: ["Do not spray for a few grasshoppers. Corn can grow back from light damage."],
        prevent: ["Keep the farm edge clean.", "Let chickens feed at the farm edge before planting."],
        checks: ["Do you see grasshoppers, or leaves eaten from the edge?"],
        src: ["general"],
      },
      {
        id: "maize.beetle", crop: "maize", name: "A beetle on the leaf", words: "ladybird ladybug insect good red black",
        look: ["A small beetle sits on the leaf."],
        mistaken: "Round red or orange beetles with black marks are often ladybirds. Ladybirds are GOOD. They eat the insects that harm your corn.",
        act: ["Look at the leaf near the beetle. If the leaf is not eaten, leave the beetle alone.", "If many leaves are eaten, catch one beetle in a bottle and show the officer."],
        never: ["Do not kill it or spray it before you know which beetle it is. This app cannot tell good beetles from bad ones."],
        prevent: ["Keep the farm clean of tall weeds."],
        checks: ["Is the leaf near the beetle eaten or scraped?"],
        src: ["general"],
      },

      // ---------------- TOMATO ----------------
      {
        id: "tomato.leaf_blight", crop: "tomato", name: "Tomato leaf blight", words: "brown patches dead leaves rings fruit rot",
        look: ["Brown dead patches, sometimes with rings like a target.", "Starts on the old leaves near the ground.", "Fruit or stem may also get dark patches."],
        mistaken: "Septoria has many small spots with pale centers.",
        act: ["Take off the sick lower leaves when plants are dry. Burn or bury them.", "Water the soil, not the leaves.", "If it spreads fast in a few days, call the officer the same day."],
        never: ["Do not touch healthy plants after sick ones without washing your hands."],
        prevent: ["Tie plants to sticks so leaves stay off the ground.", "Cover the soil with dry grass.", "Do not plant tomato, pepper or eggplant on the same land next season."],
        checks: ["Are there large brown dead patches on the leaves?", "Did it start on the lower leaves?"],
        urgent: true, src: ["tom"],
      },
      {
        id: "tomato.septoria", crop: "tomato", name: "Septoria leaf spot", words: "small spots grey center tomato lower leaves",
        look: ["Many small round spots with a dark edge and a pale center.", "Starts on the lower leaves. Fruit is not harmed."],
        mistaken: "Leaf blight has fewer, larger patches, sometimes with rings.",
        act: ["Take off spotted lower leaves when plants are dry. Burn or bury them.", "Water the soil, not the leaves."],
        never: ["Do not leave old tomato plants in the garden after harvest."],
        prevent: ["Tie plants to sticks and give them space.", "Cover the soil with dry grass.", "Move tomatoes to other land next season."],
        checks: ["Are there many small spots with pale centers?", "Did it start on the lower leaves?"],
        src: ["tom"],
      },
      {
        id: "tomato.leaf_curl", crop: "tomato", name: "Tomato leaf curl", words: "virus curling yellow whitefly small",
        look: ["Leaves roll up, and are small and yellow at the edge.", "The plant stays short and drops its flowers."],
        mistaken: "Thirsty plants also roll their leaves, but they open again after water.",
        act: ["Pull out sick plants early and bury them.", "Look under the leaves for tiny white flies."],
        never: ["Do not take seedlings from a nursery that has curled plants."],
        prevent: ["Cover seedlings with fine net.", "Keep new tomatoes far from old ones.", "Ask for varieties that resist leaf curl."],
        checks: ["Are the leaves still curled in the early morning, or after water?", "Is the plant short, or are the young leaves small?"],
        urgent: true, src: ["general"],
      },
      {
        id: "tomato.wilt", crop: "tomato", name: "Tomato wilt", words: "wilting dying yellow one side root stem",
        look: ["Lower leaves turn yellow, often on one side.", "The plant wilts in the hot day, then does not recover."],
        mistaken: "A thirsty plant stands up again after water. Several different wilts look the same. A leaf photo cannot tell them apart.",
        act: ["Water one plant well. Look again in the morning.", "If it is still wilting, pull it out with the roots and burn it.", "Show an officer a cut stem. The inside may be brown."],
        never: ["Do not move soil or water from the sick spot to other beds."],
        prevent: ["Do not plant tomato, pepper or eggplant there for some seasons. Plant corn or rice.", "Ask for varieties that resist wilt."],
        checks: ["Is the plant still wilting in the early morning?", "Are the lower leaves yellow?"],
        urgent: true, src: ["general"],
      },

      // ---------------- RICE (no photo check) ----------------
      {
        id: "rice.blast", crop: "rice", name: "Rice blast", words: "spots diamond neck white head grey fungus",
        look: ["Spots shaped like a diamond, grey in the middle and brown at the edge.", "The neck under the rice head turns black and the head is empty."],
        mistaken: "Brown spot has small round spots, often on hungry soil.",
        act: ["Stop adding urea for now. Too much makes blast worse.", "In swamp rice, keep water in the field.", "Show the officer a sick plant."],
        never: ["Do not keep seed from a sick field."],
        prevent: ["Plant clean seed of a resistant variety.", "Split your fertilizer into small amounts.", "Do not plant too close."],
        urgent: true, src: ["general"],
      },
      {
        id: "rice.yellow_mottle", crop: "rice", name: "Rice yellow mottle virus", words: "yellow streak short beetle swamp",
        look: ["Leaves turn yellow or orange with small streaks.", "Plants are short and make few heads.", "Found mostly in swamp rice."],
        mistaken: "Hungry rice also turns yellow, but gets green again after fertilizer.",
        act: ["Pull out and bury sick plants when you first see them.", "Clear grass and wild rice around the field."],
        never: ["Do not transplant seedlings from a sick nursery.", "Do not buy spray for it. Spray does not cure the virus."],
        prevent: ["Use resistant varieties. This works best.", "Put the nursery on clean land and move it each season.", "Keep cows and rats out of the field."],
        urgent: true, src: ["rymv"],
      },

      // ---------------- EVERY FARM ----------------
      {
        id: "any.cuttings", crop: "any", name: "How to choose clean cassava sticks", words: "planting material stem cutting seed cassava mosaic",
        look: ["A good stick comes from a strong plant, 8 to 12 months old.", "The plant had no yellow patches and no twisted leaves all season."],
        act: ["Walk the farm BEFORE harvest, while leaves are still on. Tie a cloth on the best clean plants.", "At harvest, cut sticks only from the plants with cloth.", "Use the middle part of the stem. Throw away the soft top.", "Keep sticks in shade and plant them soon."],
        never: ["Never take sticks from a pile if you did not see the plants."],
        prevent: ["Do this every season. It is free and it is the best way to stop mosaic."],
        src: ["cmd"],
      },
      {
        id: "any.spray", crop: "any", name: "Before you buy any spray", words: "chemical pesticide poison safe medicine insecticide",
        look: ["Most problems in this app do not need spray. Viruses can never be cured by spray."],
        act: ["Ask an extension officer which spray, how much, and how many days before harvest.", "Buy only a closed bottle with a label you can read.", "Cover your skin, nose and mouth. Stay out of the wind. Wash after.", "If someone feels sick after spraying, take them and the bottle to a clinic now."],
        never: ["Never put spray in a drink bottle.", "Never let children or pregnant women spray.", "Never use an empty spray bottle for water or food."],
        prevent: ["Look at your farm every week. Small problems can be picked off by hand."],
        urgent: true, src: ["general"],
      },
      {
        id: "any.storage", crop: "any", name: "Keep corn and rice dry after harvest", words: "storage mold weevil dry drying aflatoxin store",
        look: ["Wet grain grows mold. Some mold is poison and you cannot always see it."],
        act: ["Dry grain on a clean mat or canvas, not on bare ground.", "Bite a grain. It should crack, not bend.", "Throw away grain with mold.", "Store it in a clean closed container, off the floor."],
        never: ["Never eat moldy grain or give it to animals or children."],
        prevent: ["Harvest on a dry day.", "Keep new grain away from old grain with insects."],
        src: ["general"],
      },
    ],

    // What the app says when the model sees no problem. These are not diseases.
    healthy: {
      act: ["Look under the leaves and at the stem. The photo cannot show everything.", "Check 10 more plants in different parts of the farm.", "Look again in 7 days."],
    },
    SRC,
  };
})();
