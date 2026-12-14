// Narration script: one chapter per body system.
// `text` is what appears in the subtitles; `say` (optional) is what the voice reads.
export const CHAPTERS = [
  {
    id: 'intro', num: '', title: 'Inside the Human Body', color: '#5fd3ff',
    text: 'Inside the human body. A 3D journey through every system that keeps you alive. Your body is built from trillions of cells, organized into tissues, organs, and eleven major systems. And at the top of it all sits one remarkable organ: the brain.',
    lead: 3.2,
  },
  {
    id: 'nervous', num: '01', title: 'Nervous System', color: '#ffd166',
    text: "The nervous system. The brain is the body's command center. The cerebrum handles thinking, memory, and movement. The cerebellum keeps you balanced, and the brain stem controls breathing and heartbeat automatically. Signals race down the spinal cord and through billions of nerves, at up to 120 meters per second, so the body can sense its world and respond.",
  },
  {
    id: 'skeletal', num: '02', title: 'Skeletal System', color: '#f1e6c8',
    text: "The skeletal system. 206 bones form the body's frame. The skull protects the brain, the rib cage guards the heart and lungs, and the spine holds you upright. Inside the bones, marrow makes new blood cells, and the bones store calcium that the body needs.",
  },
  {
    id: 'muscular', num: '03', title: 'Muscular System', color: '#ff6b5e',
    text: 'The muscular system. More than 600 muscles pull on the bones to create every movement. When the brain sends a signal, muscle fibers contract and relax in pairs, like the biceps and triceps. The heart is a muscle too, and smooth muscle moves food through the gut.',
  },
  {
    id: 'circulatory', num: '04', title: 'Circulatory System', color: '#ff4d5e',
    text: 'The circulatory system. The heart beats about 100,000 times a day. Arteries, shown in red, carry oxygen-rich blood out to every cell. Veins, shown in blue, bring it back to the heart. Altogether, nearly 100,000 kilometers of blood vessels deliver oxygen and nutrients, and carry waste away.',
  },
  {
    id: 'respiratory', num: '05', title: 'Respiratory System', color: '#7fd8ff',
    text: 'The respiratory system. With each breath, air flows down the trachea and into the two lungs. The diaphragm contracts to pull the air in. Inside, millions of tiny air sacs called alveoli pass oxygen into the blood, and release carbon dioxide, which you breathe out.',
  },
  {
    id: 'digestive', num: '06', title: 'Digestive System', color: '#ffad6b',
    text: 'The digestive system. Food travels down the esophagus to the stomach, where acid and enzymes break it down. The small intestine absorbs nutrients into the blood. The liver makes bile and filters toxins, and the large intestine absorbs water before waste leaves the body.',
  },
  {
    id: 'urinary', num: '07', title: 'Urinary System', color: '#ffe27a',
    text: 'The urinary system. Two bean-shaped kidneys filter about 180 liters of blood every day. They remove waste and extra water as urine, which flows down the ureters to the bladder. The kidneys also balance salts and help control blood pressure.',
  },
  {
    id: 'endocrine', num: '08', title: 'Endocrine System', color: '#ffc94a',
    text: "The endocrine system. Glands release hormones, chemical messengers carried in the blood. The pituitary gland, under the brain's control, releases growth hormone, which helps the body grow and develop. The thyroid sets your metabolism, the adrenal glands trigger the fight or flight response, and the pancreas controls blood sugar.",
  },
  {
    id: 'immune', num: '09', title: 'Immune & Lymphatic Systems', color: '#4ee08f',
    text: 'The immune and lymphatic systems. White blood cells patrol the body, hunting for germs. Lymph nodes act as filters that trap invaders, while the spleen and thymus store and train immune cells. Together, they defend you against infection every single day.',
  },
  {
    id: 'skin', num: '10', title: 'Integumentary System (Skin)', color: '#f4b993',
    text: "The integumentary system. Skin is the body's largest organ. Its outer layer, the epidermis, forms a waterproof barrier. The dermis below holds nerves, sweat glands, and hair roots, and the fat layer beneath keeps you warm. Skin also senses touch and helps control body temperature.",
  },
  {
    id: 'reproductive', num: '11', title: 'Reproductive System', color: '#d98bff',
    text: 'The reproductive system. The ovaries in females and the testes in males produce reproductive cells, and hormones such as estrogen and testosterone. During puberty, these hormones drive the changes that help the body grow and mature into adulthood.',
  },
  {
    id: 'outro', num: '', title: 'One Body, Working as One', color: '#5fd3ff',
    text: 'One body, working as one. Every system depends on the others, and the brain coordinates them all, sensing, deciding, and responding every second of your life. Take care of your body, and it will take care of you.',
    tail: 4.5,
  },
];

export const spoken = (t) => t.replace(/3D/g, 'three D').replace(/&/g, 'and');
