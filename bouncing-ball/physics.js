'use strict';
/* =============================================================================
   physics.js — the perfectly elastic bouncing ball (stage 1: one classical ball)

   A ball of mass m falls under gravity g onto a rigid floor at x = 0:
       V(x) = m g x   for x > 0,     V = ∞ for x < 0   (perfectly elastic floor)
   Newton:  ẋ = p/m,  ṗ = −m g,  and at x = 0 the momentum flips, p → −p.

   Three ways to advance it by a step Δt (each keeps its own state):
     exact   – event-driven: free flight is solved exactly, and the step is split
               at the instant of impact (found from the quadratic), so the bounce
               happens at exactly the right time. Exact up to round-off.
     verlet  – velocity Verlet, then reflect (x → −x, p → −p) if the ball ended
               below the floor. Exact in free flight (constant force), but the
               bounce is only resolved to within a step.
     euler   – explicit Euler, then the same reflection. Gains energy every step.

   This file has no DOM access, so later stages (ensembles, waves, quantum
   bouncer, path integrals) can reuse it.
   ============================================================================= */

const Bounce = (() => {

  // Exact motion from height h0 with upward velocity v0 (m = 1 units).
  // First impact at t1, then period T with launch speed vImp after each bounce.
  function orbit(h0, v0, g) {
    const vImp = Math.sqrt(v0 * v0 + 2 * g * h0);
    const t1 = (v0 + vImp) / g;
    const T = 2 * vImp / g;
    const H = vImp * vImp / (2 * g);            // apex height (every flight)
    return { h0, v0, g, vImp, t1, T, H };
  }

  function exactAt(o, t) {
    if (t < o.t1) return { x: o.h0 + o.v0 * t - 0.5 * o.g * t * t, v: o.v0 - o.g * t, bounces: 0 };
    const s = t - o.t1, n = Math.floor(s / o.T), tau = s - n * o.T;
    return { x: o.vImp * tau - 0.5 * o.g * tau * tau, v: o.vImp - o.g * tau, bounces: n + 1 };
  }

  // Time-averaged (classical) probability density of height for apex H:
  //   ρ(x) = 1 / (2 √(H (H − x))),  0 ≤ x < H.   (∫ρ dx = 1)
  function classicalDensity(x, H) {
    return x >= 0 && x < H ? 1 / (2 * Math.sqrt(H * (H - x))) : 0;
  }

  // ------------------------------------------------------------ integrators --
  // Each takes a state {x, v, t, bounces, bounceTimes} and a step dt. Returns
  // nothing; it mutates the state and pushes the time of every bounce.
  const STEPPERS = {
    exact(s, dt, g) {
      let r = dt;
      for (let guard = 0; guard < 1000 && r > 0; guard++) {
        const xEnd = s.x + s.v * r - 0.5 * g * r * r;
        if (xEnd >= 0) { s.x = xEnd; s.v -= g * r; s.t += r; return; }
        // time to reach the floor: x + vτ − gτ²/2 = 0 (positive root)
        const tau = (s.v + Math.sqrt(Math.max(0, s.v * s.v + 2 * g * s.x))) / g;
        s.t += tau; r -= tau;
        s.x = 0; s.v = -(s.v - g * tau);                 // elastic: velocity reverses
        s.bounces++; s.bounceTimes.push(s.t);
      }
    },
    verlet(s, dt, g) {
      s.v -= 0.5 * g * dt;
      s.x += s.v * dt;
      if (s.x < 0) { s.x = -s.x; s.v = -s.v; s.bounces++; s.bounceTimes.push(s.t + dt); }
      s.v -= 0.5 * g * dt;
      s.t += dt;
    },
    euler(s, dt, g) {
      const v = s.v;
      s.v -= g * dt;
      s.x += v * dt;
      if (s.x < 0) { s.x = -s.x; s.v = -s.v; s.bounces++; s.bounceTimes.push(s.t + dt); }
      s.t += dt;
    },
  };

  // One ball advanced by one method, with the bookkeeping the plots need.
  class Ball {
    constructor(method, h0, v0, g, histMax, nBins) {
      this.method = method; this.g = g;
      this.s = { x: h0, v: v0, t: 0, bounces: 0, bounceTimes: [] };
      this.E0 = this.energy();
      this.flightMax = h0; this.lastApex = NaN;    // apex of the last completed flight
      this.histMax = histMax; this.hist = new Float64Array(nBins); this.histT = 0;
    }
    energy() { return 0.5 * this.s.v * this.s.v + this.g * this.s.x; }   // m = 1
    step(dt) {
      const b = this.s.bounces, x0 = this.s.x;
      STEPPERS[this.method](this.s, dt, this.g);
      if (this.s.bounces > b) {
        this.lastApex = this.flightMax; this.flightMax = this.s.x;
        // the ball went down to the floor and back up within this step
        this.deposit(0, x0, dt * x0 / (x0 + this.s.x || 1));
        this.deposit(0, this.s.x, dt * this.s.x / (x0 + this.s.x || 1));
      } else {
        this.flightMax = Math.max(this.flightMax, this.s.x);
        this.deposit(x0, this.s.x, dt);
      }
      this.histT += dt;
    }
    // Time-weighted histogram: spread time w evenly over the segment [a, b]
    // the ball crossed, so samples taken at fixed phases don't alias.
    deposit(a, b, w) {
      if (a > b) [a, b] = [b, a];
      const nb = this.hist.length, bw = this.histMax / nb;
      if (b - a < 1e-12) { const j = Math.floor(a / bw); if (j >= 0 && j < nb) this.hist[j] += w; return; }
      for (let j = Math.max(0, Math.floor(a / bw)); j < nb && j * bw < b; j++) {
        const ov = Math.min(b, (j + 1) * bw) - Math.max(a, j * bw);
        if (ov > 0) this.hist[j] += w * ov / (b - a);
      }
    }
    density() {
      const nb = this.hist.length, bw = this.histMax / nb;
      return Array.from(this.hist, h => this.histT ? h / (this.histT * bw) : 0);
    }
  }

  // Average of ρ(x; H) over the bin [a, b]:  ∫ρ dx = (√(H − a) − √(H − b)) / √H.
  // Exact even next to the 1/√(H − x) peak.
  function classicalBinMass(a, b, H) {
    if (a >= H || b <= 0) return 0;
    a = Math.max(a, 0); b = Math.min(b, H);
    return (Math.sqrt(H - a) - Math.sqrt(H - b)) / Math.sqrt(H);
  }

  function gauss() {
    let u = 0;
    while (u === 0) u = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
  }

  // ================================================== stage 3: many balls ==
  // n independent balls with Gaussian starting heights (mean h0, spread σx)
  // and velocities (mean v0, spread σv). Each is advanced with the exact
  // event-driven step, so every difference from stage 1 is physics (the spread
  // of energies), not numerics. A start below the floor is mirrored to its
  // image, x → −x, v → −v, as the floor would have done.
  class Ensemble {
    constructor(n, h0, v0, sx, sv, g) {
      this.n = n; this.g = g;
      this.x = new Float64Array(n); this.v = new Float64Array(n);
      this.E = new Float64Array(n); this.H = new Float64Array(n);
      this.bounces = new Uint32Array(n);
      this.lane = new Float64Array(n);           // fixed sideways position for drawing
      for (let i = 0; i < n; i++) {
        let x = h0 + sx * gauss(), v = v0 + sv * gauss();
        if (x < 0) { x = -x; v = -v; }
        this.x[i] = x; this.v[i] = v;
        this.E[i] = 0.5 * v * v + g * x;          // m = 1
        this.H[i] = this.E[i] / g;
        this.lane[i] = Math.random();
      }
      this.t = 0;
    }
    // A few balls with given starting heights and velocities (stage 2), stepped the same way.
    static fromStarts(xs, vs, g) {
      const e = new Ensemble(0, 0, 0, 0, 0, g), n = e.n = xs.length;
      e.x = Float64Array.from(xs); e.v = Float64Array.from(vs);
      e.E = e.x.map((x, i) => 0.5 * e.v[i] ** 2 + g * x); e.H = e.E.map(E => E / g);
      e.bounces = new Uint32Array(n); e.lane = Float64Array.from({ length: n }, (_, i) => (i + 0.5) / n);
      return e;
    }
    step(dt) {
      const { x, v, g, bounces } = this;
      for (let i = 0; i < this.n; i++) {
        let xi = x[i], vi = v[i], r = dt;
        for (let guard = 0; guard < 1000; guard++) {
          const xEnd = xi + vi * r - 0.5 * g * r * r;
          if (xEnd >= 0) { xi = xEnd; vi -= g * r; break; }
          const tau = (vi + Math.sqrt(Math.max(0, vi * vi + 2 * g * xi))) / g;
          r -= tau; xi = 0; vi = -(vi - g * tau); bounces[i]++;
        }
        x[i] = xi; v[i] = vi;
      }
      this.t += dt;
    }
    // Instantaneous density on nb bins over [0, xMax]
    histogram(xMax, nb) {
      const h = new Float64Array(nb), bw = xMax / nb;
      for (let i = 0; i < this.n; i++) {
        const j = Math.floor(this.x[i] / bw);
        if (j >= 0 && j < nb) h[j]++;
      }
      for (let j = 0; j < nb; j++) h[j] /= this.n * bw;
      return h;
    }
    // Long-time limit: each ball ends up spread over its own orbit with
    // ρ(x; H_i), so the ensemble tends to the average of those densities.
    longTimeDensity(xMax, nb) {
      const h = new Float64Array(nb), bw = xMax / nb;
      for (let i = 0; i < this.n; i++) {
        const Hi = this.H[i];
        for (let j = 0; j < nb && j * bw < Hi; j++) h[j] += classicalBinMass(j * bw, (j + 1) * bw, Hi);
      }
      for (let j = 0; j < nb; j++) h[j] /= this.n * bw;
      return h;
    }
    observables() {
      const n = this.n;
      let sx = 0, sxx = 0, sv = 0, svv = 0, sE = 0, sEE = 0, sT = 0, sTT = 0, sH = 0, sHH = 0;
      for (let i = 0; i < n; i++) {
        const x = this.x[i], v = this.v[i], E = this.E[i], T = 2 * Math.sqrt(2 * E) / this.g, H = this.H[i];
        sx += x; sxx += x * x; sv += v; svv += v * v; sE += E; sEE += E * E; sT += T; sTT += T * T;
        sH += H; sHH += H * H;
      }
      const m = s => s / n, sd = (s, ss) => Math.sqrt(Math.max(0, ss / n - (s / n) ** 2));
      // Orbit time averages for apex H: ⟨x⟩ = 2H/3, ⟨x²⟩ = 8H²/15, ⟨p⟩ = 0, ⟨p²⟩ = 2gH/3 (m = 1)
      const xInf = (2 / 3) * m(sH);
      return {
        x: m(sx), dx: sd(sx, sxx), p: m(sv), dp: sd(sv, svv),
        E: m(sE), dE: sd(sE, sEE), T: m(sT), dT: sd(sT, sTT),
        xInf, dxInf: Math.sqrt(Math.max(0, (8 / 15) * m(sHH) - xInf * xInf)),
        dpInf: Math.sqrt((2 / 3) * this.g * m(sH)),
      };
    }
  }

  // ============================ classical wave (wave.html, tab hidden) ======
  // A string along the height axis, clamped at the floor (u = 0 at x = 0), in a
  // medium that gets stiffer with height:
  //     u_tt = c² u_xx − Ω²(x) u,     Ω²(x) = ω² x / H
  // A ripple of frequency ω has local wavenumber k(x) = (ω/c)√(1 − x/H), so it
  // travels at group velocity v_g = c√(1 − x/H) and turns back at x = H.
  // Choosing H = the ball's apex and c = √(2gH) makes v_g equal the ball's speed
  // √(2g(H − x)) at every height, so in the short-wavelength limit the packet
  // retraces the ball's path. The clamped floor reflects it with u → −u.
  // Above H the field decays like an Airy function over ℓ = (c²H/ω²)^{1/3}.
  class Wave {
    constructor(h0, v0, g, lam0, sigma) {
      const o = this.orbit = orbit(h0, v0, g);
      const H = this.H = o.H, c = this.c = o.vImp;          // c = √(2gH)
      const w = this.omega = 2 * Math.PI * c / lam0;          // carrier frequency
      this.ell = Math.cbrt(c * c * H / (w * w));             // Airy length at the turning point
      const X = this.X = Math.max(H + Math.max(8 * this.ell, 0.5), h0 + 5 * sigma);
      let N = Math.ceil(X / Math.min(lam0 / 30, sigma / 10));
      N = Math.max(300, Math.min(4000, N));
      this.N = N; this.dx = X / N;
      this.x = Float64Array.from({ length: N + 1 }, (_, i) => i * this.dx);
      this.Om2 = this.x.map(x => w * w * x / H);
      this.u = new Float64Array(N + 1); this.v = new Float64Array(N + 1); this.a = new Float64Array(N + 1);
      // WKB phase φ(x) = ∫_{h0}^{x} k dx', so the packet starts as a travelling wave
      const k = this.x.map(x => (w / c) * Math.sqrt(Math.max(0, 1 - x / H)));
      const phi = new Float64Array(N + 1), i0 = Math.min(N, Math.round(h0 / this.dx));
      for (let i = i0 + 1; i <= N; i++) phi[i] = phi[i - 1] + 0.5 * (k[i] + k[i - 1]) * this.dx;
      for (let i = i0 - 1; i >= 0; i--) phi[i] = phi[i + 1] - 0.5 * (k[i] + k[i + 1]) * this.dx;
      const dir = v0 > 0 ? 1 : -1;                            // cos(φ ∓ ωt): up or down
      for (let i = 1; i < N; i++) {
        const A = Math.exp(-((this.x[i] - h0) ** 2) / (4 * sigma * sigma));   // intensity width σ
        this.u[i] = A * Math.cos(phi[i]);
        this.v[i] = dir * w * A * Math.sin(phi[i]);
      }
      // leapfrog is stable for h < 2/ω_max, with ω_max² = 4c²/dx² + max Ω²
      const wmax = Math.sqrt(4 * c * c / (this.dx * this.dx) + this.Om2[N]);
      this.hMax = 1.6 / wmax;
      this.accel();
      this.t = 0;
      this.E0 = this.energy();
      this.avg = new Float64Array(N + 1); this.avgT = 0;
    }
    accel() {
      const { u, a, Om2, N } = this, c2 = this.c * this.c / (this.dx * this.dx);
      a[0] = a[N] = 0;
      for (let i = 1; i < N; i++) a[i] = c2 * (u[i + 1] - 2 * u[i] + u[i - 1]) - Om2[i] * u[i];
    }
    // Leapfrog (velocity Verlet for the field): symplectic, energy error bounded
    step(dt) {
      const n = Math.max(1, Math.ceil(dt / this.hMax)), h = dt / n, { u, v, a, N } = this;
      for (let s = 0; s < n; s++) {
        for (let i = 1; i < N; i++) { v[i] += 0.5 * h * a[i]; u[i] += h * v[i]; }
        this.accel();
        for (let i = 1; i < N; i++) v[i] += 0.5 * h * a[i];
      }
      this.t += dt;
      const I = this.intensity();
      for (let i = 0; i <= N; i++) this.avg[i] += I[i] * dt;
      this.avgT += dt;
    }
    energy() {
      const { u, v, Om2, N, dx } = this, c2 = this.c * this.c;
      let E = 0;
      for (let i = 1; i < N; i++) {
        const ux = (u[i + 1] - u[i]) / dx;
        E += 0.5 * (v[i] * v[i] + Om2[i] * u[i] * u[i] + c2 * ux * ux);
      }
      return (E + 0.5 * c2 * ((this.u[1] / dx) ** 2)) * dx;
    }
    // Ripple intensity I = u² + (u_t/ω)², normalised to ∫I dx = 1. For a wave of
    // one frequency it is smooth (cos² + sin² = 1) and equals the cycle-averaged
    // energy density over ω²/2, so it plays the role of the balls' density.
    intensity() {
      const { u, v, N, dx } = this, w2 = this.omega * this.omega, I = new Float64Array(N + 1);
      let s = 0;
      for (let i = 0; i <= N; i++) { I[i] = u[i] * u[i] + v[i] * v[i] / w2; s += I[i]; }
      s *= dx;
      for (let i = 0; i <= N; i++) I[i] /= s || 1;
      return I;
    }
    timeAverage() { return this.avg.map(a => this.avgT ? a / this.avgT : 0); }
    observables() {
      const I = this.intensity(), { x, dx, N, H } = this;
      let m = 0, mm = 0, above = 0;
      for (let i = 0; i <= N; i++) { m += I[i] * x[i]; mm += I[i] * x[i] * x[i]; if (x[i] > H) above += I[i]; }
      m *= dx; mm *= dx;
      return { I, x: m, dx: Math.sqrt(Math.max(0, mm - m * m)), above: above * dx, Ekept: this.energy() / this.E0 };
    }
  }

  // ======================================================= Airy function ==
  // Ai and Ai' tabulated by integrating Ai'' = z·Ai with RK4 from z = 12 (where
  // the asymptotic series is accurate to ~1e-12) down to whatever z is needed.
  // Going down, Ai grows and the unwanted Bi solution shrinks, so it's stable.
  const Airy = (() => {
    const Z0 = 12, H = 1e-3;
    let zs = [Z0], A = [], D = [];
    function asym(z) {          // Ai, Ai' for large positive z
      const zeta = (2 / 3) * Math.pow(z, 1.5), e = Math.exp(-zeta) / (2 * Math.sqrt(Math.PI));
      const u = [1, 0.0694444444444444, 0.0371334876543210, 0.0379930591278006, 0.0576491904126697];
      const v = [1, -0.0972222222222222, -0.0438850308641975, -0.0424628307629629, -0.0626621635527453];
      let su = 0, sv = 0;
      for (let k = 0; k < 5; k++) { const s = (k % 2 ? -1 : 1) / Math.pow(zeta, k); su += s * u[k]; sv += s * v[k]; }
      return [e * su / Math.pow(z, 0.25), -e * sv * Math.pow(z, 0.25)];
    }
    { const [a, d] = asym(Z0); A.push(a); D.push(d); }
    let zMin = Z0;
    function ensure(zLow) {
      if (zLow >= zMin) return;
      let z = zMin, y = A[A.length - 1], p = D[D.length - 1];
      const nA = [], nD = [], h = -H, n = Math.ceil((zMin - zLow) / H) + 10;
      for (let i = 0; i < n; i++) {
        const k1y = p, k1p = z * y;
        const k2y = p + 0.5 * h * k1p, k2p = (z + 0.5 * h) * (y + 0.5 * h * k1y);
        const k3y = p + 0.5 * h * k2p, k3p = (z + 0.5 * h) * (y + 0.5 * h * k2y);
        const k4y = p + h * k3p, k4p = (z + h) * (y + h * k3y);
        y += h * (k1y + 2 * k2y + 2 * k3y + k4y) / 6;
        p += h * (k1p + 2 * k2p + 2 * k3p + k4p) / 6;
        z += h; nA.push(y); nD.push(p);
      }
      A = A.concat(nA); D = D.concat(nD); zMin = z;
    }
    // [Ai(z), Ai'(z)] by cubic Hermite interpolation of the table (Ai'' = z Ai)
    function ai(z) {
      if (z >= Z0) return asym(z);
      ensure(z - 1);
      const s = (Z0 - z) / H, i = Math.min(Math.floor(s), A.length - 2), u = s - i;
      const z0 = Z0 - i * H, y0 = A[i], y1 = A[i + 1], d0 = -H * D[i], d1 = -H * D[i + 1];
      const h00 = 2 * u ** 3 - 3 * u * u + 1, h10 = u ** 3 - 2 * u * u + u, h01 = -2 * u ** 3 + 3 * u * u, h11 = u ** 3 - u * u;
      const val = h00 * y0 + h10 * d0 + h01 * y1 + h11 * d1;
      // derivative: interpolate Ai' the same way, with Ai'' = z·Ai
      const p0 = D[i], p1 = D[i + 1], q0 = -H * z0 * y0, q1 = -H * (z0 - H) * y1;
      return [val, h00 * p0 + h10 * q0 + h01 * p1 + h11 * q1];
    }
    // the first zeros a_1 > a_2 > … of Ai down to zLow (Newton-refined)
    const zeros = [];
    function zerosDownTo(zLow) {
      ensure(zLow - 1);
      let i = zeros.length ? Math.round((Z0 - zeros[zeros.length - 1]) / H) + 1 : 0;
      for (; i < A.length - 1 && Z0 - (i + 1) * H >= zLow; i++) {
        if (A[i] === 0 || A[i] * A[i + 1] < 0) {
          let z = Z0 - (i + A[i] / (A[i] - A[i + 1])) * H;
          for (let it = 0; it < 4; it++) { const [a, d] = ai(z); z -= a / d; }
          zeros.push(z);
        }
      }
      return zeros.filter(z => z >= zLow);
    }
    return { ai, zerosDownTo };
  })();

  // ============================================ stage 6: Schrödinger bouncer
  // Schrödinger picture only. With m = 1, length ℓ = (ħ²/2g)^{1/3} and energy
  // ε = gℓ. Eigenstates on x ≥ 0 with ψ(0) = 0:
  //   φ_n(x) = Ai(x/ℓ + a_n) / (√ℓ |Ai'(a_n)|),   E_n = ε |a_n|
  // (∫_{a}^{∞} Ai² = Ai'(a)² at a zero gives the normalisation exactly).
  // ψ(x, t) = Σ c_n φ_n(x) e^{−iE_n t/ħ} with c_n = ∫ φ_n ψ(x, 0) dx.
  class Bouncer {
    // init (optional): x => [re, im], a starting state to use instead of the moving
    // Gaussian (the classical-wave page passes the string's envelope u + i·u_t/ω). It is normalised here.
    constructor(h0, v0, g, hbar, sigma, init) {
      Object.assign(this, { h0, v0, g, hbar, sigma });
      const ell = this.ell = Math.cbrt(hbar * hbar / (2 * g)), eps = this.eps = g * ell;
      this.orbit = orbit(h0, v0, g);
      // generous energy cut-off: the packet's 6σ corner in phase space
      const sp = hbar / (2 * sigma);
      const Emax = g * (h0 + 6 * sigma) + 0.5 * (Math.abs(v0) + 6 * sp) ** 2 + 3 * eps;
      let a = Airy.zerosDownTo(-Emax / eps);
      if (a.length > 600) a = a.slice(0, 600);
      this.a = a; this.M = a.length;
      this.E = a.map(z => -eps * z);
      // grid: past the highest turning point plus the Airy tail
      const X = this.X = Math.max(this.E[this.M - 1] / g + 10 * ell, h0 + 6 * sigma);
      const pmax = Math.sqrt(2 * this.E[this.M - 1]);
      let N = Math.ceil(X / Math.min(2 * Math.PI * hbar / pmax / 24, sigma / 10, ell / 6));
      N = Math.max(400, Math.min(3000, N));
      this.N = N; this.dx = X / N;
      this.x = Float64Array.from({ length: N + 1 }, (_, i) => i * this.dx);
      // eigenfunctions on the grid
      this.phi = a.map(an => {
        const norm = 1 / (Math.sqrt(ell) * Math.abs(Airy.ai(an)[1]));
        return this.x.map(x => norm * Airy.ai(x / ell + an)[0]);
      });
      this.phi.forEach(f => { f[0] = 0; });
      // starting packet: Gaussian (intensity width σ) moving with velocity v0
      const re = new Float64Array(N + 1), im = new Float64Array(N + 1);
      let n0 = 0;
      for (let i = 1; i <= N; i++) {
        if (init) { const [a, b] = init(this.x[i]); re[i] = a; im[i] = b; n0 += a * a + b * b; continue; }
        const d = this.x[i] - h0, A = Math.exp(-d * d / (4 * sigma * sigma)), ph = v0 * this.x[i] / hbar;
        re[i] = A * Math.cos(ph); im[i] = A * Math.sin(ph); n0 += A * A;
      }
      const f = 1 / Math.sqrt(n0 * this.dx);
      for (let i = 0; i <= N; i++) { re[i] *= f; im[i] *= f; }
      this.psi0 = { re, im };
      this.cr = new Float64Array(this.M); this.ci = new Float64Array(this.M);
      this.normErr = 0;
      for (let n = 0; n < this.M; n++) {
        let r = 0, s = 0, q = 0;
        const p = this.phi[n];
        for (let i = 0; i <= N; i++) { r += p[i] * re[i]; s += p[i] * im[i]; q += p[i] * p[i]; }
        this.cr[n] = r * this.dx; this.ci[n] = s * this.dx;
        this.normErr = Math.max(this.normErr, Math.abs(q * this.dx - 1));
      }
      this.w = Array.from(this.cr, (r, n) => r * r + this.ci[n] ** 2);     // |c_n|²
      this.captured = this.w.reduce((s, v) => s + v, 0);
      this.Emean = this.w.reduce((s, v, n) => s + v * this.E[n], 0) / this.captured;
      this.dE = Math.sqrt(Math.max(0, this.w.reduce((s, v, n) => s + v * this.E[n] ** 2, 0) / this.captured - this.Emean ** 2));
      // classical period and revival time from the levels around the mean energy
      let nb = 0;
      for (let n = 0; n < this.M; n++) if (Math.abs(this.E[n] - this.Emean) < Math.abs(this.E[nb] - this.Emean)) nb = n;
      nb = Math.max(1, Math.min(this.M - 2, nb));
      this.nBar = nb;
      this.dE1 = (this.E[nb + 1] - this.E[nb - 1]) / 2;
      this.dE2 = this.E[nb + 1] - 2 * this.E[nb] + this.E[nb - 1];
      this.Tcl = 2 * Math.PI * hbar / this.dE1;
      this.Trev = 4 * Math.PI * hbar / Math.abs(this.dE2);
      this.re = new Float64Array(N + 1); this.im = new Float64Array(N + 1);
      this.t = 0; this.evaluate();
    }
    static wkb(n, eps) { return eps * Math.pow(1.5 * Math.PI * (n - 0.25), 2 / 3); }
    setTime(t) { this.t = t; this.evaluate(); }
    evaluate() {
      const { re, im, N, M, hbar, t } = this;
      re.fill(0); im.fill(0);
      for (let n = 0; n < M; n++) {
        if (this.w[n] < 1e-14) continue;
        const ph = -this.E[n] * t / hbar, c = Math.cos(ph), s = Math.sin(ph);
        const ar = this.cr[n] * c - this.ci[n] * s, ai = this.cr[n] * s + this.ci[n] * c, p = this.phi[n];
        for (let i = 0; i <= N; i++) { re[i] += ar * p[i]; im[i] += ai * p[i]; }
      }
    }
    // Phase of level n "relative to a steady bounce": the overall rotation
    // E_n̄ t/ħ and the even-spacing part (n − n̄)·ΔE·t/ħ are removed, leaving
    // only what the uneven spacing does (fan-out, then revival).
    clockPhase(n) {
      const lin = this.E[this.nBar] + (n - this.nBar) * this.dE1;
      return Math.atan2(this.ci[n], this.cr[n]) - (this.E[n] - lin) * this.t / this.hbar;
    }
    observables() {
      const { re, im, x, dx, N, hbar } = this;
      let n = 0, sx = 0, sxx = 0, sp = 0, spp = 0;
      for (let i = 0; i <= N; i++) {
        const r = re[i] * re[i] + im[i] * im[i];
        n += r; sx += r * x[i]; sxx += r * x[i] * x[i];
        if (i < N) {
          const dr = (re[i + 1] - re[i]) / dx, di = (im[i + 1] - im[i]) / dx;
          const mr = 0.5 * (re[i] + re[i + 1]), mi = 0.5 * (im[i] + im[i + 1]);
          sp += hbar * (mr * di - mi * dr); spp += hbar * hbar * (dr * dr + di * di);
        }
      }
      n *= dx; sx *= dx; sxx *= dx; sp *= dx; spp *= dx;
      const mx = sx / n, mp = sp / n;
      return {
        norm: n, x: mx, dx: Math.sqrt(Math.max(0, sxx / n - mx * mx)),
        p: mp, dp: Math.sqrt(Math.max(0, spp / n - mp * mp)), E: this.Emean, dE: this.dE,
      };
    }
  }

  // ================================================= stage 5: path integral ==
  // The hard floor is handled by mirror images. The bouncer's states are the
  // odd states of the symmetric potential V = mg|x|, so
  //   K_floor(b, a) = K_|x|(b, a) − K_|x|(b, −a).
  // Equivalently, a path on the whole line counts with sign (−1)^(number of
  // floor crossings), and its height |x| is a path that bounces. Each bounce
  // therefore adds π to the path's phase.

  // Classical paths from height a to height b in time T with n = 0, 1, 2, …
  // bounces. For n ≥ 1, u is the speed at the floor (the same at every
  // bounce); sa = ±1 says whether the ball leaves a going up or down, sb
  // whether it reaches b still rising (+1) or already falling (−1).
  function classicalPaths(a, b, T, g, nMax = 4) {
    const out = [{ n: 0, v0: (b - a) / T + 0.5 * g * T }];   // the direct arc (a, b ≥ 0, so it never dips below 0)
    const umin = Math.sqrt(2 * g * Math.max(a, b)), umax = umin + g * T + 1 + 2 * (a + b) / T;   // short T: the bounce needs u ≈ (a + b)/T
    for (let n = 1; n <= nMax; n++) {
      for (const sa of [1, -1]) for (const sb of [1, -1]) {
        const f = u => (sa * Math.sqrt(Math.max(0, u * u - 2 * g * a)) + u) / g + (n - 1) * 2 * u / g
          + (u - sb * Math.sqrt(Math.max(0, u * u - 2 * g * b))) / g - T;
        const K = 4000;
        let u0 = umin, f0 = f(u0);
        for (let k = 1; k <= K; k++) {
          const u1 = umin + (umax - umin) * k / K, f1 = f(u1);
          if (f0 === 0 || f0 * f1 < 0) {
            let lo = u0, hi = u1, flo = f0;
            for (let it = 0; it < 80; it++) {
              const mid = 0.5 * (lo + hi), fm = f(mid);
              if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; }
            }
            const u = 0.5 * (lo + hi), v0 = sa * Math.sqrt(Math.max(0, u * u - 2 * g * a));
            if (!out.some(p => p.n === n && Math.abs(p.v0 - v0) < 1e-6)) out.push({ n, v0, u });
          }
          u0 = u1; f0 = f1;
        }
      }
    }
    return out;
  }

  // Unfolded path y(τ) on the whole line: y = ±x, with the sign flipping at
  // each bounce and ending positive, so |y| is the bouncing height.
  function unfoldedClassical(a, v0, n, T, g, ns) {
    const y = new Float64Array(ns + 1), s = { x: a, v: v0, t: 0, bounces: 0, bounceTimes: [] };
    const h = T / ns, sub = 20;
    y[0] = (n % 2 ? -1 : 1) * a;
    for (let j = 1; j <= ns; j++) {
      for (let k = 0; k < sub; k++) STEPPERS.exact(s, h / sub, g);
      y[j] = ((n - s.bounces) % 2 ? -1 : 1) * s.x;
    }
    return { y, bounces: s.bounces, endErr: Math.abs(s.x - y[ns]) };
  }

  // ========================================= stage 4: the two simplest paths ==
  // Action of free flight from height x with velocity v for a time τ (m = 1):
  //   ∫(v²/2 − g x) dt = (v²/2 − g x)τ − g v τ² + g²τ³/3
  const flightAction = (x, v, tau, g) => (0.5 * v * v - g * x) * tau - g * v * tau * tau + g * g * tau * tau * tau / 3;

  // The two simplest classical paths from height a to height b in time T:
  //   direct – no bounce;
  //   bounce – one bounce. For T < Tc it is "thrown down, bounces, reaches b rising";
  //            for larger T it continues smoothly as "up first" (a ≥ b) or "arrives
  //            falling" (a < b).
  // Each one-bounce branch takes time f(u) = (sa·√(u² − 2ga) + u)/g + (u − sb·√(u² − 2gb))/g
  // at floor speed u ≥ √(2g·max(a, b)). Along this branch f is monotone, so bisection
  // finds the unique root. These two are the only classical paths until
  // T = extraPathTime(a, b, g), when a pair of new paths is born (see below).
  // J = ∂b/∂p_a along the unfolded path (start −a, mirror sign −1) gives the
  // Van Vleck amplitude 1/√(2πħ|J|); J < 0 means a caustic was passed (Maslov −π/2).
  function twoPaths(a, b, T, g) {
    const umin = Math.sqrt(2 * g * Math.max(a, b));
    const ra = u => Math.sqrt(Math.max(0, u * u - 2 * g * a)), rb = u => Math.sqrt(Math.max(0, u * u - 2 * g * b));
    const f = (u, sa, sb) => (sa * ra(u) + u) / g + (u - sb * rb(u)) / g;
    const Tc = f(umin, -1, 1);
    const [sa, sb] = T < Tc ? [-1, 1] : a >= b ? [1, 1] : [-1, -1];
    const F = u => f(u, sa, sb) - T;
    let lo = umin, hi = umin + 1 + g * T;
    const flo = F(lo);
    for (let k = 0; k < 200 && F(hi) * flo > 0; k++) hi = umin + 2 * (hi - umin);
    for (let it = 0; it < 64; it++) {
      const mid = 0.5 * (lo + hi);
      if (F(mid) * flo > 0) lo = mid; else hi = mid;
    }
    const u = 0.5 * (lo + hi), v0 = sa * ra(u), t1 = (v0 + u) / g, t2 = T - t1, vb = u - g * t2;
    const vd = (b - a) / T + 0.5 * g * T;
    return {
      direct: { n: 0, v0: vd, S: flightAction(a, vd, T, g), J: T },
      bounce: { n: 1, v0, u, t1, sa, sb, S: flightAction(a, v0, t1, g) + flightAction(0, u, t2, g), J: -(v0 / u) * t2 + vb * (1 + v0 / u) / g },
      Tc,
    };
  }

  // The first time T at which a third classical path from a to b exists. Every other
  // branch (the two other one-bounce branches, and each two-bounce branch, whose time
  // is a one-bounce time plus 2u/g) has a minimum time over the floor speed u; below
  // the smallest of those minima only the direct and the simple bounce path exist.
  // Scanned in s with u = umin(1 + s²), which is smooth across the √ at umin.
  function extraPathTime(a, b, g) {
    const umin = Math.sqrt(2 * g * Math.max(a, b)) || 1e-9;
    const ra = u => Math.sqrt(Math.max(0, u * u - 2 * g * a)), rb = u => Math.sqrt(Math.max(0, u * u - 2 * g * b));
    const f1 = (u, sa, sb) => (sa * ra(u) + u) / g + (u - sb * rb(u)) / g;
    const cont = a >= b ? ['-1,1', '1,1'] : ['-1,1', '-1,-1'];
    const branches = [];
    for (const sa of [1, -1]) for (const sb of [1, -1]) {
      if (!cont.includes(`${sa},${sb}`)) branches.push(u => f1(u, sa, sb));
      branches.push(u => f1(u, sa, sb) + 2 * u / g);
    }
    let best = Infinity;
    const NS = 300, SMAX = 2;
    for (const fb of branches) {
      const val = s => fb(umin * (1 + s * s));
      let kb = 0, vb = Infinity;
      for (let k = 0; k <= NS; k++) { const v = val(SMAX * k / NS); if (v < vb) { vb = v; kb = k; } }
      let lo = SMAX * Math.max(0, kb - 1) / NS, hi = SMAX * Math.min(NS, kb + 1) / NS;   // golden-section refine
      const r = (Math.sqrt(5) - 1) / 2;
      for (let it = 0; it < 50; it++) {
        const m1 = hi - r * (hi - lo), m2 = lo + r * (hi - lo);
        if (val(m1) < val(m2)) hi = m2; else lo = m1;
      }
      best = Math.min(best, vb, val(0.5 * (lo + hi)));
    }
    return best;
  }

  // Height and action collected at time τ along one of the two paths.
  function twoPathAt(a, p, tau, g) {
    if (p.n === 0 || tau <= p.t1) return { x: a + p.v0 * tau - 0.5 * g * tau * tau, S: flightAction(a, p.v0, tau, g), bounces: 0 };
    const s = tau - p.t1;
    return { x: p.u * s - 0.5 * g * s * s, S: flightAction(a, p.v0, p.t1, g) + flightAction(0, p.u, s, g), bounces: 1 };
  }

  // Semiclassical kernel term for one path: (−1)^n e^{iS/ħ − iπ/4 − iνπ/2} / √(2πħ|J|).
  function pathTerm(p, hbar) {
    const amp = 1 / Math.sqrt(2 * Math.PI * hbar * Math.abs(p.J));
    const ph = p.S / hbar - Math.PI / 4 - (p.J < 0 ? Math.PI / 2 : 0) + p.n * Math.PI;
    return { amp, ph, re: amp * Math.cos(ph), im: amp * Math.sin(ph) };
  }

  // Two-path propagation of a packet: ψ₂(b, t) = ∫ [K_direct + K_bounce](b, t; a) ψ₀(a) da,
  // with ψ₀ the stage-6 starting Gaussian (same normalisation as Bouncer).
  // Returns the two contributions separately so their interference can be shown.
  function twoPathPacket(h0, v0, sigma, g, hbar, t, xs) {
    const nb = xs.length, dRe = new Float64Array(nb), dIm = new Float64Array(nb), bRe = new Float64Array(nb), bIm = new Float64Array(nb);
    // a-grid: fine enough for the Gaussian and for the kernel's phase gradient |b − a|/ħt
    const a0 = Math.max(0, h0 - 6 * sigma), a1 = h0 + 6 * sigma, L = xs[nb - 1] + a1;
    const da = Math.min(sigma / 12, Math.PI * hbar * t / (3 * L) + 1e-9, 2 * Math.PI * hbar / (6 * (Math.abs(v0) + hbar / sigma)));
    const na = Math.max(2, Math.min(900, Math.ceil((a1 - a0) / da)));   // capped: only the first few tiny-t frames need more
    const h = (a1 - a0) / na, as = [], pr = [], pi = [];
    let n0 = 0;
    for (let k = 0; k <= na; k++) {
      const a = a0 + k * h;
      if (a <= 0) continue;
      const d = a - h0, A = Math.exp(-d * d / (4 * sigma * sigma)), ph = v0 * a / hbar;
      as.push(a); pr.push(A * Math.cos(ph)); pi.push(A * Math.sin(ph)); n0 += A * A * h;
    }
    const c = h / Math.sqrt(n0);                               // normalisation × quadrature weight
    for (let j = 0; j < nb; j++) {
      const b = xs[j];
      if (b <= 0) continue;
      for (let k = 0; k < as.length; k++) {
        const p = twoPaths(as[k], b, t, g), D = pathTerm(p.direct, hbar), Bt = pathTerm(p.bounce, hbar);
        const wr = pr[k] * c, wi = pi[k] * c;
        dRe[j] += D.re * wr - D.im * wi; dIm[j] += D.re * wi + D.im * wr;
        bRe[j] += Bt.re * wr - Bt.im * wi; bIm[j] += Bt.re * wi + Bt.im * wr;
      }
    }
    return { dRe, dIm, bRe, bIm, na: as.length };
  }

  // Sampled sum over histories. M paths are spread over the classical families;
  // each is its family's unfolded classical path plus random sine wiggles (fixed
  // ends). Discretised action with V = mg|y| (m = 1):
  //   S = Σ [ (y_{j+1} − y_j)²/2ε − ε g(|y_j| + |y_{j+1}|)/2 ]
  // and phase φ = S/ħ + π·(number of floor crossings), measured from the
  // direct arc's classical action.
  class PathSum {
    constructor({ xa, xb, T, g, hbar, M, amp, ns = 96, nModes = 10, nMax = 4 }) {
      Object.assign(this, { xa, xb, T, g, hbar, ns });
      const eps = T / ns;
      const action = y => {                        // cumulative action: S[j] = action up to τ_j
        const S = new Float64Array(ns + 1);
        for (let j = 0; j < ns; j++) {
          const d = y[j + 1] - y[j];
          S[j + 1] = S[j] + d * d / (2 * eps) - 0.5 * eps * g * (Math.abs(y[j]) + Math.abs(y[j + 1]));
        }
        return S;
      };
      const crossings = y => {                     // cumulative number of floor crossings (bounces)
        const c = new Uint16Array(ns + 1);
        for (let j = 0; j < ns; j++) c[j + 1] = c[j] + (y[j] * y[j + 1] < 0 ? 1 : 0);
        return c;
      };
      this.families = classicalPaths(xa, xb, T, g, nMax).map(p => {
        const u = unfoldedClassical(xa, p.v0, p.n, T, g, ns);
        return { ...p, y: u.y, S: action(u.y), endErr: u.endErr };
      });
      // Phases are measured from the direct arc. Subtracting the same function of
      // time from every path is an overall phase, so it changes no interference.
      const ref = this.Sref = this.families[0].S[ns];
      const F = this.families.length, per = Math.max(1, Math.floor(M / F));
      this.paths = [];
      this.families.forEach((fam, fi) => {
        fam.Scl = fam.S[ns];
        fam.sum = [0, 0]; fam.count = per;
        for (let k = 0; k < per; k++) {
          const y = Float64Array.from(fam.y);
          let dev = 0;
          if (k > 0) {                             // k = 0 is the classical path itself
            for (let m = 1; m <= nModes; m++) {
              const c = amp * gauss() / m;
              dev += c * c;
              for (let j = 1; j < ns; j++) y[j] += c * Math.sin(m * Math.PI * j / ns);
            }
          }
          const S = action(y), cr = crossings(y);
          // phase collected up to τ_j: action so far, plus π for each bounce so far.
          // y ends above the floor, so (−1)^crossings is the image sign (+ from a, − from −a).
          const phaseAt = j => (S[j] - ref * j / ns) / hbar + Math.PI * cr[j];
          const p = { fam: fi, y, S, cr, dev: Math.sqrt(dev), classical: k === 0, phaseAt, phiEnd: phaseAt(ns) };
          this.paths.push(p);
          fam.sum[0] += Math.cos(p.phiEnd); fam.sum[1] += Math.sin(p.phiEnd);
        }
      });
      this.M = this.paths.length;
      this.paths.sort((p, q) => p.fam - q.fam || p.dev - q.dev);
      this.total = [0, 0];
      for (const p of this.paths) { this.total[0] += Math.cos(p.phiEnd) / this.M; this.total[1] += Math.sin(p.phiEnd) / this.M; }
    }
  }

  // Time-sliced propagation of the stage-6 packet:
  //   ψ(x, t+ε) = e^{−iV(x)ε/2ħ} Σ_{x′} [K_ε(x − x′) − K_ε(x + x′)] e^{−iV(x′)ε/2ħ} ψ(x′)
  // a direct sum over every intermediate height x′ (no FFT in the time step).
  // K_ε is the free short-time kernel √(m/2πiħε)e^{im(x−x′)²/2ħε}, built
  // band-limited on the grid as the inverse DFT of e^{−iħk²ε/2m} over one
  // image period 2X. That makes each slice exactly unitary: a confined packet
  // never gets amplified. The −K(x + x′) term is the mirror image: the floor.
  class SlicedBouncer {
    constructor(h0, v0, g, hbar, sigma, eps, X) {
      Object.assign(this, { h0, v0, g, hbar, sigma, eps, X });
      const pmax = Math.sqrt(2 * (g * (h0 + 6 * sigma) + 0.5 * (Math.abs(v0) + 3 * hbar / sigma) ** 2));
      const ell = Math.cbrt(hbar * hbar / (2 * g));
      let N = Math.ceil(X / Math.min(2 * Math.PI * hbar / pmax / 10, sigma / 6, ell / 3));
      N = Math.max(150, Math.min(900, N));
      this.N = N; this.dx = X / N;
      this.x = Float64Array.from({ length: N + 1 }, (_, i) => i * this.dx);
      const P = this.P = 2 * N, dx = this.dx;
      // ring kernel c_q, q = 0 … P−1 (even in q); dx is absorbed: ψ' = Σ c ψ
      const c = this.cr = new Float64Array(P), s = this.ci = new Float64Array(P);
      const ks = Array.from({ length: P }, (_, m) => 2 * Math.PI * (m <= P / 2 ? m : m - P) / (P * dx));
      const pr = ks.map(k => Math.cos(-hbar * k * k * eps / 2)), pi = ks.map(k => Math.sin(-hbar * k * k * eps / 2));
      for (let q = 0; q <= N; q++) {
        let a = 0, b = 0;
        for (let m = 0; m < P; m++) {
          const th = 2 * Math.PI * m * q / P, co = Math.cos(th), si = Math.sin(th);
          a += pr[m] * co - pi[m] * si; b += pr[m] * si + pi[m] * co;
        }
        c[q] = a / P; s[q] = b / P;
        if (q > 0 && q < N) { c[P - q] = c[q]; s[P - q] = s[q]; }
      }
      this.vc = this.x.map(x => Math.cos(-g * x * eps / (2 * hbar)));
      this.vs = this.x.map(x => Math.sin(-g * x * eps / (2 * hbar)));
      // starting packet, same as stage 6
      this.re = new Float64Array(N + 1); this.im = new Float64Array(N + 1);
      let n0 = 0;
      for (let i = 1; i < N; i++) {
        const d = this.x[i] - h0, A = Math.exp(-d * d / (4 * sigma * sigma)), ph = v0 * this.x[i] / hbar;
        this.re[i] = A * Math.cos(ph); this.im[i] = A * Math.sin(ph); n0 += A * A;
      }
      const f = 1 / Math.sqrt(n0 * dx);
      for (let i = 0; i <= N; i++) { this.re[i] *= f; this.im[i] *= f; }
      this.tr = new Float64Array(N + 1); this.ti = new Float64Array(N + 1);
      this.t = 0; this.slices = 0;
    }
    halfV() {
      const { re, im, vc, vs } = this;
      for (let i = 0; i <= this.N; i++) { const a = re[i], b = im[i]; re[i] = a * vc[i] - b * vs[i]; im[i] = a * vs[i] + b * vc[i]; }
    }
    slice() {
      const { re, im, tr, ti, cr, ci, N } = this;
      this.halfV();
      tr.set(re); ti.set(im);
      for (let y = 1; y < N; y++) {
        let ar = 0, ai = 0;
        for (let z = 1; z < N; z++) {
          const d1 = y > z ? y - z : z - y, d2 = y + z;     // direct, and via the mirror image (floor)
          const kr = cr[d1] - cr[d2], ki = ci[d1] - ci[d2], pr = tr[z], pi = ti[z];
          ar += kr * pr - ki * pi; ai += kr * pi + ki * pr;
        }
        re[y] = ar; im[y] = ai;
      }
      this.halfV();
      this.t += this.eps; this.slices++;
    }
    density() { return Array.from(this.re, (r, i) => r * r + this.im[i] ** 2); }
    observables() {
      const { re, im, x, dx, N } = this;
      let n = 0, sx = 0, sxx = 0;
      for (let i = 0; i <= N; i++) { const r = re[i] * re[i] + im[i] * im[i]; n += r; sx += r * x[i]; sxx += r * x[i] * x[i]; }
      n *= dx; sx *= dx; sxx *= dx;
      const m = sx / n;
      return { norm: n, x: m, dx: Math.sqrt(Math.max(0, sxx / n - m * m)) };
    }
  }


  // ============================================== Wigner function (stage 6) ==
  // W(x, p) = (1/πħ) ∫ ψ*(x + y) ψ(x − y) e^{2ipy/ħ} dy for ψ on the grid x_i = i·dx
  // (zero below the floor and past the grid). Integrates over p to |ψ(x)|² and over
  // x to |φ(p)|², but can be negative. xs, ps: the heights and momenta wanted. The
  // y step is a multiple of dx no larger than dyMax (keep 2·max|p|·dy/ħ < π).
  // Returns W row by row in p: W[k·xs.length + i].
  function wigner(re, im, dx, N, hbar, xs, ps, dyMax) {
    const s = Math.max(1, Math.floor(dyMax / dx)), dy = s * dx, NX = xs.length, NP = ps.length;
    const J = Math.floor(N / (2 * s)) + 1;
    const cs = new Float64Array(NP * J), sn = new Float64Array(NP * J);
    for (let k = 0; k < NP; k++) for (let j = 0; j < J; j++) {
      const th = 2 * ps[k] * j * dy / hbar;
      cs[k * J + j] = Math.cos(th); sn[k * J + j] = Math.sin(th);
    }
    const W = new Float64Array(NP * NX), fr = new Float64Array(J), fi = new Float64Array(J), c0 = dy / (Math.PI * hbar);
    for (let i = 0; i < NX; i++) {
      const ix = Math.round(xs[i] / dx);
      if (ix <= 0 || ix >= N) continue;
      const jm = Math.min(J - 1, Math.floor(Math.min(ix, N - ix) / s));
      for (let j = 0; j <= jm; j++) {
        const a = re[ix + j * s], b = im[ix + j * s], c = re[ix - j * s], d = im[ix - j * s];
        fr[j] = a * c + b * d; fi[j] = a * d - b * c;      // ψ*(x + y) ψ(x − y)
      }
      for (let k = 0; k < NP; k++) {
        let sum = 0; const o = k * J;
        for (let j = 1; j <= jm; j++) sum += fr[j] * cs[o + j] - fi[j] * sn[o + j];
        W[k * NX + i] = c0 * (fr[0] + 2 * sum);
      }
    }
    return W;
  }

  return { orbit, exactAt, classicalDensity, classicalBinMass, STEPPERS, Ball, Ensemble, Wave, Airy, Bouncer,
    classicalPaths, PathSum, SlicedBouncer, flightAction, twoPaths, extraPathTime, twoPathAt, pathTerm, twoPathPacket, wigner };
})();
