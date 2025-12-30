import { clamp, lerp } from "./utils.js";

export function mapColor(name, v, vmin, vmax) {
  const t = clamp((v - vmin) / (vmax - vmin + 1e-9), 0, 1);
  let r=0,g=0,b=0,a=255;

  if (name === "cloud" || name === "precip") {
    r = lerp(20, 240, t);
    g = lerp(30, 245, t);
    b = lerp(60, 255, t);
    a = Math.floor(lerp(0, 220, t));
  } else if (name === "T") {
    const m = 0.5;
    if (t < m) {
      const u = t / m;
      r = lerp(40, 230, u);
      g = lerp(80, 230, u);
      b = lerp(220, 240, u);
    } else {
      const u = (t - m) / (1 - m);
      r = lerp(230, 255, u);
      g = lerp(230, 120, u);
      b = lerp(240, 80, u);
    }
    a = 255;
  } else if (name === "RH" || name === "q") {
    r = lerp(30, 90, t);
    g = lerp(70, 250, t);
    b = lerp(120, 210, t);
    a = 255;
  } else if (name === "wind") {
    r = lerp(80, 240, t);
    g = lerp(50, 130, t);
    b = lerp(140, 255, t);
    a = 255;
  } else {
    r = g = b = Math.floor(255 * t);
    a = 255;
  }
  return [r|0,g|0,b|0,a|0];
}

export function defaultRange(varName) {
  if (varName === "cloud") return { vmin: 0, vmax: 1, unit: "cloud (0~1)" };
  if (varName === "precip") return { vmin: 0, vmax: 1, unit: "precip (arb.)" };
  if (varName === "T") return { vmin: -10, vmax: 25, unit: "T (°C)" };
  if (varName === "RH") return { vmin: 0.4, vmax: 1.2, unit: "RH (ratio)" };
  if (varName === "q") return { vmin: 0.0, vmax: 0.025, unit: "q (arb.)" };
  if (varName === "wind") return { vmin: 0, vmax: 1.8, unit: "|V| (grid/s)" };
  return { vmin: 0, vmax: 1, unit: "-" };
}

export function drawColorbar(canvas, varName, vmin, vmax) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width = canvas.clientWidth;
  const h = canvas.height = canvas.clientHeight;
  const pad = 10;
  const barH = 14;
  const y = Math.floor(h/2 - barH/2);

  ctx.clearRect(0,0,w,h);
  for (let x = pad; x < w - pad; x++) {
    const t = (x - pad) / (w - 2*pad);
    const v = vmin + t*(vmax - vmin);
    const [r,g,b,a] = mapColor(varName, v, vmin, vmax);
    ctx.fillStyle = `rgba(${r},${g},${b},${a/255})`;
    ctx.fillRect(x, y, 1, barH);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.strokeRect(pad+0.5, y+0.5, (w-2*pad)-1, barH);

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "12px ui-monospace, monospace";
  ctx.fillText(vmin.toFixed(2), pad, y-4);
  const t2 = vmax.toFixed(2);
  const tw = ctx.measureText(t2).width;
  ctx.fillText(t2, w - pad - tw, y-4);
}
