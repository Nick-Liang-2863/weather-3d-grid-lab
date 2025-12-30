import * as THREE from "https://unpkg.com/three@0.160.0/build/three.module.js";
import { clamp, idx3 } from "./utils.js";
import { mapColor, defaultRange } from "./colormap.js";

export class WeatherRenderer {
  constructor(canvas, sim) {
    this.canvas = canvas;
    this.sim = sim;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
    this.camera.position.set(1.8, 1.6, 2.2);

    this._initMiniOrbit();

    const light = new THREE.DirectionalLight(0xffffff, 0.8);
    light.position.set(2, 3, 2);
    this.scene.add(light);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.35));

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.box = this._makeBox();
    this.root.add(this.box);

    this.sliceGroup = new THREE.Group();
    this.root.add(this.sliceGroup);

    this.particles = null;

    this.raycaster = new THREE.Raycaster();
    this.mouse = new THREE.Vector2();

    this.varName = "cloud";
    this.axis = "z";
    this.sliceCount = 12;
    this.sliceStride = 1;
    this.vmin = 0; this.vmax = 1;

    this._rebuildSlices();
    this._buildParticles(1200);
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  setVar(varName) {
    this.varName = varName;
    const r = defaultRange(varName);
    this.vmin = r.vmin; this.vmax = r.vmax;
  }

  setSlices(axis, count, stride) {
    this.axis = axis;
    this.sliceCount = count;
    this.sliceStride = stride;
    this._rebuildSlices();
  }

  setParticles(n) {
    this._buildParticles(n);
  }

  _makeBox() {
    const geom = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x223060, transparent: true, opacity: 0.08 });
    const mesh = new THREE.Mesh(geom, mat);

    const wgeom = new THREE.WireframeGeometry(geom);
    const wline = new THREE.LineSegments(wgeom, new THREE.LineBasicMaterial({ color: 0x7aa2ff, transparent: true, opacity: 0.22 }));
    mesh.add(wline);

    return mesh;
  }

  _initMiniOrbit() {
    const state = { dragging:false, lastX:0, lastY:0, theta:0.9, phi:0.85, radius:3.0 };
    const updateCam = () => {
      const r = state.radius;
      const x = r * Math.sin(state.phi) * Math.cos(state.theta);
      const y = r * Math.cos(state.phi);
      const z = r * Math.sin(state.phi) * Math.sin(state.theta);
      this.camera.position.set(x, y, z);
      this.camera.lookAt(0, 0, 0);
    };
    updateCam();

    this.canvas.addEventListener("pointerdown", (e) => {
      state.dragging = true;
      state.lastX = e.clientX; state.lastY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointerup", (e) => {
      state.dragging = false;
      this.canvas.releasePointerCapture(e.pointerId);
    });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!state.dragging) return;
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX; state.lastY = e.clientY;
      state.theta -= dx * 0.006;
      state.phi = clamp(state.phi + dy * 0.006, 0.18, 2.95);
      updateCam();
    });
    this.canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      state.radius = clamp(state.radius * (1 + e.deltaY*0.001), 1.5, 6.0);
      updateCam();
    }, { passive:false });
  }

  _rebuildSlices() {
    while (this.sliceGroup.children.length) this.sliceGroup.remove(this.sliceGroup.children[0]);

    const { Nx, Ny, Nz } = this.sim;
    const axis = this.axis;
    const count = this.sliceCount;
    const stride = this.sliceStride;

    const slices = [];
    for (let s=0; s<count; s++) {
      const c = document.createElement("canvas");
      c.width = 128; c.height = 128;
      const tex = new THREE.CanvasTexture(c);
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;

      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.NormalBlending
      });

      const geom = new THREE.PlaneGeometry(1, 1);
      const mesh = new THREE.Mesh(geom, mat);

      if (axis === "z") {
        mesh.position.z = -0.5 + (s * stride) / Math.max(1, (Nz-1));
      } else if (axis === "y") {
        mesh.rotation.x = Math.PI/2;
        mesh.position.y = -0.5 + (s * stride) / Math.max(1, (Ny-1));
      } else {
        mesh.rotation.y = Math.PI/2;
        mesh.position.x = -0.5 + (s * stride) / Math.max(1, (Nx-1));
      }

      this.sliceGroup.add(mesh);
      slices.push({ canvas:c, tex, mesh, sIndex: s*stride });
    }
    this.slices = slices;
  }

  _fieldValueAt(id) {
    const sim = this.sim;
    switch (this.varName) {
      case "cloud": return sim.cloud[id];
      case "precip": return sim.precip[id];
      case "T": return sim.T[id];
      case "q": return sim.q[id];
      case "RH": return sim.RHAt(id);
      case "wind": return sim.windSpeedAt(id);
      default: return sim.cloud[id];
    }
  }

  _updateSliceTexture(sliceObj) {
    const sim = this.sim;
    const { Nx, Ny, Nz } = sim;
    const axis = this.axis;

    const c = sliceObj.canvas;
    const ctx = c.getContext("2d");
    const w = c.width, h = c.height;
    const img = ctx.getImageData(0,0,w,h);
    const data = img.data;

    const sIdx = sliceObj.sIndex;

    for (let py=0; py<h; py++) {
      const fy = py/(h-1);
      for (let px=0; px<w; px++) {
        const fx = px/(w-1);

        let i=0,j=0,k=0;
        if (axis === "z") {
          i = Math.floor(fx*(Nx-1));
          j = Math.floor(fy*(Ny-1));
          k = clamp(sIdx, 0, Nz-1);
        } else if (axis === "y") {
          i = Math.floor(fx*(Nx-1));
          k = Math.floor(fy*(Nz-1));
          j = clamp(sIdx, 0, Ny-1);
        } else {
          j = Math.floor(fx*(Ny-1));
          k = Math.floor(fy*(Nz-1));
          i = clamp(sIdx, 0, Nx-1);
        }

        const id = idx3(i,j,k,Nx,Ny);
        const v = this._fieldValueAt(id);
        const [r,g,b,a] = mapColor(this.varName, v, this.vmin, this.vmax);

        const off = 4*(px + w*py);
        data[off+0]=r;
        data[off+1]=g;
        data[off+2]=b;
        data[off+3]=a;
      }
    }

    ctx.putImageData(img,0,0);
    sliceObj.tex.needsUpdate = true;
  }

  _buildParticles(n) {
    if (this.particles) this.root.remove(this.particles);

    const Np = n|0;
    const positions = new Float32Array(Np*3);

    for (let p=0;p<Np;p++){
      positions[3*p+0] = (Math.random()-0.5);
      positions[3*p+1] = (Math.random()-0.5);
      positions[3*p+2] = (Math.random()-0.5);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0x9fb6ff, size: 0.01, transparent: true, opacity: 0.9 });
    const pts = new THREE.Points(geom, mat);

    pts.userData = { positions, Np };
    this.particles = pts;
    this.root.add(pts);
  }

  _sampleWindAtUnit(x, y, z) {
    const sim = this.sim;
    const { Nx, Ny, Nz } = sim;
    const gx = clamp((x + 0.5) * (Nx-1), 0, Nx-1);
    const gy = clamp((y + 0.5) * (Ny-1), 0, Ny-1);
    const gz = clamp((z + 0.5) * (Nz-1), 0, Nz-1);

    const i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz);
    const id = idx3(i,j,k,Nx,Ny);

    const sx = sim.u[id] / Math.max(1, Nx);
    const sy = sim.v[id] / Math.max(1, Ny);
    const sz = sim.w[id] / Math.max(1, Nz);
    return [sx, sy, sz];
  }

  update(dtRender, dtSim) {
    const sliceUpdatePerFrame = Math.max(2, Math.floor(this.slices.length/6));
    for (let t=0; t<sliceUpdatePerFrame; t++) {
      const s = (this._sliceCursor ?? 0) % this.slices.length;
      this._updateSliceTexture(this.slices[s]);
      this._sliceCursor = s + 1;
    }

    if (this.particles) {
      const { positions, Np } = this.particles.userData;
      const attr = this.particles.geometry.attributes.position;
      const dt = dtSim;

      for (let p=0; p<Np; p++){
        let x = positions[3*p+0], y = positions[3*p+1], z = positions[3*p+2];
        const [ux,uy,uz] = this._sampleWindAtUnit(x,y,z);

        x += ux * dt * 3.0;
        y += uy * dt * 3.0;
        z += uz * dt * 3.0;

        if (x<-0.5) x=0.5; if (x>0.5) x=-0.5;
        if (y<-0.5) y=0.5; if (y>0.5) y=-0.5;
        if (z<-0.5) z=0.5; if (z>0.5) z=-0.5;

        positions[3*p+0]=x; positions[3*p+1]=y; positions[3*p+2]=z;
      }
      attr.needsUpdate = true;
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  pickFromEvent(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    this.mouse.set(x, y);

    this.raycaster.setFromCamera(this.mouse, this.camera);
    const hits = this.raycaster.intersectObject(this.box, false);
    if (!hits.length) return null;

    const p = hits[0].point;
    const sim = this.sim;
    const gx = clamp((p.x + 0.5) * (sim.Nx-1), 0, sim.Nx-1);
    const gy = clamp((p.y + 0.5) * (sim.Ny-1), 0, sim.Ny-1);
    const gz = clamp((p.z + 0.5) * (sim.Nz-1), 0, sim.Nz-1);

    return { i: Math.floor(gx), j: Math.floor(gy), k: Math.floor(gz) };
  }

  screenshotDataURL() {
    return this.renderer.domElement.toDataURL("image/png");
  }
}
