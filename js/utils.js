export function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }

export function idx3(i, j, k, Nx, Ny) {
  return i + Nx * (j + Ny * k);
}

export function safeNumber(x, fallback = 0) {
  return Number.isFinite(x) ? x : fallback;
}

export function lerp(a, b, t) { return a + (b - a) * t; }

export function parseQuery() {
  const q = new URLSearchParams(location.search);
  const out = {};
  for (const [k, v] of q.entries()) out[k] = v;
  return out;
}

export function makeQuery(obj) {
  const q = new URLSearchParams();
  for (const k of Object.keys(obj)) q.set(k, String(obj[k]));
  return q.toString();
}

export function downloadText(filename, text) {
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function downloadDataURL(filename, dataURL) {
  const a = document.createElement("a");
  a.href = dataURL;
  a.download = filename;
  a.click();
}

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let t = seed >>> 0;
  return function() {
    t += 0x6D2B79F5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), 1 | x);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
