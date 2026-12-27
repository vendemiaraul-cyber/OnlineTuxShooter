// The gopher's bug. Once in a while his model gets one thing very wrong. GPL-3.0-or-later
// Each of these really fails in the browser. The game catches the error, shows the browser's own words, and the gopher is what is left.
const eyes = { left: { position: 0 } }, ears = ['L', 'R'], feet = ['L', 'R'], grow = teeth => grow(teeth + 1) + 1;
export const BREAK = [
  () => eyes.right.position, // there is no right eye
  () => grow(2), // teeth that never stop growing
  () => { feet = ears; }, // feet are constant
  () => 175n / 0n, // his height, divided by nothing
  () => new Array(-1), // a neck of length -1
], OOPS = 7;
export function bugged(P, list, rest, body, TALL) {
  let dirty = false; const near = (x, y, z) => list.reduce((a, m, i) => rest[i].distanceToSquared({ x, y, z }) < rest[a].distanceToSquared({ x, y, z }) ? i : a, 0);
  const N = { body: near(0, .5, -.01), eyeL: near(-.12, .77, -.27), eyeR: near(.12, .77, -.27), pupL: near(-.12, .77, -.35), pupR: near(.12, .77, -.35), earL: near(-.23, .91, -.02), earR: near(.23, .91, -.02), footL: near(-.23, .05, -.05), footR: near(.23, .05, -.05), handL: near(-.31, .44, -.05), handR: near(.31, .44, -.05), snout: near(0, .66, -.34), nose: near(0, .69, -.38), teeth: near(0, .63, -.36), tail: near(0, .16, .33) };
  const at = (n, x, y, z, s = 1, sy = s, sz = s) => { const m = list[N[n]]; m.position.set(x, y, z); m.scale.set(s, sy, sz); };
  const mv = (n, x, y, z, s = 1, sy = s, sz = s) => { const r = rest[N[n]]; at(n, r.x + x, r.y + y, r.z + z, s, sy, sz); };
  const pop = (t, a, b) => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x < 1 ? 1 - Math.cos(x * 9) * Math.exp(-x * 4) : 1; };
  const feet = [N.footL, N.footR], turned = [N.handL, N.handR, N.tail];
  return o => {
    if (dirty) { list.forEach((m, i) => { if (o || !feet.includes(i)) m.position.copy(rest[i]); m.scale.setScalar(1); if (!turned.includes(i)) m.rotation.set(0, 0, 0); }); body.rotation.x = 0; dirty = false; }
    if (!o) return; dirty = true; const t = o.t, u = pop(t, 0, .5) * (1 - Math.min(1, Math.max(0, (t - OOPS + .25) / .25))), S = Math.sin, C = Math.cos;
    if (o.kind === 0) { // one huge eye, one tiny eye, and they look at different planets
      const a = 1 + 1.5 * u, b = 1 - .45 * u, w = t * 3.1; mv('eyeL', -.07 * u, .06 * u, -.05 * u, a); mv('eyeR', .04 * u, -.03 * u, -.03 * u, b);
      mv('pupL', (-.07 + S(w) * .13) * u, (.06 + C(w) * .13) * u, -.16 * u, 1 + .1 * u); mv('pupR', (.04 + S(-w * 1.7) * .025) * u, (-.03 + C(w * 1.7) * .025) * u, .012 * u, b);
      mv('teeth', .02 * u, -.02 * u, 0, 1 + .5 * u); body.rotation.z += S(t * 2) * .16 * u;
    } else if (o.kind === 1) { // teeth down to the floor, clattering
      const k = 1 + 6.4 * u, c = Math.abs(S(t * 16)) * .03 * u; mv('teeth', 0, -.27 * u + c, -.06 * u, 1 + 2.4 * u, k, 1 + .8 * u); mv('snout', 0, .03 * u, 0, 1 + .5 * u); mv('nose', 0, .05 * u, -.03 * u, 1 + .4 * u);
      for (const [e, s] of [['L', -1], ['R', 1]]) { mv('pup' + e, -s * .055 * u, -.05 * u, .004 * u); } body.rotation.x = -.1 * u + c * 2;
    } else if (o.kind === 2) { // feet where the ears go, ears where the feet go, hands on the face
      const f = S(t * 13) * .5 * u; at('footL', -.25 * u - .23 * (1 - u), .05 + .92 * u, -.05, 1 + .5 * u); at('footR', .25 * u + .23 * (1 - u), .05 + .92 * u, -.05, 1 + .5 * u); list[N.footL].rotation.x = f; list[N.footR].rotation.x = -f;
      at('earL', -.23, .91 - .88 * u, -.02 - .1 * u); at('earR', .23, .91 - .88 * u, -.02 - .1 * u);
      mv('handL', .17 * u, .12 * u, -.27 * u, 1 + .3 * u); mv('handR', -.17 * u, .12 * u, -.27 * u, 1 + .3 * u); mv('tail', 0, .9 * u, -.3 * u, 1 + .8 * u);
      mv('pupL', 0, .05 * u, .01 * u); mv('pupR', 0, -.05 * u, .01 * u);
    } else if (o.kind === 3) { // a pancake with eyes
      const q = 1 - .7 * u, w = 1 + .95 * u; mv('body', 0, -.35 * u, 0, w, q, w); const y = -.35 * u + S(t * 9) * .02 * u;
      for (const [e, s] of [['L', -1], ['R', 1]]) { mv('eye' + e, s * .02 * u, y, .0, 1 + .5 * u); mv('pup' + e, s * .07 * u, y + .03 * u, -.045 * u, 1); mv('ear' + e, s * .3 * u, -.62 * u, 0, 1 + .3 * u); mv('hand' + e, s * .3 * u, -.29 * u, 0); mv('foot' + e, s * .1 * u, -.03 * u, -.45 * u); }
      for (const n of ['snout', 'nose', 'teeth']) mv(n, 0, -.47 * u, -.33 * u, 1 + .4 * u); mv('tail', 0, 0, .3 * u);
    } else { // a noodle: far too long, and it wobbles
      const k = 1 + 1.25 * u, up = .62 * u, w = 1 - .22 * u, z = .06 * u, b = S(t * 6) * .05 * u; mv('body', 0, up, 0, w, k, w); const h = 1.0 * u;
      for (const [e, s] of [['L', -1], ['R', 1]]) { mv('eye' + e, 0, h, z, 1 + .25 * u); mv('pup' + e, -s * .05 * u, h + .02 * u, z - .025 * u); mv('ear' + e, -s * .05 * u, h + .13 * u, 0); mv('hand' + e, -s * .06 * u, .1 * u, 0, 1, 1 + 2.2 * u, 1); }
      for (const n of ['snout', 'nose', 'teeth']) mv(n, 0, h, z, 1 + .2 * u); body.rotation.z += b * 2.4; body.rotation.x = C(t * 5) * .08 * u;
    }
  };
}
