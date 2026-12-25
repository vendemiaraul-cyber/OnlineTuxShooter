// Loads the maps: SuperTuxKart tracks and a Freedoom level, both converted to one format (code from Tux Roam).
import * as T from './lib.js';
import { MeshBVH } from './lib.js';
import { unpack, picture } from './models.js';
export const haze = { value: 1 }; // SuperTuxKart stops its fog at a maximum
T.ShaderChunk.fog_pars_fragment = T.ShaderChunk.fog_pars_fragment.replace('uniform vec3 fogColor;', 'uniform vec3 fogColor; uniform float haze;');
T.ShaderChunk.fog_fragment = T.ShaderChunk.fog_fragment.replace('fogFactor );', 'fogFactor * haze );');
export async function loadMap(id, onp) {
  const { H, get } = await unpack(`maps/${id}.bin`, (n, l) => onp && l && onp(Math.min(1, n / l))), g = new T.Group(), trash = [];
  const pics = await Promise.all(H.tex.map((x, i) => picture(get(Uint8Array, x), !H.mats.some(m => m.l && m.l[0] === i), H.doom))); trash.push(...pics);
  const water = [], mats = H.mats.map(m => {
    const o = { map: m.t >= 0 ? pics[m.t] : null, color: m.t >= 0 || H.house ? 0xffffff : /grass/.test(m.n) ? 0x6f9a45 : 0x9a9a92, side: m.d ? T.DoubleSide : T.FrontSide, vertexColors: false };
    const unlit = m.s === 'unlit' || m.s === 'additive', M = unlit ? new T.MeshBasicMaterial(o) : new T.MeshLambertMaterial(o);
    if (m.a) M.alphaTest = .5;
    if (m.s === 'grass' || m.s === 'alphatest') { M.alphaTest = .45; if (M.map) { M.emissive.set(0x4a4a4a); M.emissiveMap = M.map; } }
    if (m.s === 'alphablend' || m.s === 'displace' || m.w) { M.transparent = true; M.depthWrite = false; }
    if (m.w) { M.opacity = .8; if (M.map) { M.map = M.map.clone(); M.map.needsUpdate = true; trash.push(M.map); water.push(M.map); } }
    if (m.s === 'additive') { M.transparent = true; M.depthWrite = false; M.blending = T.AdditiveBlending; M.fog = false; }
    M.onBeforeCompile = sh => { sh.uniforms.haze = haze; };
    if (m.l) { const [s, a, b, c, d] = m.l.map(i => pics[i] || pics[m.t]); M.onBeforeCompile = sh => { Object.assign(sh.uniforms, { haze, tS: { value: s }, tA: { value: a }, tB: { value: b }, tC: { value: c }, tD: { value: d } });
      sh.vertexShader = 'attribute vec2 uvs; varying vec2 vS;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vS = uvs;');
      sh.fragmentShader = 'uniform sampler2D tS,tA,tB,tC,tD; varying vec2 vS;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'vec3 sp = texture2D(tS, vS).rgb; diffuseColor.rgb *= sp.r*texture2D(tA,vMapUv).rgb + sp.g*texture2D(tB,vMapUv).rgb + sp.b*texture2D(tC,vMapUv).rgb + max(0., 1.-sp.r-sp.g-sp.b)*texture2D(tD,vMapUv).rgb;'); }; M.customProgramCacheKey = () => 'splat'; }
    trash.push(M); return M;
  });
  const solid = [], v = new T.Vector3, m4 = new T.Matrix4; let nt = 0;
  for (const q of H.meshes) { if (/^transparence/.test(H.mats[q.m].n)) continue;
    const b = new T.BufferGeometry(), P = get(Float32Array, q.P), I = get(Uint16Array, q.I), X = get(Float32Array, q.T); let mat = mats[q.m];
    b.setAttribute('position', new T.BufferAttribute(P, 3)); b.setIndex(new T.BufferAttribute(I, 1));
    if (q.N) b.setAttribute('normal', new T.BufferAttribute(get(Int8Array, q.N), 4, true)); else b.computeVertexNormals();
    if (q.U) b.setAttribute('uv', new T.BufferAttribute(get(Float32Array, q.U), 2));
    if (q.V) b.setAttribute('uvs', new T.BufferAttribute(get(Float32Array, q.V), 2));
    if (q.C) { b.setAttribute('color', new T.BufferAttribute(get(Uint8Array, q.C), 4, true)); mat = mat.vc || (mat.vc = Object.assign(mat.clone(), { vertexColors: true, onBeforeCompile: mat.onBeforeCompile, customProgramCacheKey: mat.customProgramCacheKey })); trash.push(mat); }
    trash.push(b); let o;
    if (q.k > 1) { o = new T.InstancedMesh(b, mat, q.k); o.instanceMatrix.array.set(X); o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); } else { o = new T.Mesh(b, mat); o.matrix.fromArray(X); }
    o.matrixAutoUpdate = false; if (mat.transparent) o.renderOrder = 2; g.add(o);
    if (H.mats[q.m].n === 'ramp') g.remove(o); // only for walking
    if (q.c && H.mats[q.m].c) { solid.push([P, I, X, q.k]); nt += I.length * q.k; }
  }
  const S = new Float32Array(nt * 3); let w = 0;
  for (const [P, I, X, k] of solid) for (let j = 0; j < k; j++) { m4.fromArray(X, j * 16); for (let i = 0; i < I.length; i++) { v.fromArray(P, I[i] * 3).applyMatrix4(m4); S[w++] = v.x; S[w++] = v.y; S[w++] = v.z; } }
  const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.BufferAttribute(S, 3)); const bvh = new MeshBVH(cg); cg.computeBoundingBox();
  let sky = null;
  if (H.skyimg) { sky = await picture(get(Uint8Array, H.skyimg)); sky.repeat.set(4, 1); trash.push(sky); }
  if (H.sky) { sky = new T.CubeTexture(H.sky.map(i => pics[i].image)); sky.colorSpace = T.SRGBColorSpace; sky.needsUpdate = true; trash.push(sky); } // faces were put in three's order when the map was converted
  return { id, H, g, bvh, sky, water, floor: cg.boundingBox.min.y - 12, start: new T.Vector3(...H.start), dispose() { for (const t of trash) t.dispose && t.dispose(); g.traverse(o => o.isInstancedMesh && o.dispose()); } };
}
