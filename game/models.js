// Loads the converted models. Animated ones (LibreQuake, Konqi) store whole poses; Ferris, the Gopher and Kiki are sets of solid parts.
import * as T from './lib.js';
export async function unpack(url, onp) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status);
  const len = +r.headers.get('content-length') || 0; let buf;
  if (r.body && onp) {
    const rd = r.body.getReader(), parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onp(n, len); }
    const u = new Uint8Array(n); let o = 0; for (const p of parts) { u.set(p, o); o += p.length; } buf = u.buffer;
  } else buf = await r.arrayBuffer();
  const h = new DataView(buf).getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, h))), base = 8 + h;
  return { H, get: (C, [o, l]) => new C(buf, base + o, l / C.BYTES_PER_ELEMENT) };
}
export async function picture(u8, srgb = true, px = false) {
  const img = new Image(), url = URL.createObjectURL(new Blob([u8], { type: 'image/webp' })); img.src = url; await img.decode(); URL.revokeObjectURL(url);
  const t = new T.Texture(img); t.flipY = false; if (srgb) t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; if (px) t.magFilter = T.NearestFilter; t.needsUpdate = true; return t;
}
export async function loadModels(url, onp) {
  const { H, get } = await unpack(url, onp), M = {};
  for (const name in H) { const h = H[name];
    if (h.k === 'anim') { const m = M[name] = { n: h.n, lo: h.lo, sc: h.sc, P: get(Uint16Array, h.P), N: get(Int8Array, h.N), uv: new T.BufferAttribute(get(Float32Array, h.U), 2), I: new T.BufferAttribute(get(Uint16Array, h.I), 1), clips: h.clips, map: await picture(get(Uint8Array, h.T)) }; m.name = name; m.top = h.h; m.e = h.e; m.ni = h.ni; if (h.sk) { const s = h.sk; m.sk = { V: get(Float32Array, s.V), D: get(Float32Array, s.D), N: get(Int8Array, s.N), J: get(Uint8Array, s.J), W: get(Uint8Array, s.W), M: get(Float32Array, s.M), X: get(Float32Array, s.X), b: s.b, cy: s.cy, uv: s.uv, u0: get(Float32Array, h.U).slice() }; } }
    else M[name] = { map: h.T ? await picture(get(Uint8Array, h.T)) : null, parts: h.parts.map(p => { const b = new T.BufferGeometry;
      b.setAttribute('position', new T.BufferAttribute(get(Float32Array, p.P), 3)); b.setAttribute('normal', new T.BufferAttribute(get(Int8Array, p.N), 4, true)); b.setIndex(new T.BufferAttribute(get(Uint16Array, p.I), 1));
      if (p.U) b.setAttribute('uv', new T.BufferAttribute(get(Float32Array, p.U), 2)); if (p.K) { const u = get(Uint8Array, p.K), f = new Float32Array(u.length / 4 * 3), l = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; for (let i = 0, j = 0; i < u.length; i++) if (i % 4 < 3) f[j++] = l(u[i]); b.setAttribute('color', new T.BufferAttribute(f, 3)); } if (p.C) b.setAttribute('color', new T.BufferAttribute(get(Float32Array, p.C), 3));
      return { n: p.n, pv: p.pv, b }; }) };
  }
  return M;
}
export class Actor { // one animated copy of a model
  constructor(m, glow = 0) {
    this.m = m; this.shut = false; const b = this.b = new T.BufferGeometry;
    this.p = new T.BufferAttribute(new Float32Array(m.n * 3), 3).setUsage(T.DynamicDrawUsage); this.q = new T.BufferAttribute(new Float32Array(m.n * 3), 3).setUsage(T.DynamicDrawUsage);
    b.setAttribute('position', this.p); b.setAttribute('normal', this.q); b.setAttribute('uv', m.uv); b.setIndex(m.I);
    this.mat = new T.MeshLambertMaterial({ map: m.map }); if (glow) { this.mat.emissiveMap = m.map; this.mat.emissive.setScalar(glow); } this.glow = glow;
    this.mesh = new T.Mesh(b, this.mat); this.mesh.frustumCulled = false; this.set('run', 0);
  }
  play(t, a, b) { // moves the skeleton: once through at 30 poses a second, then round and round from a to b
    const s = this.m.sk, n = this.m.n, B = s.b * 12, p = this.p.array, q = this.q.array; let f = t * 30; if (f >= b) f = a + (f - a) % (b - a); const i0 = Math.floor(f), k = f - i0, A = i0 * B, C = (i0 + 1 >= b ? a : i0 + 1) * B, G = this.G || (this.G = new Float32Array(B)), pull = s.X[i0 * 3 + 1], lid = s.X[i0 * 3 + 2];
    for (let i = 0; i < B; i++) G[i] = s.M[A + i] + (s.M[C + i] - s.M[A + i]) * k;
    for (let v = 0; v < n; v++) { const j = v * 3, x = s.D[j] + (s.V[j] - s.D[j]) * pull, z = s.D[j + 2] + (s.V[j + 2] - s.D[j + 2]) * pull; let y = s.D[j + 1] + (s.V[j + 1] - s.D[j + 1]) * pull, X = 0, Y = 0, Z = 0, a1 = 0, b1 = 0, c1 = 0; const nx = s.N[j] / 127, ny = s.N[j + 1] / 127, nz = s.N[j + 2] / 127;
      for (let e = 0; e < 2; e++) if (v >= this.m.e[e] && v < this.m.e[e] + 175) y = s.cy[e] + (y - s.cy[e]) * lid;
      for (let h = 0; h < 4; h++) { const w = s.W[v * 4 + h] / 255; if (!w) break; const g = s.J[v * 4 + h] * 12; X += w * (G[g] * x + G[g + 1] * y + G[g + 2] * z + G[g + 3]); Y += w * (G[g + 4] * x + G[g + 5] * y + G[g + 6] * z + G[g + 7]); Z += w * (G[g + 8] * x + G[g + 9] * y + G[g + 10] * z + G[g + 11]); a1 += w * (G[g] * nx + G[g + 1] * ny + G[g + 2] * nz); b1 += w * (G[g + 4] * nx + G[g + 5] * ny + G[g + 6] * nz); c1 += w * (G[g + 8] * nx + G[g + 9] * ny + G[g + 10] * nz); }
      p[j] = X; p[j + 1] = Y; p[j + 2] = Z; q[j] = a1; q[j + 1] = b1; q[j + 2] = c1; }
    this.lids(lid < .3); this.p.needsUpdate = this.q.needsUpdate = true;
  }
  lids(shut) { if (!this.m.sk || !!this.shut === shut) return; this.shut = shut; const s = this.m.sk, u = this.m.uv; for (const e of this.m.e) for (let v = e; v < e + 175; v++) { u.array[v * 2] = shut ? s.uv[0] : s.u0[v * 2]; u.array[v * 2 + 1] = shut ? s.uv[1] : s.u0[v * 2 + 1]; } u.needsUpdate = true; }
  set(clip, t, loop = true) { this.lids(false); // t counts whole poses
    const { m } = this, [s, n] = m.clips[clip] || m.clips.run; let a, c, k;
    if (loop) { t = ((t % n) + n) % n; a = Math.floor(t); c = (a + 1) % n; k = t - a; } else { t = Math.min(n - 1, Math.max(0, t)); a = Math.floor(t); c = Math.min(n - 1, a + 1); k = t - a; }
    const L = m.n * 3, A = (s + a) * L, C = (s + c) * L, P = m.P, N = m.N, p = this.p.array, q = this.q.array, lo = m.lo, sc = m.sc;
    for (let i = 0; i < L; i++) { const j = i % 3; p[i] = lo[j] + (P[A + i] + (P[C + i] - P[A + i]) * k) * sc[j]; q[i] = (N[A + i] + (N[C + i] - N[A + i]) * k) / 127; }
    this.p.needsUpdate = this.q.needsUpdate = true;
  }
  flash(v) { this.mat.emissive.setScalar(v ? this.glow * 2.6 : this.glow); }
  dispose() { this.b.dispose(); this.mat.dispose(); }
}
export function solid(m) { const a = new Actor(m); a.b.computeBoundingBox(); return a.b; }
