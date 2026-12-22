// Loads index.html in jsdom (a fake browser in Node) with the repo's data files, for automated checks.
import { JSDOM, VirtualConsole } from 'jsdom';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://test.local/app/';
function fakeCtx() { const f = () => fakeCtx(); return new Proxy(f, { get: (t, k) => k === 'canvas' ? { width: 300, height: 150 } : k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : fakeCtx(), set: () => true, apply: () => undefined }); }
// opts.day: 'YYYY-MM-DD' makes the page think it's that day (the clock still runs), so checks don't depend on the calendar
// opts.storage: object of localStorage key -> string to start with; opts.html: alternative page text
export async function boot(opts = {}) {
  const html = opts.html || fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const vc = new VirtualConsole(); const errors = [];
  vc.on('jsdomError', e => { const m = String(e && (e.detail && e.detail.stack || e.message) || e); if (!/Not implemented/.test(m)) errors.push(m.split('\n').slice(0, 3).join(' | ')); });
  const dom = new JSDOM(html, { url: BASE + 'index.html', runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      if (opts.day) {
        const RealDate = w.Date, shift = new RealDate(opts.day + 'T12:00:00').getTime() - RealDate.now();
        w.Date = new Proxy(RealDate, { construct: (D, args, T) => Reflect.construct(D, args.length ? args : [D.now() + shift], T === w.Date ? D : T), apply: D => new D(D.now() + shift).toString(), get: (D, k) => k === 'now' ? () => D.now() + shift : D[k] });
      }
      if (opts.storage) for (const [k, v] of Object.entries(opts.storage)) w.localStorage.setItem(k, v);
      w.fetch = async (u) => {
        const rel = String(u).split('?')[0].replace(BASE, ''); const f = path.join(ROOT, rel);
        if (/^https?:/.test(rel) || !fs.existsSync(f)) return { ok: false, status: 404, headers: { get: () => null }, json: async () => { throw new Error('404'); }, text: async () => '' };
        const t = fs.readFileSync(f, 'utf8'); return { ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse(t), text: async () => t };
      };
      w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.HTMLCanvasElement.prototype.getContext = () => fakeCtx();
      w.HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
      w.scrollTo = () => {}; w.scrollBy = () => {}; w.Element.prototype.scrollIntoView = function () {};
      w.confirm = () => (opts.confirm !== undefined ? opts.confirm : true); w.alert = () => {}; w.prompt = () => null;
      // Fake speech: keeps a queue; a test calls w.__finishSpeech() to end it, cancel() fires 'canceled' errors like Chrome.
      const sy = { _q: [], cancels: 0, get speaking() { return this._q.length > 0; }, get pending() { return this._q.length > 1; },
        speak(u) { (w.__spoken = w.__spoken || []).push(u.text); this._q.push(u); },
        cancel() { this.cancels++; const q = this._q; this._q = []; q.forEach(u => u.onerror && setTimeout(() => u.onerror({ error: 'canceled' }), 0)); },
        getVoices: () => [], addEventListener() {}, pause() {}, resume() {} };
      w.speechSynthesis = sy;
      w.__finishSpeech = () => { const q = sy._q; sy._q = []; q.forEach(u => u.onend && u.onend({})); };
      w.SpeechSynthesisUtterance = function (t) { this.text = t; };
      w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
      w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder;
      if (typeof CompressionStream !== 'undefined') { w.CompressionStream = CompressionStream; w.DecompressionStream = DecompressionStream; w.Blob = Blob; w.Response = Response; }
      w.__persistCalls = 0;
      Object.defineProperty(w.navigator, 'storage', { value: { persist: async () => { w.__persistCalls++; return true; }, persisted: async () => false, estimate: async () => ({}) }, configurable: true });
    } });
  const w = dom.window;
  await new Promise(r => setTimeout(r, opts.wait || 600));
  return { dom, w, errors, $: id => w.document.getElementById(id), run: code => w.eval(code), close: () => w.close() };
}
