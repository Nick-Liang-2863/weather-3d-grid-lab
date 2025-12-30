import { clamp, idx3, safeNumber } from "./utils.js";

function es_hPa(Tc) {
  return 6.112 * Math.exp((17.67 * Tc) / (Tc + 243.5));
}

function qs_proxy(Tc) {
  const es = es_hPa(Tc);
  return clamp(0.002 + 0.00012 * es, 0.001, 0.03);
}

export class WeatherSim {
  constructor(scene) {
    this.loadScene(scene);
  }

  loadScene(scene) {
    this.scene = scene;
    const { Nx, Ny, Nz } = scene.grid;
    this.Nx = Nx; this.Ny = Ny; this.Nz = Nz;
    this.N = Nx * Ny * Nz;

    const p = scene.params;

    this.dt = p.dt;
    this.kappa = p.kappa;
    this.RH0 = p.RH0;
    this.C0 = p.C0;
    this.alphaCondense = p.alphaCondense;
    this.betaPrecip = p.betaPrecip;
    this.Tsnow = p.Tsnow;

    this.solarPeriod = p.solarPeriod;
    this.solarPhase = p.solarPhase;
    this.solarHeat = p.solarHeat;
    this.nightCool = p.nightCool;

    this.windCfg = p.wind;

    this.T = new Float32Array(this.N);
    this.q = new Float32Array(this.N);
    this.cloud = new Float32Array(this.N);
    this.precip = new Float32Array(this.N);
    this.u = new Float32Array(this.N);
    this.v = new Float32Array(this.N);
    this.w = new Float32Array(this.N);

    this.T2 = new Float32Array(this.N);
    this.q2 = new Float32Array(this.N);
    this.c2 = new Float32Array(this.N);

    this.t = 0;
    this.stepCount = 0;

    this._initFields(p.init);
    this._updateWind(0);
    this._computeDerived();
  }

  _initFields(init) {
    const { Nx, Ny, Nz } = this;
    const T0 = init.T0, TGradX = init.TGradX, TGradY = init.TGradY;
    const q0 = init.q0, qGradX = init.qGradX;
    const cloud0 = init.cloud0;

    for (let k=0;k<Nz;k++){
      for (let j=0;j<Ny;j++){
        for (let i=0;i<Nx;i++){
          const id = idx3(i,j,k,Nx,Ny);
          const fx = (i/(Nx-1)) - 0.5;
          const fy = (j/(Ny-1)) - 0.5;
          const fz = k/(Nz-1);

          const lapse = -6.0 * fz;
          this.T[id] = T0 + TGradX*fx*Nx + TGradY*fy*Ny + lapse;

          this.q[id] = clamp(q0 + qGradX*fx*Nx, 0, 0.03);
          this.cloud[id] = clamp(cloud0 * Math.exp(-3.0*fz), 0, 1);
          this.precip[id] = 0;
        }
      }
    }
  }

  _updateWind(t) {
    const { Nx, Ny, Nz, windCfg } = this;
    const [ub, vb, wb] = windCfg.base;
    const shearY = windCfg.shearY;
    const updraft = windCfg.updraft;
    const vort = windCfg.vort;

    for (let k=0;k<Nz;k++){
      for (let j=0;j<Ny;j++){
        for (let i=0;i<Nx;i++){
          const id = idx3(i,j,k,Nx,Ny);
          const fx = (i/(Nx-1)) - 0.5;
          const fy = (j/(Ny-1)) - 0.5;
          const fz = (k/(Nz-1));

          const shear = shearY * (fy * Ny);
          const omega = vort * Math.sin(2*Math.PI*(t/Math.max(1, this.solarPeriod)));
          const vx = -omega * fy;
          const vy =  omega * fx;

          const r2 = fx*fx + fy*fy;
          const up = updraft * Math.exp(-r2*8.0) * (0.3 + 0.7*Math.sin(2*Math.PI*(t/80)+0.2));
          const wd = up * (1.0 - 0.6*fz);

          this.u[id] = ub + shear + vx;
          this.v[id] = vb + vy;
          this.w[id] = wb + wd;
        }
      }
    }
  }

  _sampleTrilinear(field, x, y, z) {
    const { Nx, Ny, Nz } = this;
    x = clamp(x, 0, Nx-1.001);
    y = clamp(y, 0, Ny-1.001);
    z = clamp(z, 0, Nz-1.001);

    const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
    const x1 = Math.min(x0+1, Nx-1);
    const y1 = Math.min(y0+1, Ny-1);
    const z1 = Math.min(z0+1, Nz-1);
    const tx = x - x0, ty = y - y0, tz = z - z0;

    const c000 = field[idx3(x0,y0,z0,Nx,Ny)];
    const c100 = field[idx3(x1,y0,z0,Nx,Ny)];
    const c010 = field[idx3(x0,y1,z0,Nx,Ny)];
    const c110 = field[idx3(x1,y1,z0,Nx,Ny)];
    const c001 = field[idx3(x0,y0,z1,Nx,Ny)];
    const c101 = field[idx3(x1,y0,z1,Nx,Ny)];
    const c011 = field[idx3(x0,y1,z1,Nx,Ny)];
    const c111 = field[idx3(x1,y1,z1,Nx,Ny)];

    const c00 = c000*(1-tx)+c100*tx;
    const c10 = c010*(1-tx)+c110*tx;
    const c01 = c001*(1-tx)+c101*tx;
    const c11 = c011*(1-tx)+c111*tx;

    const c0 = c00*(1-ty)+c10*ty;
    const c1 = c01*(1-ty)+c11*ty;

    return c0*(1-tz)+c1*tz;
  }

  _advectScalar(src, dst, dt) {
    const { Nx, Ny, Nz } = this;
    for (let k=0;k<Nz;k++){
      for (let j=0;j<Ny;j++){
        for (let i=0;i<Nx;i++){
          const id = idx3(i,j,k,Nx,Ny);
          const ux = this.u[id], vy = this.v[id], wz = this.w[id];
          const x = i - dt*ux;
          const y = j - dt*vy;
          const z = k - dt*wz;
          dst[id] = this._sampleTrilinear(src, x, y, z);
        }
      }
    }
  }

  _diffuse(field, kappa, dt) {
    const { Nx, Ny, Nz } = this;
    const tmp = new Float32Array(field.length);
    const a = kappa * dt;

    const sample = (i,j,k) => field[idx3(clamp(i,0,Nx-1), clamp(j,0,Ny-1), clamp(k,0,Nz-1), Nx, Ny)];
    for (let k=0;k<Nz;k++){
      for (let j=0;j<Ny;j++){
        for (let i=0;i<Nx;i++){
          const id = idx3(i,j,k,Nx,Ny);
          const c = field[id];
          const lap = sample(i-1,j,k)+sample(i+1,j,k)+sample(i,j-1,k)+sample(i,j+1,k)+sample(i,j,k-1)+sample(i,j,k+1)-6*c;
          tmp[id] = c + a*lap;
        }
      }
    }
    field.set(tmp);
  }

  _computeDerived() {
    const decay = 0.92;
    for (let i=0;i<this.N;i++) this.precip[i] *= decay;
  }

  computeMaxWind() {
    let m = 0;
    for (let i=0;i<this.N;i++){
      const s = Math.hypot(this.u[i], this.v[i], this.w[i]);
      if (s > m) m = s;
    }
    return m;
  }

  step(dtOverride = null) {
    const dt = dtOverride ?? this.dt;
    this._updateWind(this.t);

    this._advectScalar(this.T, this.T2, dt);
    this._advectScalar(this.q, this.q2, dt);
    this._advectScalar(this.cloud, this.c2, dt);
    this.T.set(this.T2);
    this.q.set(this.q2);
    this.cloud.set(this.c2);

    if (this.kappa > 0) {
      this._diffuse(this.T, this.kappa, dt);
      this._diffuse(this.q, this.kappa, dt);
      this._diffuse(this.cloud, this.kappa, dt);
    }

    const { Nx, Ny, Nz } = this;
    const solar = Math.max(0, Math.sin((2*Math.PI*this.t/Math.max(1,this.solarPeriod)) + this.solarPhase));
    for (let k=0;k<Nz;k++){
      const nearSurfaceW = Math.exp(-k/3.0);
      for (let j=0;j<Ny;j++){
        for (let i=0;i<Nx;i++){
          const id = idx3(i,j,k,Nx,Ny);

          this.T[id] += dt * nearSurfaceW * (this.solarHeat*solar - this.nightCool*(1-solar));

          const Tc = this.T[id];
          const qs = qs_proxy(Tc);
          const RH = clamp(this.q[id] / (qs + 1e-9), 0, 1.5);

          if (RH > this.RH0) {
            const cond = this.alphaCondense * (RH - this.RH0) * dt;
            const dq = Math.min(this.q[id], cond*0.0025);
            this.q[id] = clamp(this.q[id] - dq, 0, 0.03);
            this.cloud[id] = clamp(this.cloud[id] + dq*180, 0, 1);
          }

          if (this.cloud[id] > this.C0) {
            const pr = this.betaPrecip * (this.cloud[id] - this.C0) * dt;
            this.cloud[id] = clamp(this.cloud[id] - pr*0.8, 0, 1);
            this.precip[id] = clamp(this.precip[id] + pr*1.2, 0, 1);
          }

          this.T[id] = clamp(safeNumber(this.T[id]), -40, 45);
          this.q[id] = clamp(safeNumber(this.q[id]), 0, 0.03);
          this.cloud[id] = clamp(safeNumber(this.cloud[id]), 0, 1);
          this.precip[id] = clamp(safeNumber(this.precip[id]), 0, 1);
        }
      }
    }

    this._computeDerived();
    this.t += dt;
    this.stepCount++;
  }

  inject(gridPos, type, radius, amount) {
    const { Nx, Ny, Nz } = this;
    const ri = Math.floor(radius);
    for (let kk=-ri; kk<=ri; kk++){
      for (let jj=-ri; jj<=ri; jj++){
        for (let ii=-ri; ii<=ri; ii++){
          const i = gridPos.i + ii, j = gridPos.j + jj, k = gridPos.k + kk;
          if (i<0||i>=Nx||j<0||j>=Ny||k<0||k>=Nz) continue;
          const r2 = ii*ii+jj*jj+kk*kk;
          if (r2 > ri*ri) continue;
          const w = Math.exp(-r2/(ri*ri+1e-6));
          const id = idx3(i,j,k,Nx,Ny);
          if (type === "heat") this.T[id] = clamp(this.T[id] + amount*4.0*w, -40, 45);
          if (type === "moist") this.q[id] = clamp(this.q[id] + amount*0.004*w, 0, 0.03);
        }
      }
    }
  }

  exportState() {
    return {
      meta: {
        t: this.t,
        grid: { Nx: this.Nx, Ny: this.Ny, Nz: this.Nz },
        scene: this.scene?.name ?? "custom"
      },
      fields: {
        T: Array.from(this.T),
        q: Array.from(this.q),
        cloud: Array.from(this.cloud),
        precip: Array.from(this.precip),
        u: Array.from(this.u),
        v: Array.from(this.v),
        w: Array.from(this.w)
      }
    };
  }

  RHAt(id) {
    const Tc = this.T[id];
    const qs = qs_proxy(Tc);
    return clamp(this.q[id] / (qs + 1e-9), 0, 1.5);
  }

  windSpeedAt(id) {
    return Math.hypot(this.u[id], this.v[id], this.w[id]);
  }
}
