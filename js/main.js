import { WeatherSim } from "./sim.js";
import { WeatherRenderer } from "./render.js";
import { WeatherUI } from "./ui.js";
import { parseQuery } from "./utils.js";
import { defaultRange } from "./colormap.js";

async function loadScenes() {
  const r = await fetch("./scenes.json");
  const j = await r.json();
  return j.scenes;
}

function findScene(scenes, name) {
  return scenes.find(s => s.name === name) ?? scenes[0];
}

export async function boot() {
  const scenes = await loadScenes();
  const q = parseQuery();

  const sceneName = q.scene || scenes[0].name;
  const scene = findScene(scenes, sceneName);

  const sim = new WeatherSim(scene);
  const canvas = document.getElementById("canvas3d");
  const renderer = new WeatherRenderer(canvas, sim);

  if (q.dt) sim.dt = parseFloat(q.dt);
  if (q.var) renderer.setVar(q.var);
  if (q.axis) renderer.setSlices(q.axis, renderer.sliceCount, renderer.sliceStride);

  let running = false;
  let speed = q.speed ? parseFloat(q.speed) : 1.0;
  let tmax = q.tmax ? parseFloat(q.tmax) : 9999;

  let pick = null;
  let series = [];
  const seriesMax = 240;

  let currentParticleN = q.particles ? parseInt(q.particles,10) : 1200;

  const hooks = {
    setRunning: (v) => { running = v; },
    setDt: (v) => { sim.dt = v; },
    setSpeed: (v) => { speed = v; },
    setTmax: (v) => { tmax = v; },
    stepOnce: () => { doStep(1); },
    reset: () => { loadSceneByName(scene.name, true); },
    loadScene: (name) => loadSceneByName(name, false),
    getShareParams: () => ({
      scene: sim.scene.name,
      dt: sim.dt.toFixed(3),
      speed: speed.toFixed(2),
      tmax: String(tmax),
      var: renderer.varName,
      axis: renderer.axis,
      sliceCount: String(renderer.sliceCount),
      sliceStride: String(renderer.sliceStride),
      particles: String(currentParticleN)
    })
  };

  const ui = new WeatherUI(sim, renderer, scenes, hooks);
  ui.setSceneDesc(scene.desc);

  document.getElementById("dt").value = sim.dt;
  document.getElementById("speed").value = speed;
  document.getElementById("tmax").value = tmax;

  document.getElementById("sliceAxis").value = renderer.axis;
  document.getElementById("sliceCount").value = renderer.sliceCount;
  document.getElementById("sliceStride").value = renderer.sliceStride;

  document.getElementById("particleN").value = currentParticleN;
  renderer.setParticles(currentParticleN);

  if (q.sliceCount || q.sliceStride) {
    const sc = q.sliceCount ? parseInt(q.sliceCount,10) : renderer.sliceCount;
    const ss = q.sliceStride ? parseInt(q.sliceStride,10) : renderer.sliceStride;
    renderer.setSlices(renderer.axis, sc, ss);
    document.getElementById("sliceCount").value = sc;
    document.getElementById("sliceStride").value = ss;
  }

  canvas.addEventListener("click", (ev) => {
    const p = renderer.pickFromEvent(ev);
    if (!p) return;

    if (ev.shiftKey) {
      const inj = ui.getInjectSettings();
      sim.inject(p, inj.type, inj.radius, inj.amount);
      return;
    }

    pick = p;
    series = [];
    ui.setPickLabel(p);
  });

  function loadSceneByName(name, keepTime) {
    const sc = findScene(scenes, name);
    sim.loadScene(sc);
    renderer.sim = sim;
    renderer._rebuildSlices();

    ui.setSceneDesc(sc.desc);

    if (!keepTime) {
      pick = null;
      series = [];
      ui.setPickLabel(null);
    }
  }

  function doStep(nSteps) {
    for (let s=0;s<nSteps;s++){
      if (sim.t > tmax) { running = false; break; }
      sim.step(sim.dt);

      if (pick) {
        const { Nx, Ny } = sim;
        const id = pick.i + Nx*(pick.j + Ny*pick.k);
        const v = (renderer.varName === "RH") ? sim.RHAt(id)
              : (renderer.varName === "wind") ? sim.windSpeedAt(id)
              : (renderer.varName === "T") ? sim.T[id]
              : (renderer.varName === "q") ? sim.q[id]
              : (renderer.varName === "precip") ? sim.precip[id]
              : sim.cloud[id];

        series.push(v);
        if (series.length > seriesMax) series.shift();

        const r = defaultRange(renderer.varName);
        ui.plotTimeSeries(series, renderer.varName, r.vmin, r.vmax);
      }
    }
  }

  let last = performance.now();
  let acc = 0;

  function tick(now) {
    renderer.resize();
    const dtReal = (now - last) / 1000;
    last = now;

    const dtSim = sim.dt / Math.max(1e-6, speed);
    if (running) acc += dtReal;

    const maxStepsPerFrame = 8;
    let steps = 0;
    while (acc >= dtSim && steps < maxStepsPerFrame) {
      doStep(1);
      acc -= dtSim;
      steps++;
    }

    ui.setTimeLabel(sim.t);
    const vmax = sim.computeMaxWind();
    ui.setCFLLabel(vmax, sim.dt);

    renderer.update(dtReal, sim.dt);
    renderer.render();

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
