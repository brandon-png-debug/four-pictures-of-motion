'use strict';
/* =============================================================================
   physics.js — numerical engines for four descriptions of a particle in 1-D

     1. ClassicalWave   – a classical field  u_tt = c² u_xx − κ V(x) u
     2. Ensemble        – many Newtonian particles sampled from the Wigner
                          distribution of the initial quantum state (Liouville)
     3. Schrodinger     – iħ ψ_t = −ħ²/2m ψ_xx + V ψ   (split-operator FFT)
     4. PathIntegral    – real-time Feynman path integral by time slicing:
                          ψ(x,t+ε) = ∫ dx' K_ε(x,x') ψ(x',t)  (direct sum over x')
        + sumOverPaths  – explicit "sum over histories" with e^{iS/ħ} phasors
        + PIMC          – imaginary-time path-integral Monte Carlo
        + lowEigenstates– exact reference states for the PIMC comparison
   ============================================================================= */

const Physics = (() => {

  // ---------------------------------------------------------------- grid ----
  function makeGrid(N, L) {
    const dx = L / N, dk = 2 * Math.PI / L;
    const x = new Float64Array(N), k = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      x[i] = -L / 2 + i * dx;
      k[i] = (i < N / 2 ? i : i - N) * dk;
    }
    return { N, L, dx, x, k };
  }

  // Smooth absorbing layer at both ends so outgoing waves do not wrap around
  // the periodic box. `frac` is the fraction of L used on each side.
  function makeMask(grid, frac) {
    const { N, x, L } = grid, W = frac * L, m = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const d = Math.abs(x[i]) - (L / 2 - W);
      m[i] = d > 0 ? Math.pow(Math.cos(0.5 * Math.PI * Math.min(d / W, 1)), 0.125) : 1;
    }
    return m;
  }

  // ------------------------------------------------------ hard-wall box ----
  // Infinite square well |x| < a (a snapped to a grid point). A finite wall
  // breaks split-operator and time-slicing schemes, which need VΔt/ħ ≪ 1, so
  // the walls are imposed exactly instead. A function with ψ = 0 at both walls
  // is continued outside the box as its odd, 2L-periodic extension (the method
  // of images); free evolution keeps that extension odd, so ψ stays 0 on the
  // walls. `image(i)` gives the signed box index that grid point i copies.
  const boxCells = (grid, aWanted) => Math.max(2, Math.min((grid.N >> 1) - 8, Math.round(aWanted / grid.dx)));
  function makeBox(grid, aWanted) {
    const { N, dx, x } = grid, half = N >> 1;
    const ka = boxCells(grid, aWanted);
    const a = ka * dx, i0 = half - ka, P2 = 4 * ka;
    const inside = new Uint8Array(N);
    for (let i = i0 + 1; i < i0 + 2 * ka; i++) inside[i] = 1;
    // +j: copy point j; −j: copy minus point j; 0: on a wall (ψ = 0)
    const image = i => {
      const y = (((i - i0) % P2) + P2) % P2;
      if (y === 0 || y === 2 * ka) return 0;
      return y < 2 * ka ? i0 + y : -(i0 + P2 - y);
    };
    return {
      a, inside, image, i0, ka, P2,
      restrict(re, im) {
        for (let i = 0; i < N; i++) if (!inside[i]) { re[i] = 0; im[i] = 0; }
      },
      // Bring a starting field smoothly to zero within `w` of each wall, so a
      // packet placed against a wall has no jump (a jump has infinite energy).
      soften(re, im, w = 0.5) {
        for (let i = 0; i < N; i++) {
          const d = a - Math.abs(x[i]);
          const f = d <= 0 ? 0 : d >= w ? 1 : Math.pow(Math.sin(0.5 * Math.PI * d / w), 2);
          re[i] *= f; if (im) im[i] *= f;
        }
      },
      // Exact free evolution e^{−iħk²Δt/2m} with ψ = 0 on the walls: Fourier
      // transform of the odd extension over one period 4·ka (a sine transform).
      freeStepper(hbar, m, dt) {
        const dft = makeDFT(P2), er = new Float64Array(P2), ei = new Float64Array(P2);
        const c = new Float64Array(P2), sn = new Float64Array(P2);
        for (let j = 0; j < P2; j++) {
          const k = 2 * Math.PI * (j <= P2 / 2 ? j : j - P2) / (P2 * dx), ph = -hbar * k * k * dt / (2 * m);
          c[j] = Math.cos(ph); sn[j] = Math.sin(ph);
        }
        return (re, im) => {
          for (let y = 0; y < P2; y++) {
            const s = image(i0 + y), j = Math.abs(s), g = Math.sign(s);
            er[y] = g * re[j]; ei[y] = g * im[j];
          }
          dft(er, ei, false);
          mulPhase(er, ei, c, sn);
          dft(er, ei, true);
          for (let y = 1; y < 2 * ka; y++) { re[i0 + y] = er[y]; im[i0 + y] = ei[y]; }
        };
      },
    };
  }

  // ---------------------------------------------------------- potentials ----
  // s = strength parameter; range = [min, max, step]
  // Particle in a box: V = 0 for |x| < L/2. The quantum solvers and the string
  // use exact hard walls (see makeBox); the ensemble bounces elastically. The
  // finite wall below is only for drawing and for the sum-over-paths action.
  const BOX_V0 = 150, BOX_W = 0.1;
  const POTENTIALS = {
    free: {
      name: 'Free particle', sLabel: '—', range: [0, 0, 0.1],
      V: () => 0, dV: () => 0, d2V: () => 0,
    },
    harmonic: {
      name: 'Harmonic oscillator', sLabel: 'ω', range: [0.1, 2, 0.05],
      V: (x, s) => 0.5 * s * s * x * x,
      dV: (x, s) => s * s * x,
      d2V: (x, s) => s * s,
    },
    barrier: {
      name: 'Gaussian barrier', sLabel: 'V₀', range: [0, 10, 0.1],
      V: (x, s) => s * Math.exp(-2 * x * x),
      dV: (x, s) => -4 * s * x * Math.exp(-2 * x * x),
      d2V: (x, s) => s * (16 * x * x - 4) * Math.exp(-2 * x * x),
    },
    doublewell: {
      name: 'Double well', sLabel: 'V₀', range: [0, 6, 0.1],
      V: (x, s) => { const u = x * x / 9 - 1; return s * u * u; },
      dV: (x, s) => (4 * s * x / 9) * (x * x / 9 - 1),
      d2V: (x, s) => (4 * s / 9) * (x * x / 3 - 1),
    },
    box: {
      name: 'Particle in a box', sLabel: 'width L', range: [4, 28, 0.5],
      wall: s => s / 2,
      V: (x, s) => { const d = Math.abs(x) - s / 2; return d <= 0 ? 0 : BOX_V0 * Math.min(1, d / BOX_W); },
      dV: (x, s) => { const d = Math.abs(x) - s / 2; return d > 0 && d < BOX_W ? Math.sign(x) * BOX_V0 / BOX_W : 0; },
      d2V: () => 0,
    },
  };

  // Confining potentials for the imaginary-time (thermal) comparison.
  const PIMC_POTENTIALS = {
    harmonic: {
      name: 'Harmonic  ½x²',
      V: x => 0.5 * x * x, dV: x => x,
    },
    anharmonic: {
      name: 'Anharmonic  ½x² + 0.1x⁴',
      V: x => 0.5 * x * x + 0.1 * x * x * x * x, dV: x => x + 0.4 * x * x * x,
    },
    doublewell: {
      name: 'Double well  2((x/1.5)² − 1)²',
      V: x => { const u = x * x / 2.25 - 1; return 2 * u * u; },
      dV: x => 8 * x * (x * x / 2.25 - 1) / 2.25,
    },
  };

  // ----------------------------------------------------------------- FFT ----
  // In-place iterative radix-2 FFT. inverse=true includes the 1/N factor.
  function fft(re, im, inverse) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inverse ? 2 : -2) * Math.PI / len;
      const wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let j = 0; j < half; j++) {
          const a = i + j, b = a + half;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }

  // DFT of any length n (Bluestein: a chirp convolution done with radix-2
  // FFTs). Returns f(re, im, inverse) acting in place; inverse includes 1/n.
  function makeDFT(n) {
    if ((n & (n - 1)) === 0) return (re, im, inv) => fft(re, im, inv);
    let M = 1;
    while (M < 2 * n - 1) M <<= 1;
    const wr = new Float64Array(n), wi = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      const ang = Math.PI * ((j * j) % (2 * n)) / n;   // w_j = e^{−iπj²/n}
      wr[j] = Math.cos(ang); wi[j] = -Math.sin(ang);
    }
    const br = new Float64Array(M), bi = new Float64Array(M);
    for (let j = 0; j < n; j++) {
      br[j] = wr[j]; bi[j] = -wi[j];
      if (j) { br[M - j] = wr[j]; bi[M - j] = -wi[j]; }
    }
    fft(br, bi, false);
    const ar = new Float64Array(M), ai = new Float64Array(M);
    return (re, im, inv) => {
      const sg = inv ? -1 : 1;   // inverse = conj ∘ forward ∘ conj, / n
      ar.fill(0); ai.fill(0);
      for (let j = 0; j < n; j++) {
        const xr = re[j], xi = sg * im[j];
        ar[j] = xr * wr[j] - xi * wi[j]; ai[j] = xr * wi[j] + xi * wr[j];
      }
      fft(ar, ai, false);
      for (let j = 0; j < M; j++) {
        const xr = ar[j], xi = ai[j];
        ar[j] = xr * br[j] - xi * bi[j]; ai[j] = xr * bi[j] + xi * br[j];
      }
      fft(ar, ai, true);
      const sc = inv ? 1 / n : 1;
      for (let k = 0; k < n; k++) {
        const xr = ar[k] * wr[k] - ai[k] * wi[k], xi = ar[k] * wi[k] + ai[k] * wr[k];
        re[k] = sc * xr; im[k] = sc * sg * xi;
      }
    };
  }

  function mulPhase(re, im, c, s) {
    for (let i = 0; i < re.length; i++) {
      const a = re[i], b = im[i];
      re[i] = a * c[i] - b * s[i];
      im[i] = a * s[i] + b * c[i];
    }
  }

  function gauss() {
    let u = 0;
    while (u === 0) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  }

  // Minimum-uncertainty Gaussian: Δx = σ, Δp = ħ/(2σ), centred at (x0, p0).
  function gaussianPacket(grid, x0, p0, sigma, hbar) {
    const { N, x } = grid, re = new Float64Array(N), im = new Float64Array(N);
    const A = Math.pow(2 * Math.PI * sigma * sigma, -0.25);
    for (let i = 0; i < N; i++) {
      const d = x[i] - x0, env = A * Math.exp(-d * d / (4 * sigma * sigma)), ph = p0 * d / hbar;
      re[i] = env * Math.cos(ph);
      im[i] = env * Math.sin(ph);
    }
    return { re, im };
  }

  // ⟨x⟩, Δx, ⟨p⟩, Δp, ⟨E⟩ and norm of a wavefunction on the grid.
  const scratch = new Map();
  function quantumObservables(grid, re, im, Vx, hbar, m) {
    const { N, x, k, dx } = grid;
    let n = 0, sx = 0, sxx = 0, sV = 0;
    for (let i = 0; i < N; i++) {
      const r = re[i] * re[i] + im[i] * im[i];
      n += r; sx += r * x[i]; sxx += r * x[i] * x[i]; sV += r * Vx[i];
    }
    if (n * dx < 1e-8) return { norm: n * dx, x: NaN, dx: NaN, p: NaN, dp: NaN, E: NaN };
    if (!scratch.has(N)) scratch.set(N, [new Float64Array(N), new Float64Array(N)]);
    const [fr, fi] = scratch.get(N);
    fr.set(re); fi.set(im);
    fft(fr, fi, false);
    let nk = 0, sp = 0, spp = 0;
    for (let i = 0; i < N; i++) {
      const r = fr[i] * fr[i] + fi[i] * fi[i], p = hbar * k[i];
      nk += r; sp += r * p; spp += r * p * p;
    }
    const mx = sx / n, mp = sp / nk;
    return {
      norm: n * dx,
      x: mx, dx: Math.sqrt(Math.max(0, sxx / n - mx * mx)),
      p: mp, dp: Math.sqrt(Math.max(0, spp / nk - mp * mp)),
      E: spp / nk / (2 * m) + sV / n,
    };
  }

  function density(re, im, out) {
    for (let i = 0; i < re.length; i++) out[i] = re[i] * re[i] + im[i] * im[i];
    return out;
  }

  // ======================================================= 1. Classical wave
  // u_tt = c² u_xx − κ V(x) u − γ(x) u_t   (Klein–Gordon-type string; γ only in
  // the absorbing layers). Initial data: the real part of the quantum packet,
  // launched as a travelling wave in the direction of p0.
  class ClassicalWave {
    constructor(grid, Vx, c, kappa, x0, p0, sigma, hbar, dt, absorbFrac, box = null) {
      const { N, x, dx, L } = grid;
      this.g = grid; this.c = c; this.box = box;
      this.u = new Float64Array(N); this.v = new Float64Array(N);
      this.kV = new Float64Array(N); this.gam = new Float64Array(N);
      this.e = new Float64Array(N); this.out = new Float64Array(N);
      this.k0 = Math.abs(p0) / hbar;
      const k0 = p0 / hbar, dir = Math.sign(p0), W = absorbFrac * L;
      let kVmax = 0;
      for (let i = 0; i < N; i++) {
        const d = x[i] - x0, env = Math.exp(-d * d / (4 * sigma * sigma));
        const envp = -d / (2 * sigma * sigma) * env;
        const ux = envp * Math.cos(k0 * d) - env * k0 * Math.sin(k0 * d);
        this.u[i] = env * Math.cos(k0 * d);
        this.v[i] = -dir * c * ux;
        this.kV[i] = kappa * Vx[i];
        kVmax = Math.max(kVmax, this.kV[i]);
        const a = Math.abs(x[i]) - (L / 2 - W);
        this.gam[i] = a > 0 ? 30 * (a / W) * (a / W) : 0;
      }
      this.u[0] = this.u[N - 1] = this.v[0] = this.v[N - 1] = 0;
      if (box) { box.soften(this.u, this.v); kVmax = 0; }
      this.nsub = Math.max(1, Math.ceil(c * dt / (0.4 * dx)), Math.ceil(Math.sqrt(kVmax) * dt / 0.3));
      this.h = dt / this.nsub;
      this.E0 = this.energy();
    }
    step() {
      const { u, v, kV, gam, h, c } = this, N = u.length, dx = this.g.dx;
      const c2 = c * c / (dx * dx);
      for (let s = 0; s < this.nsub; s++) {
        for (let i = 1; i < N - 1; i++) {
          const a = c2 * (u[i + 1] - 2 * u[i] + u[i - 1]) - kV[i] * u[i];
          v[i] = (v[i] + h * a) / (1 + h * gam[i]);
        }
        for (let i = 1; i < N - 1; i++) u[i] += h * v[i];
        if (this.box) this.box.restrict(u, v);   // string clamped at the walls
      }
    }
    energyDensity() {
      const { u, v, kV, e, c } = this, N = u.length, dx = this.g.dx;
      e[0] = e[N - 1] = 0;
      for (let i = 1; i < N - 1; i++) {
        const ux = (u[i + 1] - u[i - 1]) / (2 * dx);
        e[i] = 0.5 * (v[i] * v[i] + c * c * ux * ux + kV[i] * u[i] * u[i]);
      }
      return e;
    }
    energy() {
      const e = this.energyDensity();
      let s = 0;
      for (let i = 0; i < e.length; i++) s += e[i];
      return s * this.g.dx;
    }
    // Cycle-averaged energy density, normalised so that ∫ = E(t)/E(0).
    density() {
      const e = this.energyDensity(), out = this.out, N = e.length, dx = this.g.dx;
      const w = this.k0 > 0.05 ? Math.min(101, Math.max(1, Math.round(Math.PI / (this.k0 * dx)))) : 1;
      const h = w >> 1, norm = 1 / (this.E0 || 1);
      let acc = 0;
      for (let i = 0; i < Math.min(h, N); i++) acc += e[i];
      for (let i = 0; i < N; i++) {
        if (i + h < N) acc += e[i + h];
        if (i - h - 1 >= 0) acc -= e[i - h - 1];
        const cnt = Math.min(N - 1, i + h) - Math.max(0, i - h) + 1;
        out[i] = acc / cnt * norm;
      }
      return out;
    }
    observables() {
      const e = this.energyDensity(), x = this.g.x;
      let n = 0, sx = 0, sxx = 0;
      for (let i = 0; i < e.length; i++) { n += e[i]; sx += e[i] * x[i]; sxx += e[i] * x[i] * x[i]; }
      const mx = sx / n;
      return {
        norm: n * this.g.dx / this.E0, x: mx,
        dx: Math.sqrt(Math.max(0, sxx / n - mx * mx)), p: NaN, dp: NaN, E: NaN,
      };
    }
  }

  // ==================================================== 2. Classical ensemble
  // Initial points drawn from the Wigner function of the Gaussian packet
  // (Gaussian in x with σ, in p with ħ/2σ); each evolves by Newton's law
  // (velocity Verlet). Particles that reach the absorbing layer are removed.
  class Ensemble {
    // wall: optional hard-wall half-width (elastic reflection at |x| = wall)
    constructor(n, x0, p0, sigma, hbar, m, V, dV, L, absorbFrac, wall = Infinity) {
      this.n = n; this.m = m; this.V = V; this.dV = dV; this.wall = wall;
      this.x = new Float64Array(n); this.p = new Float64Array(n);
      this.F = new Float64Array(n); this.alive = new Uint8Array(n);
      this.bound = L / 2 - 0.5 * absorbFrac * L;
      const sp = hbar / (2 * sigma);
      for (let i = 0; i < n; i++) {
        this.x[i] = x0 + sigma * gauss();
        while (Math.abs(this.x[i]) > wall) this.x[i] = Math.sign(this.x[i]) * 2 * wall - this.x[i];
        this.p[i] = p0 + sp * gauss();
        this.F[i] = -dV(this.x[i]);
        this.alive[i] = 1;
      }
    }
    step(dt) {
      const { x, p, F, alive, m, dV, bound, wall } = this;
      for (let i = 0; i < this.n; i++) {
        if (!alive[i]) continue;
        p[i] += 0.5 * dt * F[i];
        x[i] += dt * p[i] / m;
        // elastic bounce (loop in case of several reflections per step)
        while (Math.abs(x[i]) > wall) { x[i] = Math.sign(x[i]) * 2 * wall - x[i]; p[i] = -p[i]; }
        F[i] = -dV(x[i]);
        p[i] += 0.5 * dt * F[i];
        if (Math.abs(x[i]) > bound) alive[i] = 0;
      }
    }
    // Histogram density on nb bins over [a, b]; normalised by the initial count.
    histogram(a, b, nb) {
      const h = new Float64Array(nb), bw = (b - a) / nb;
      for (let i = 0; i < this.n; i++) {
        if (!this.alive[i]) continue;
        const j = Math.floor((this.x[i] - a) / bw);
        if (j >= 0 && j < nb) h[j]++;
      }
      for (let j = 0; j < nb; j++) h[j] /= this.n * bw;
      return h;
    }
    observables() {
      let n = 0, sx = 0, sxx = 0, sp = 0, spp = 0, sE = 0;
      for (let i = 0; i < this.n; i++) {
        if (!this.alive[i]) continue;
        const x = this.x[i], p = this.p[i];
        n++; sx += x; sxx += x * x; sp += p; spp += p * p;
        sE += p * p / (2 * this.m) + this.V(x);
      }
      if (!n) return { norm: 0, x: NaN, dx: NaN, p: NaN, dp: NaN, E: NaN };
      const mx = sx / n, mp = sp / n;
      return {
        norm: n / this.n, x: mx, dx: Math.sqrt(Math.max(0, sxx / n - mx * mx)),
        p: mp, dp: Math.sqrt(Math.max(0, spp / n - mp * mp)), E: sE / n,
      };
    }
  }

  // ================================================= 3. Schrödinger equation
  // Strang split-operator:  ψ ← e^{−iVΔt/2ħ} F⁻¹ e^{−iħk²Δt/2m} F e^{−iVΔt/2ħ} ψ
  class Schrodinger {
    constructor(grid, Vx, hbar, m, dt, mask, box = null) {
      const N = grid.N;
      this.g = grid; this.mask = mask; this.box = box;
      this.free = box ? box.freeStepper(hbar, m, dt) : null; this.Vx = Vx; this.hbar = hbar; this.m = m;
      this.re = new Float64Array(N); this.im = new Float64Array(N);
      this.rho = new Float64Array(N);
      this.vc = new Float64Array(N); this.vs = new Float64Array(N);
      this.kc = new Float64Array(N); this.ks = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const pv = -Vx[i] * dt / (2 * hbar), pk = -hbar * grid.k[i] * grid.k[i] * dt / (2 * m);
        this.vc[i] = Math.cos(pv); this.vs[i] = Math.sin(pv);
        this.kc[i] = Math.cos(pk); this.ks[i] = Math.sin(pk);
      }
    }
    load(re, im) {
      this.re.set(re); this.im.set(im);
      if (this.box) this.box.restrict(this.re, this.im);
    }
    step() {
      const { re, im, mask } = this;
      mulPhase(re, im, this.vc, this.vs);
      if (this.free) this.free(re, im);   // hard walls: exact sine-series step
      else {
        fft(re, im, false);
        mulPhase(re, im, this.kc, this.ks);
        fft(re, im, true);
      }
      mulPhase(re, im, this.vc, this.vs);
      for (let i = 0; i < re.length; i++) { re[i] *= mask[i]; im[i] *= mask[i]; }
    }
    density() { return density(this.re, this.im, this.rho); }
    observables() { return quantumObservables(this.g, this.re, this.im, this.Vx, this.hbar, this.m); }
  }

  // =============================================== 4. Feynman path integral
  // Time slicing of  K(x_b,t_b; x_a,t_a) = ∫ Dx e^{iS[x]/ħ}.  Each slice of
  // length ε propagates by the short-time kernel
  //   K_ε(x,x') = √(m / 2πiħε) · exp[i m (x−x')² / 2ħε] · e^{−iε(V(x)+V(x'))/2ħ}
  // evaluated as an explicit sum over every intermediate point x' (no FFT).
  // The chirp oscillates faster than the grid can resolve beyond
  // |x−x'| = πħε/(mΔx), so the kernel is smoothly windowed there.
  class PathIntegral {
    constructor(grid, Vx, hbar, m, epsWanted, dt, mask, box = null) {
      const { N, dx } = grid;
      this.g = grid; this.box = box; this.Vx = Vx; this.hbar = hbar; this.m = m;
      const epsMin = 64 * m * dx * dx / (0.95 * Math.PI * hbar);
      this.every = Math.max(1, Math.ceil(Math.max(epsWanted, epsMin) / dt - 1e-9));
      const eps = this.eps = this.every * dt;
      const M = this.M = Math.min(Math.floor(0.95 * Math.PI * hbar * eps / (m * dx * dx)), (N >> 1) - 1);
      this.Kre = new Float64Array(2 * M + 1); this.Kim = new Float64Array(2 * M + 1);
      const pref = Math.sqrt(m / (2 * Math.PI * hbar * eps)) * dx;
      for (let j = -M; j <= M; j++) {
        const X = j * dx, r = Math.abs(j) / M;
        const w = r < 0.5 ? 1 : Math.pow(Math.cos(Math.PI * (r - 0.5)), 2);
        const ph = m * X * X / (2 * hbar * eps) - Math.PI / 4;  // 1/√i = e^{−iπ/4}
        this.Kre[j + M] = pref * w * Math.cos(ph);
        this.Kim[j + M] = pref * w * Math.sin(ph);
      }
      if (box) {
        // Hard walls. The windowed chirp above amplifies a narrow band of
        // wavelengths by ~0.5 % per slice; open potentials shed that into the
        // absorbers, but a closed box would keep it and blow up. Inside the box
        // V = 0, so the free kernel is used on the ring of one image period
        // (4·ka points), where it is exactly e^{−iħk²ε/2m} in Fourier space.
        // Its images then give the box kernel
        //   K_box(x, x′) = Σ_n [K(x − x′ + 2nL) − K(x + x′ − 2x_wall + 2nL)],
        // applied as a direct sum over every intermediate point x′ in the box.
        const { P2 } = box, dft = makeDFT(P2);
        const cr = new Float64Array(P2), ci = new Float64Array(P2);
        for (let j = 0; j < P2; j++) {
          const k = 2 * Math.PI * (j <= P2 / 2 ? j : j - P2) / (P2 * dx), ph = -hbar * k * k * eps / (2 * m);
          cr[j] = Math.cos(ph); ci[j] = Math.sin(ph);
        }
        dft(cr, ci, true);
        // doubled so that K[(y − z) + P2] needs no modulo
        this.cr = new Float64Array(2 * P2); this.ci = new Float64Array(2 * P2);
        this.cr.set(cr); this.cr.set(cr, P2); this.ci.set(ci); this.ci.set(ci, P2);
        this.nIn = 2 * box.ka - 1;
        this.tr = new Float64Array(this.nIn + 1); this.ti = new Float64Array(this.nIn + 1);
      }
      this.vc = new Float64Array(N); this.vs = new Float64Array(N);
      this.maskP = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const pv = -Vx[i] * eps / (2 * hbar);
        this.vc[i] = Math.cos(pv); this.vs[i] = Math.sin(pv);
        this.maskP[i] = Math.pow(mask[i], this.every);
      }
      this.re = new Float64Array(N); this.im = new Float64Array(N);
      this.rho = new Float64Array(N);
      this.er = new Float64Array(N + 2 * M); this.ei = new Float64Array(N + 2 * M);
      this.counter = 0; this.slices = 0;
    }
    load(re, im) {
      this.re.set(re); this.im.set(im); this.counter = 0; this.slices = 0;
      if (this.box) this.box.restrict(this.re, this.im);
    }
    get time() { return this.slices * this.eps; }
    // Called once per simulation step dt; applies a slice every `every` steps.
    tick() {
      if (++this.counter >= this.every) { this.counter = 0; this.slice(); }
    }
    slice() {
      const { re, im, er, ei, Kre, Kim, M, box } = this, N = re.length;
      mulPhase(re, im, this.vc, this.vs);
      if (box) { this.boxSlice(); return; }
      // periodic extension: er[q] = φ[(q − M) mod N]
      for (let q = 0; q < N + 2 * M; q++) {
        const s = ((q - M) % N + N) % N;
        er[q] = re[s]; ei[q] = im[s];
      }
      const K = 2 * M;
      for (let i = 0; i < N; i++) {
        let ar = 0, ai = 0;
        const base = i + K;
        for (let jj = 0; jj <= K; jj++) {
          const pr = er[base - jj], pi = ei[base - jj], kr = Kre[jj], ki = Kim[jj];
          ar += kr * pr - ki * pi;
          ai += kr * pi + ki * pr;
        }
        re[i] = ar; im[i] = ai;
      }
      mulPhase(re, im, this.vc, this.vs);
      for (let i = 0; i < N; i++) { re[i] *= this.maskP[i]; im[i] *= this.maskP[i]; }
      this.slices++;
    }
    // ψ(x_y) ← Σ_z K_box(x_y, x_z) ψ(x_z) over the interior points z of the box
    boxSlice() {
      const { re, im, cr, ci, tr, ti, nIn } = this, { i0, P2 } = this.box;
      for (let z = 1; z <= nIn; z++) { tr[z] = re[i0 + z]; ti[z] = im[i0 + z]; }
      for (let y = 1; y <= nIn; y++) {
        let ar = 0, ai = 0;
        for (let z = 1; z <= nIn; z++) {
          const d1 = y - z + P2, d2 = y + z;   // direct path, path reflected off a wall
          const kr = cr[d1] - cr[d2], ki = ci[d1] - ci[d2], pr = tr[z], pi = ti[z];
          ar += kr * pr - ki * pi;
          ai += kr * pi + ki * pr;
        }
        re[i0 + y] = ar; im[i0 + y] = ai;
      }
      mulPhase(re, im, this.vc, this.vs);
      this.slices++;
    }
    density() { return density(this.re, this.im, this.rho); }
    observables() { return quantumObservables(this.g, this.re, this.im, this.Vx, this.hbar, this.m); }
  }

  // ---------------------------------------------- explicit sum over paths ----
  // Discretised action S = Σ [ m(x_{j+1}−x_j)²/2ε − ε(V_j + V_{j+1})/2 ].
  // Finds the classical (stationary-action) path by Newton's method, then
  // samples random paths around it and returns each path's phase e^{iS/ħ}.
  function sumOverPaths({ V, dV, d2V, xa, xb, T, hbar, m, nPaths, amp, nSlices = 64, nModes = 10 }) {
    const ns = nSlices, eps = T / ns;
    const action = xs => {
      let S = 0;
      for (let j = 0; j < ns; j++) {
        const d = xs[j + 1] - xs[j];
        S += m * d * d / (2 * eps) - 0.5 * eps * (V(xs[j]) + V(xs[j + 1]));
      }
      return S;
    };
    const line = new Float64Array(ns + 1);
    for (let j = 0; j <= ns; j++) line[j] = xa + (xb - xa) * j / ns;

    // Newton iteration on ∂S/∂x_j = 0 (tridiagonal Hessian, Thomas algorithm)
    let cl = Float64Array.from(line), converged = false;
    const n = ns - 1, g = new Float64Array(n), d = new Float64Array(n);
    const cp = new Float64Array(n), dp = new Float64Array(n), off = -m / eps;
    for (let it = 0; it < 50; it++) {
      for (let j = 1; j < ns; j++) {
        g[j - 1] = m * (2 * cl[j] - cl[j - 1] - cl[j + 1]) / eps - eps * dV(cl[j]);
        d[j - 1] = 2 * m / eps - eps * d2V(cl[j]);
      }
      cp[0] = off / d[0]; dp[0] = g[0] / d[0];
      for (let i = 1; i < n; i++) {
        const den = d[i] - off * cp[i - 1];
        cp[i] = off / den; dp[i] = (g[i] - off * dp[i - 1]) / den;
      }
      let maxStep = 0;
      for (let i = n - 1; i >= 0; i--) {
        if (i < n - 1) dp[i] -= cp[i] * dp[i + 1];
        cl[i + 1] -= dp[i];
        maxStep = Math.max(maxStep, Math.abs(dp[i]));
      }
      if (!cl.every(Number.isFinite) || cl.some(v => Math.abs(v) > 50)) break;
      if (maxStep < 1e-10) { converged = true; break; }
    }
    if (!converged) cl = line;
    const Scl = action(cl);

    const paths = [{ xs: cl, S: Scl, dev: 0 }];
    for (let p = 1; p < nPaths; p++) {
      const a = [];
      let dev = 0;
      for (let k = 1; k <= nModes; k++) { const c = amp * gauss() / k; a.push(c); dev += c * c; }
      const xs = new Float64Array(ns + 1);
      for (let j = 0; j <= ns; j++) {
        let s = cl[j];
        for (let k = 1; k <= nModes; k++) s += a[k - 1] * Math.sin(k * Math.PI * j / ns);
        xs[j] = s;
      }
      paths.push({ xs, S: action(xs), dev: Math.sqrt(dev) });
    }
    paths.sort((u, v) => u.dev - v.dev);
    let sr = 0, si = 0;
    for (const p of paths) {
      p.phase = (p.S - Scl) / hbar;   // measured relative to the classical path
      sr += Math.cos(p.phase) / nPaths; si += Math.sin(p.phase) / nPaths;
    }
    return { cl, Scl, eps, converged, paths, sumRe: sr, sumIm: si };
  }

  // ----------------------------------- reference eigenstates (imaginary time) --
  // Lowest nStates eigenstates by imaginary-time split-operator propagation
  // with Gram–Schmidt orthogonalisation against the states already found.
  function lowEigenstates(V, hbar, m, nStates, N = 256, L = 16) {
    const grid = makeGrid(N, L), { x, k, dx } = grid;
    const tau = 0.02, steps = 1500;
    const kf = k.map(q => Math.exp(-hbar * q * q * tau / (2 * m)));
    const Vx = x.map(V);
    const vf = Vx.map(v => Math.exp(-v * tau / (2 * hbar)));
    const states = [], energies = [];
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let n = 0; n < nStates; n++) {
      for (let i = 0; i < N; i++) { re[i] = Math.pow(x[i], n) * Math.exp(-x[i] * x[i] / 2); im[i] = 0; }
      for (let s = 0; s < steps; s++) {
        for (let i = 0; i < N; i++) { re[i] *= vf[i]; im[i] = 0; }
        fft(re, im, false);
        for (let i = 0; i < N; i++) { re[i] *= kf[i]; im[i] *= kf[i]; }
        fft(re, im, true);
        for (let i = 0; i < N; i++) { re[i] *= vf[i]; im[i] = 0; }
        for (const phi of states) {
          let c = 0;
          for (let i = 0; i < N; i++) c += re[i] * phi[i];
          c *= dx;
          for (let i = 0; i < N; i++) re[i] -= c * phi[i];
        }
        let nrm = 0;
        for (let i = 0; i < N; i++) nrm += re[i] * re[i];
        nrm = Math.sqrt(nrm * dx);
        for (let i = 0; i < N; i++) re[i] /= nrm;
      }
      states.push(Float64Array.from(re));
      energies.push(quantumObservables(grid, re, im, Vx, hbar, m).E);
    }
    return { grid, Vx, states, energies };
  }

  // ------------------------------------- imaginary-time path-integral MC ----
  // e^{−βH} = (e^{−Δτ H/ħ})^P with Δτ = ħβ/P. A closed path (ring polymer)
  // x_0 … x_{P−1} has positive weight exp(−S_E/ħ),
  //   S_E/ħ = Σ [ m(x_{j+1} − x_j)² / 2ħΔτ + (β/P) V(x_j) ],
  // sampled with Metropolis bead moves plus whole-path translations.
  class PIMC {
    constructor(V, dV, hbar, m, beta, P, xr, nb) {
      this.V = V; this.dV = dV; this.P = P; this.beta = beta;
      const dtau = hbar * beta / P;
      this.cK = m / (2 * hbar * dtau); this.cV = beta / P;
      this.x = new Float64Array(P);
      this.stepSize = Math.sqrt(hbar * dtau / m);
      this.shift = 0.5;
      this.xr = xr; this.nb = nb; this.hist = new Float64Array(nb);
      this.samples = 0; this.sweeps = 0; this.burn = 300;
      this.acc = 0; this.tries = 0; this.accRate = 0;
      this.eSum = 0; this.eSamples = 0;
    }
    sweep() {
      const { x, P, cK, cV, V } = this;
      for (let j = 0; j < P; j++) {
        const jl = j === 0 ? P - 1 : j - 1, jr = j === P - 1 ? 0 : j + 1;
        const xo = x[j], xn = xo + this.stepSize * (2 * Math.random() - 1);
        const l0 = xo - x[jl], r0 = x[jr] - xo, l1 = xn - x[jl], r1 = x[jr] - xn;
        const dS = cK * (l1 * l1 + r1 * r1 - l0 * l0 - r0 * r0) + cV * (V(xn) - V(xo));
        this.tries++;
        if (dS <= 0 || Math.random() < Math.exp(-dS)) { x[j] = xn; this.acc++; }
      }
      const d = this.shift * (2 * Math.random() - 1);
      let dS = 0;
      for (let j = 0; j < P; j++) dS += V(x[j] + d) - V(x[j]);
      dS *= cV;
      if (dS <= 0 || Math.random() < Math.exp(-dS)) for (let j = 0; j < P; j++) x[j] += d;

      this.sweeps++;
      if (this.sweeps % 50 === 0) {
        this.accRate = this.acc / this.tries;
        if (this.sweeps <= this.burn) this.stepSize *= this.accRate > 0.5 ? 1.15 : 0.87;
        this.acc = this.tries = 0;
      }
      if (this.sweeps > this.burn) {
        const [a, b] = this.xr, bw = (b - a) / this.nb;
        let e = 0;
        for (let j = 0; j < P; j++) {
          const k = Math.floor((x[j] - a) / bw);
          if (k >= 0 && k < this.nb) this.hist[k]++;
          e += V(x[j]) + 0.5 * x[j] * this.dV(x[j]);   // virial energy estimator
        }
        this.samples += P;
        this.eSum += e / P; this.eSamples++;
      }
    }
    density() {
      const bw = (this.xr[1] - this.xr[0]) / this.nb;
      return this.hist.map(h => this.samples ? h / (this.samples * bw) : 0);
    }
    energy() { return this.eSamples ? this.eSum / this.eSamples : NaN; }
  }

  return {
    makeGrid, makeMask, makeBox, POTENTIALS, PIMC_POTENTIALS, fft, gaussianPacket,
    quantumObservables, ClassicalWave, Ensemble, Schrodinger, PathIntegral,
    sumOverPaths, lowEigenstates, PIMC,
    boxHalfWidth: (grid, a) => boxCells(grid, a) * grid.dx,
  };
})();
