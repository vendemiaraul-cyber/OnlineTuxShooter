import * as T from './lib.js';
import { unpack, picture } from './models.js';
export async function loadTux() { // SuperTuxKart's Tux without his kart (code from Tux Roam)
  const { H, get } = await unpack('tux.bin'), b = new T.BufferGeometry(); for (const [n, k, s, C] of [['position', 'P', 3, Float32Array], ['normal', 'N', 3, Float32Array], ['uv', 'U', 2, Float32Array], ['skinIndex', 'J', 4, Uint16Array], ['skinWeight', 'W', 4, Float32Array]]) b.setAttribute(n, new T.BufferAttribute(get(C, H[k]), s)); b.setIndex(new T.BufferAttribute(get(Uint16Array, H.I), 1));
  const m = new T.MeshLambertMaterial({ map: await picture(get(Uint8Array, H.T)) }), hide = { value: new T.Vector2 }, part = get(Uint16Array, H.J), wt = get(Float32Array, H.W), pt = new Float32Array(part.length / 2);
  for (let i = 0; i < pt.length; i += 2) for (let j = 0; j < 4; j++) { const n = H.bones[part[i * 2 + j]][0], w = wt[i * 2 + j]; if (n === 'Head') pt[i] += w; else if (/^(Arm|Hand)/.test(n)) pt[i + 1] += w; } b.setAttribute('part', new T.BufferAttribute(pt, 2)); // which bits are head and which are arms
  m.onBeforeCompile = sh => { sh.uniforms.hide = hide; sh.vertexShader = 'attribute vec2 part; varying vec2 vPt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPt = part;'); sh.fragmentShader = 'varying vec2 vPt; uniform vec2 hide;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'if (vPt.x * hide.x > .3 || vPt.y * hide.y > .02) discard;\n#include <map_fragment>'); };
  const mesh = new T.SkinnedMesh(b, m), B = {}, list = H.bones.map(([n, p, x, y, z, qx, qy, qz, qw, a, c, d]) => { const o = new T.Bone; o.name = n; o.position.set(x, y, z); o.quaternion.set(qx, qy, qz, qw); o.scale.set(a, c, d); return B[n.replace('.', '')] = o; });
  const body = new T.Group, root = new T.Group; H.bones.forEach(([, p], i) => (p < 0 ? body : list[p]).add(list[i])); body.add(mesh); root.add(body); mesh.frustumCulled = false; root.updateMatrixWorld(true); mesh.bind(new T.Skeleton(list)); B.Arm3R.attach(B.HandR); B.Arm3L.attach(B.HandL); // his hands were on the steering wheel
  const wq = (o, q = new T.Quaternion) => { q.copy(o.quaternion); for (let p = o.parent; p && p !== body; p = p.parent) q.premultiply(p.quaternion); return q; };
  const turn = (o, R) => { const p = o.parent === body ? new T.Quaternion : wq(o.parent), i = p.clone().invert(); o.quaternion.premultiply(p).premultiply(R).premultiply(i); };
  const aim = (o, x, y, z) => turn(o, new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, -1).applyQuaternion(wq(o)), new T.Vector3(x, y, z).normalize()));
  aim(B.Body, 0, 1, .02); for (const [s, k] of [['R', 1], ['L', -1]]) { aim(B['Leg' + s], .12 * k, -1, -.05); aim(B['Feet' + s], .25 * k, -.12, -1); aim(B['Arm1' + s], .62 * k, -.8, 0); aim(B['Arm2' + s], .5 * k, -.9, -.05); aim(B['Arm3' + s], .4 * k, -.95, -.1); }
  const rest = new Map(list.map(o => [o, o.quaternion.clone()])), ax = { x: new T.Vector3(1, 0, 0), y: new T.Vector3(0, 1, 0), z: new T.Vector3(0, 0, 1) }, q = new T.Quaternion, rot = (o, a, r) => turn(o, q.setFromAxisAngle(ax[a], r));
  root.updateMatrixWorld(true); mesh.computeBoundingBox(); const lift = -mesh.boundingBox.min.y; // stand on the ground
  return { root, B, mesh, height: mesh.boundingBox.max.y + lift, pose(s, dt) { // s: phase, speed 0..1, air, slide, time, first
    for (const [o, r] of rest) o.quaternion.copy(r); const a = Math.sin(s.phase), w = s.speed, k = s.slide;
    body.position.set(0, lift * (1 - k) + .15 * k + Math.abs(Math.cos(s.phase)) * .02 * w * (1 - k), 0); body.rotation.set(-Math.PI / 2 * .94 * k - .06 * w * (1 - k), 0, a * .13 * w * (1 - k)); body.position.z = .25 * k;
    rot(B.LegR, 'x', a * .75 * w * (1 - k)); rot(B.LegL, 'x', -a * .75 * w * (1 - k)); if (s.air) { rot(B.LegR, 'x', .5); rot(B.LegL, 'x', -.35); }
    if (k > .1) for (const l of ['LegR', 'LegL']) rot(B[l], 'x', -.35 * k), rot(B['Feet' + l[3]], 'x', -1.1 * k);
    const f = s.air ? Math.sin(s.time * 26) * .5 + 1 : .08 + .2 * w + Math.sin(s.time * 1.8) * .04 + k * .9; rot(B.Arm1R, 'z', f); rot(B.Arm1L, 'z', -f); rot(B.Arm1R, 'x', -a * .3 * w); rot(B.Arm1L, 'x', a * .3 * w);
    rot(B.Head, 'x', k * 1.15 + Math.sin(s.time * 1.3) * .02 + (s.pitch || 0) * .5 * (1 - k)); rot(B.Head, 'y', Math.sin(s.time * .7) * .12 * (1 - w));
    if (s.gun) for (const [d, k] of [['R', 1], ['L', -1]]) { const g = k > 0; aim(B['Arm1' + d], .6 * k, -.5, g ? -.5 : -.2); aim(B['Arm2' + d], g ? .12 : -.35, g ? .1 : -.7, g ? -1 : -.2); aim(B['Arm3' + d], g ? .05 : -.3, g ? .1 : -.9, g ? -1 : -.1); }
    hide.value.set(s.first ? 1 : 0, s.vr ? 1 : 0);
  } };
}
