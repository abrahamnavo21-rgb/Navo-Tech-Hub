/* Writes mansion/model/executive-mansion.glb from mansion/js/model.js.
 * Run after changing the model:  node tools/export-mansion.js */
const fs = require('fs');
const path = require('path');
const THREE = require('../engine/vendor/three.min.js');
const { buildMansion } = require('../mansion/js/model.js');

const { group } = buildMansion(THREE);
const chunks = [], json = {
  asset: { version: '2.0', generator: 'navo-tech-hub' }, scene: 0, scenes: [{ nodes: [0] }],
  nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
};
let bytes = 0;
const matIds = new Map(), meshIds = new Map();

function store(array, target, accessor) {
  const buf = Buffer.from(array.buffer, array.byteOffset, array.byteLength);
  json.bufferViews.push({ buffer: 0, byteOffset: bytes, byteLength: buf.length, target });
  chunks.push(buf);
  bytes += buf.length;
  return json.accessors.push({ bufferView: json.bufferViews.length - 1, ...accessor }) - 1;
}

function material(m) {
  if (!matIds.has(m)) {
    matIds.set(m, json.materials.push({ name: m.name, pbrMetallicRoughness: {
      baseColorFactor: [m.color.r, m.color.g, m.color.b, 1], roughnessFactor: m.roughness, metallicFactor: m.metalness } }) - 1);
  }
  return matIds.get(m);
}

// Shares repeated corners, and shares whole meshes such as the screen panel.
function mesh(o) {
  const key = o.geometry.uuid + o.material.uuid;
  if (!meshIds.has(key)) {
    const p = o.geometry.attributes.position.array, n = o.geometry.attributes.normal.array;
    const seen = new Map(), pos = [], nor = [], idx = [];
    for (let i = 0; i < p.length; i += 3) {
      const c = [p[i], p[i + 1], p[i + 2], n[i], n[i + 1], n[i + 2]], k = c.map((v) => Math.round(v * 1e4)).join();
      if (!seen.has(k)) { seen.set(k, pos.length / 3); pos.push(...c.slice(0, 3)); nor.push(...c.slice(3)); }
      idx.push(seen.get(k));
    }
    const P = new Float32Array(pos), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    P.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
    const count = P.length / 3;
    meshIds.set(key, json.meshes.push({ name: o.name, primitives: [{
      attributes: {
        POSITION: store(P, 34962, { componentType: 5126, count, type: 'VEC3', min, max }),
        NORMAL: store(new Float32Array(nor), 34962, { componentType: 5126, count, type: 'VEC3' }),
      },
      indices: store(new Uint32Array(idx), 34963, { componentType: 5125, count: idx.length, type: 'SCALAR' }),
      material: material(o.material),
    }] }) - 1);
  }
  return meshIds.get(key);
}

(function node(o) {
  const out = { name: o.name }, id = json.nodes.push(out) - 1;
  if (o.position.lengthSq()) out.translation = o.position.toArray();
  if (Math.abs(o.quaternion.w) !== 1) out.rotation = o.quaternion.toArray();
  if (o.isMesh) out.mesh = mesh(o);
  if (o.children.length) out.children = o.children.map(node);
  return id;
})(group);

json.buffers.push({ byteLength: bytes });
let text = Buffer.from(JSON.stringify(json));
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
const head = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
const top = Buffer.alloc(12);
top.writeUInt32LE(0x46546c67, 0); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + text.length + bytes, 8);
const file = path.join(__dirname, '../mansion/model/executive-mansion.glb');
fs.writeFileSync(file, Buffer.concat([top, head(text.length, 0x4e4f534a), text, head(bytes, 0x004e4942), ...chunks]));
console.log(`${file}: ${(fs.statSync(file).size / 1e6).toFixed(1)} MB, ${json.nodes.length} nodes, ${json.meshes.length} meshes`);
