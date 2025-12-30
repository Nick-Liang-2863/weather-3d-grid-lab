import { drawColorbar, defaultRange } from "./colormap.js";
import { downloadText, downloadDataURL, makeQuery } from "./utils.js";

export class WeatherUI {
  constructor(sim, renderer, scenes, hooks) {
    this.sim = sim;
    this.renderer = renderer;
    this.scenes = scenes;
    this.hooks = hooks;

    this.el = {
      btnStart: document.getElementById("btnStart"),
      btnPause: document.getElementById("btnPause"),
      btnStep: document.getElementById("btnStep"),
      btnReset: document.getElementById("btnReset"),
      dt: document.getElementById("dt"),
      speed: document.getElementById("speed"),
      tmax: document.getElementById("tmax"),
      tLabel: document.getElementById("tLabel"),
      cflLabel: document.getElementById("cflLabel"),

      sceneButtons: document.getElementById("sceneButtons"),
      sceneDesc: document.getElementById("sceneDesc"),

      injectType: document.getElementById("injectType"),
      injectR: document.getElementById("injectR"),
      injectA: document.getElementById("injectA"),

      varSelect: document.getElementById("varSelect"),
      sliceAxis: document.getElementById("sliceAxis"),
      sliceCount: document.getElementById("sliceCount"),
      sliceStride: document.getElementById("sliceStride"),
      particleN: document.getElementById("particleN"),

      colorbar: document.getElementById("colorbar"),
      unitLabel: document.getElementById("unitLabel"),

      pickLabel: document.getElementById("pickLabel"),
      ts: document.getElementById("ts"),

      btnExport: document.getElementById("btnExport"),
      btnShot: document.getElementById("btnShot"),
      btnLink: document.getElementById("btnLink")
    };

    this._bind();
    this._buildSceneButtons();
    this.setVar(this.el.varSelect.value);
  }

  _bind() {
    const el = this.el;

    el.btnStart.onclick = () => this.hooks.setRunning(true);
    el.btnPause.onclick = () => this.hooks.setRunning(false);
    el.btnStep.onclick = () => this.hooks.stepOnce();
    el.btnReset.onclick = () => this.hooks.reset();

    el.dt.onchange = () => this.hooks.setDt(parseFloat(el.dt.value));
    el.speed.onchange = () => this.hooks.setSpeed(parseFloat(el.speed.value));
    el.tmax.onchange = () => this.hooks.setTmax(parseFloat(el.tmax.value));

    el.varSelect.onchange = () => this.setVar(el.varSelect.value);

    const applySlices = () => {
      this.renderer.setSlices(el.sliceAxis.value, parseInt(el.sliceCount.value,10), parseInt(el.sliceStride.value,10));
    };
    el.sliceAxis.onchange = applySlices;
    el.sliceCount.oninput = applySlices;
    el.sliceStride.oninput = applySlices;

    el.particleN.onchange = () => this.renderer.setParticles(parseInt(el.particleN.value,10));

    el.btnExport.onclick = () => {
      const st = this.sim.exportState();
      downloadText(`weather_state_t${this.sim.t.toFixed(2)}.json`, JSON.stringify(st));
    };

    el.btnShot.onclick = () => {
      const url = this.renderer.screenshotDataURL();
      downloadDataURL(`weather_screenshot_t${this.sim.t.toFixed(2)}.png`, url);
    };

    el.btnLink.onclick = async () => {
      const q = this.hooks.getShareParams();
      const url = `${location.origin}${location.pathname}?${makeQuery(q)}`;
      try {
        await navigator.clipboard.writeText(url);
        el.btnLink.textContent = "已复制";
        setTimeout(()=> el.btnLink.textContent="复制分享链接", 900);
      } catch {
        prompt("复制此链接：", url);
      }
    };
  }

  _buildSceneButtons() {
    const wrap = this.el.sceneButtons;
    wrap.innerHTML = "";
    for (const sc of this.scenes) {
      const b = document.createElement("button");
      b.textContent = sc.title;
      b.onclick = () => this.hooks.loadScene(sc.name);
      wrap.appendChild(b);
    }
  }

  setSceneDesc(text) {
    this.el.sceneDesc.textContent = text || "";
  }

  setTimeLabel(t) {
    this.el.tLabel.textContent = `t = ${t.toFixed(2)} s`;
  }

  setCFLLabel(maxWind, dt) {
    const cfl = maxWind * dt;
    const ok = cfl <= 1.0;
    this.el.cflLabel.innerHTML = ok
      ? `<span class="ok">CFL ≈ ${cfl.toFixed(2)} (OK)</span>`
      : `<span class="warn">CFL ≈ ${cfl.toFixed(2)} (建议减小 dt 或风速)</span>`;
  }

  setPickLabel(p) {
    if (!p) this.el.pickLabel.textContent = "none";
    else this.el.pickLabel.textContent = `i=${p.i}, j=${p.j}, k=${p.k}`;
  }

  setVar(varName) {
    this.renderer.setVar(varName);
    const r = defaultRange(varName);
    drawColorbar(this.el.colorbar, varName, r.vmin, r.vmax);
    this.el.unitLabel.textContent = `显示变量：${varName}，范围 [${r.vmin}, ${r.vmax}]，单位：${r.unit}`;
  }

  getInjectSettings() {
    return {
      type: this.el.injectType.value,
      radius: parseInt(this.el.injectR.value,10),
      amount: parseFloat(this.el.injectA.value)
    };
  }

  plotTimeSeries(series, varName, vmin, vmax) {
    const c = this.el.ts;
    const ctx = c.getContext("2d");
    c.width = c.clientWidth;
    c.height = c.clientHeight;
    const w = c.width, h = c.height;

    ctx.clearRect(0,0,w,h);

    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.strokeRect(0.5,0.5,w-1,h-1);

    if (!series || series.length < 2) {
      ctx.fillStyle = "rgba(255,255,255,0.65)";
      ctx.font = "12px ui-monospace, monospace";
      ctx.fillText("no data (click a grid point)", 10, 20);
      return;
    }

    ctx.strokeStyle = "rgba(122,162,255,0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i=0;i<series.length;i++){
      const x = (i/(series.length-1))*(w-20) + 10;
      const t = (series[i] - vmin) / (vmax - vmin + 1e-9);
      const y = (1 - Math.max(0, Math.min(1, t)))*(h-20) + 10;
      if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "12px ui-monospace, monospace";
    ctx.fillText(`${varName}  (last ${series.length} steps)`, 10, h-8);
  }
}
