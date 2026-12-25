// Online rooms. The Go server introduces the players; then their browsers talk directly over UDP on two channels:
// "lite" for positions (late ones are thrown away) and "pro" for what has to arrive, in order.
// If a direct line is not possible or breaks, the same two kinds of message go through the Go server.
export const live = /(^|\.)vercel\.app$/.test(location.hostname), SERVER = live ? 'https://webgocket-rooms.onrender.com' : location.origin; // at home, the Go server also serves the game
export async function awake(slow) { // the free server sleeps when nobody plays
  const t = setTimeout(() => slow && slow(), 2500), end = performance.now() + 100000; try { for (;;) { try { const c = new AbortController, k = setTimeout(() => c.abort(), 65000), r = await fetch(SERVER + '/rooms/ok', { cache: 'no-store', signal: c.signal }); clearTimeout(k); if (r.ok && (await r.json()).ok) return true; } catch {} if (performance.now() > end) return false; await new Promise(y => setTimeout(y, 1500)); } } finally { clearTimeout(t); }
}
const ICE = { iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }] }, enc = new TextEncoder, dec = new TextDecoder;
class Link { // one player on the other end
  constructor(net, id) { this.net = net; this.id = id; this.out = 0; this.want = 0; this.wait = new Map; this.pc = null; this.lite = this.pro = null; this.rtt = 0; this.tries = 0; }
  get direct() { return !!this.pro && this.pc.connectionState === 'connected' && this.pro.readyState === 'open' && !!this.lite && this.lite.readyState === 'open'; }
  dial() { // the host calls, the guest answers
    if (typeof RTCPeerConnection === 'undefined' || this.net.relay) return; const pc = this.make(); this.use(pc.createDataChannel('lite', { ordered: false, maxRetransmits: 0 })); this.use(pc.createDataChannel('pro'));
    pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => this.sig({ sdp: pc.localDescription })).catch(() => {});
  }
  make() { this.hang(); const pc = this.pc = new RTCPeerConnection(ICE); this.ice = []; pc.onicecandidate = e => { if (e.candidate && this.pc === pc) this.sig({ ice: e.candidate }); }; pc.ondatachannel = e => this.use(e.channel);
    pc.onconnectionstatechange = () => { if (this.pc !== pc) return; if (pc.connectionState === 'failed') { this.hang(); if (this.net.id === 0 && this.tries++ < 2) setTimeout(() => this.net.links.get(this.id) === this && this.dial(), 1500); } this.net.on.change(); }; return pc; }
  use(c) { if (c.label !== 'lite' && c.label !== 'pro') return; c.binaryType = 'arraybuffer'; this[c.label] = c; c.onopen = c.onclose = () => this.net.on.change(); c.onmessage = e => { const u = e.data instanceof ArrayBuffer ? new Uint8Array(e.data) : null; if (u && u.length < 65536) c.label === 'lite' ? this.net.on.state(this.id, u) : this.take(u); }; }
  sig(d) { this.net.say({ t: 'sig', to: this.id, d }); }
  async signal(d) { try { if (d.sdp) { if (d.sdp.type === 'offer') { if (this.net.relay) return; const pc = this.make(); await pc.setRemoteDescription(d.sdp); await pc.setLocalDescription(await pc.createAnswer()); this.sig({ sdp: pc.localDescription }); } else if (this.pc) await this.pc.setRemoteDescription(d.sdp); for (const i of this.ice.splice(0)) await this.pc.addIceCandidate(i); } else if (d.ice && this.pc) { if (this.pc.remoteDescription) await this.pc.addIceCandidate(d.ice); else this.ice.push(d.ice); } } catch (e) { console.warn('direct line:', e.message); } }
  hang() { const p = this.pc; this.pc = this.lite = this.pro = null; if (p) { p.onconnectionstatechange = p.onicecandidate = p.ondatachannel = null; p.close(); } }
  state(u) { if (this.direct) { if (this.lite.bufferedAmount < 24000) try { this.lite.send(u); } catch {} } else this.net.pass(this.id, 0, u); }
  send(m) { const j = enc.encode(JSON.stringify(m)), u = new Uint8Array(j.length + 4); new DataView(u.buffer).setUint32(0, this.out++); u.set(j, 4); if (this.direct) try { this.pro.send(u); return; } catch {} this.net.pass(this.id, 1, u); }
  take(u) { // puts messages back in order when the line changes in the middle
    if (u.length < 5) return; const n = new DataView(u.buffer, u.byteOffset).getUint32(0); if (n < this.want || this.wait.size > 4000) return; let m; try { m = JSON.parse(dec.decode(u.subarray(4))); } catch { return; } this.wait.set(n, m); this.flush();
    if (this.wait.size && !this.gap) this.gap = setTimeout(() => { this.gap = 0; if (this.wait.size) { this.want = Math.min(...this.wait.keys()); this.flush(); } }, 1500); }
  flush() { while (this.wait.has(this.want)) { const m = this.wait.get(this.want); this.wait.delete(this.want++); this.net.on.msg(this.id, m); } if (!this.wait.size && this.gap) { clearTimeout(this.gap); this.gap = 0; } }
}
export class Net {
  constructor(on, relay = false) { this.on = on; this.relay = relay; this.links = new Map; this.id = -1; this.code = ''; this.key = ''; this.lost = 0; this.queue = []; }
  open(first) { const ws = this.ws = new WebSocket(SERVER.replace(/^http/, 'ws') + '/rooms/ws'); ws.binaryType = 'arraybuffer'; let inside = false;
    ws.onopen = () => ws.send(JSON.stringify(first));
    ws.onmessage = e => { if (this.ws !== ws) return; if (e.data instanceof ArrayBuffer) { const u = new Uint8Array(e.data), l = this.links.get(u[0]); if (l && u.length > 2) u[1] ? l.take(u.subarray(2)) : this.on.state(l.id, u.subarray(2)); return; }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'in') { inside = true; this.lost = 0; const fresh = this.id < 0; this.id = m.id; this.code = m.code; this.key = m.key; if (m.id && !this.links.has(0)) this.links.set(0, new Link(this, 0)); for (const q of this.queue.splice(0)) ws.send(q); if (fresh) this.on.open(); }
      else if (m.t === 'no') { ws.onclose = null; ws.close(); if (this.id >= 0 && m.why === 'none' && this.lost++ < 6) setTimeout(() => this.back(), 900); else this.fail(m.why); }
      else if (m.t === 'peer') { const l = new Link(this, m.id); this.links.set(m.id, l); this.on.peer(m.id, m.d || {}); l.dial(); }
      else if (m.t === 'left') { const l = this.links.get(m.id); if (l && (m.why === 'bye' || !l.direct)) this.drop(m.id); }
      else if (m.t === 'over') { this.ended = true; if (m.why === 'bye') this.fail('over'); else setTimeout(() => { if (!this.links.get(0)?.direct) this.fail('over'); }, 1500); }
      else if (m.t === 'sig') this.links.get(m.id)?.signal(m.d || {}); };
    ws.onclose = () => { if (this.ws !== ws || this.done || this.ended) return; if (inside || this.id >= 0) { if (this.lost++ < 9) setTimeout(() => this.back(), inside ? 60 : 1200); else this.fail('line'); } else this.fail('line'); }; }
  back() { if (!this.done) this.open({ t: 'back', code: this.code, id: this.id, key: this.key }); }
  host() { this.open({ t: 'host' }); }
  join(code, d) { this.open({ t: 'join', code, d }); }
  say(m) { const s = JSON.stringify(m); if (this.ws && this.ws.readyState === 1) this.ws.send(s); else if (this.queue.length < 200) this.queue.push(s); }
  pass(id, pro, u) { const b = new Uint8Array(u.length + 2); b[0] = id; b[1] = pro; b.set(u, 2); if (this.ws && this.ws.readyState === 1 && (pro || this.ws.bufferedAmount < 24000)) this.ws.send(b); else if (pro && this.queue.length < 200) this.queue.push(b); }
  drop(id) { const l = this.links.get(id); if (!l) return; l.hang(); this.links.delete(id); this.on.left(id); }
  fail(why) { if (this.done) return; this.close(); this.on.fail(why); }
  close() { this.done = true; this.say({ t: 'bye' }); for (const l of this.links.values()) l.hang(); this.links.clear(); try { this.ws && this.ws.close(); } catch {} }
}
