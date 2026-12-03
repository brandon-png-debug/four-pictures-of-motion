'use strict';
/* wave.js — the classical-wave page (its stage tab is hidden): the ball as a packet of ripples on a clamped string */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, hline, clip, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const NY = 160, MAXCOL = 700, MAXHIST = 6000;

  const S = { h0: 8, v0: 0, g: 1, lam: 0.3, sigma: 0.5, speed: 3 };
  const sim = {};
  let running = true, dirty = true, ax = null, zoom = null, rot = null, rotC = null;   // ax: density-axis range; zoom: drag-to-zoom on it; rot, rotC: axes swapped
  const setSlider = (key, value) => Plot.setSlider(S, key, value);
  const DT = () => 0.05 / Math.sqrt(S.g);

  // ---------------------------------------------------------- simulation --
  function reset() {
    ax.reset(); zoom.reset();
    const w = sim.w = new B.Wave(S.h0, S.v0, S.g, S.lam, S.sigma);
    sim.cols = []; sim.hist = []; sim.Imax = 0;
    sim.single = w.x.map(x => B.classicalDensity(x, w.H));
    // stage 6's bouncer started from the string's own envelope u + i·u_t/ω, with ħ = c²/ω
    const hEff = sim.hEff = w.c * w.c / w.omega;
    const env = x => {
      const s = x / w.dx, j = Math.floor(s), f = s - j;
      if (j >= w.N) return [0, 0];
      return [w.u[j] * (1 - f) + w.u[j + 1] * f, (w.v[j] * (1 - f) + w.v[j + 1] * f) / w.omega];
    };
    const q = sim.q = new B.Bouncer(S.h0, S.v0, S.g, hEff, S.sigma, env);
    // revival times of the two spectra: E_n/ħ for stage 6, ω_n = √(2ωE_n/ħ) for the string
    const n = q.nBar, om = k => Math.sqrt(2 * w.omega * q.E[k] / hEff);
    sim.TrevQ = q.Trev;
    sim.TrevS = 4 * Math.PI / Math.abs(om(n + 1) - 2 * om(n) + om(n - 1));
    sim.I0 = w.intensity(); sim.Q0 = quantumOnGrid();
    sim.ret = []; sim.retStride = 1; sim.retCount = 0;
    record();
    $('matchInfo').textContent =
      `Apex H = ${w.H.toFixed(2)} sets the turning point; c = √(2gH) = ${w.c.toFixed(2)}. ` +
      `Grid: ${w.N + 1} points over 0 ≤ x ≤ ${w.X.toFixed(2)}.`;
    dirty = true;
  }

  // stage 6's |ψ|² now, interpolated onto the string's grid and normalised
  function quantumOnGrid() {
    const w = sim.w, q = sim.q, r = new Float64Array(w.N + 1);
    let s = 0;
    for (let i = 0; i <= w.N; i++) {
      const p = w.x[i] / q.dx, j = Math.floor(p), f = p - j;
      if (j >= q.N) continue;
      r[i] = (q.re[j] ** 2 + q.im[j] ** 2) * (1 - f) + (q.re[j + 1] ** 2 + q.im[j + 1] ** 2) * f;
      s += r[i];
    }
    s *= w.dx;
    for (let i = 0; i <= w.N; i++) r[i] /= s || 1;
    return r;
  }
  // total-variation distance ½∫|a − b| dx: 0 for identical densities, 1 for no overlap
  const tvd = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return 0.5 * s * sim.w.dx; };

  function record() {
    const w = sim.w, o = sim.obs = w.observables();
    sim.q.setTime(w.t);
    const Q = sim.Q = quantumOnGrid();
    sim.dSQ = tvd(o.I, Q);
    // distance-from-start history, thinned by 2 whenever it gets long
    if (sim.retCount++ % sim.retStride === 0) {
      sim.ret.push({ t: w.t, s: tvd(o.I, sim.I0), q: tvd(Q, sim.Q0), sq: sim.dSQ });
      if (sim.ret.length > 4000) { sim.ret = sim.ret.filter((_, i) => i % 2 === 0); sim.retStride *= 2; }
    }
    sim.hist.push({ t: w.t, x: o.x, dx: o.dx, ball: B.exactAt(w.orbit, w.t).x });
    if (sim.hist.length > MAXHIST) sim.hist.shift();
    // one column of the height–time picture: intensity binned onto NY heights
    const col = new Float32Array(NY), per = (w.N + 1) / NY;
    for (let i = 0; i <= w.N; i++) col[Math.min(NY - 1, Math.floor(i / per))] += o.I[i] / per;
    for (const v of col) sim.Imax = Math.max(sim.Imax, v);
    sim.cols.push({ t: w.t, col });
    if (sim.cols.length > MAXCOL) sim.cols.shift();
  }

  function advance(n) {
    for (let i = 0; i < n; i++) { sim.w.step(DT()); record(); }
    dirty = true;
  }

  // ------------------------------------------------------------- drawing --
  const hexRgb = h => {
    h = h.trim();
    if (h.startsWith('#')) return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    return (h.match(/\d+/g) || [255, 255, 255]).slice(0, 3).map(Number);
  };

  function drawScene() {
    const { ctx, w: W, h } = prep($('cvScene'));
    const w = sim.w, F = frameOf(W, h, [-1, 1], [0, w.X], { l: 40, b: 26 });
    // region the ball can't reach
    ctx.fillStyle = C.pot;
    ctx.fillRect(F.pad.l, F.pad.t, F.iw, F.Y(w.H) - F.pad.t);
    axes(ctx, F, '', 'height x', 3, 6, false);
    hline(ctx, F, w.H, 'apex H (turning point)', C.potline);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);
    // envelope √I (unnormalised) and the string itself, scaled to fit
    const env = new Float64Array(w.N + 1), w2 = w.omega * w.omega;
    let emax = 1e-12;
    for (let i = 0; i <= w.N; i++) { env[i] = Math.sqrt(w.u[i] ** 2 + w.v[i] ** 2 / w2); emax = Math.max(emax, env[i]); }
    const s = 0.8 / emax;
    ctx.save(); clip(ctx, F);
    ctx.fillStyle = C.wave; ctx.globalAlpha = 0.14;
    ctx.beginPath();
    for (let i = 0; i <= w.N; i++) ctx.lineTo(F.X(s * env[i]), F.Y(w.x[i]));
    for (let i = w.N; i >= 0; i--) ctx.lineTo(F.X(-s * env[i]), F.Y(w.x[i]));
    ctx.closePath(); ctx.fill();
    ctx.restore();
    curve(ctx, F, Array.from(w.u, u => s * u), w.x, C.wave, 1.4);
    // the stage-1 ball
    const R = 9, cx = F.X(0), cy = F.Y(B.exactAt(w.orbit, w.t).x) - R;
    ctx.save();
    ctx.strokeStyle = C.card; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.strokeStyle = C.fg; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.restore();
    $('clock').textContent = `t = ${w.t.toFixed(2)}`;
  }

  // Density drawn sideways so its height axis lines up with the string.
  function drawDensity() {
    const { ctx, w: W, h } = prep($('cvDensity'));
    const w = sim.w, now = sim.obs.I, avg = w.timeAverage();
    let rmax = 0;
    for (const v of now) rmax = Math.max(rmax, v);
    for (const v of avg) rmax = Math.max(rmax, v);
    const [xr, yr] = zoom.view([0, ax.max(rmax * 1.08)], [0, w.X]);
    const F = frameOf(W, h, xr, yr, { l: 40, b: 26, rot: rot.on });
    ctx.fillStyle = C.pot;     // above the apex H
    Plot.band(ctx, F, 'y', w.H, w.X);
    axes(ctx, F, 'I', 'height x', 5, 6);
    ctx.save();
    ctx.fillStyle = C.wave; ctx.globalAlpha = 0.22;
    Plot.poly(ctx, F, [[0, 0], ...Array.from(w.x, (x, i) => [now[i], x]), [0, w.X]]);
    ctx.restore();
    curve(ctx, F, now, w.x, C.wave, 1.4);
    curve(ctx, F, sim.single, w.x, C.muted, 1.3, [3, 4]);
    curve(ctx, F, avg, w.x, C.fg, 1.8);
    zoom.finish(ctx, F);
  }

  function drawCompare() {
    const { ctx, w: W, h } = prep($('cvCompare'));
    const w = sim.w, I = sim.obs.I, Q = sim.Q;
    let rmax = 0;
    for (let i = 0; i <= w.N; i++) rmax = Math.max(rmax, I[i], Q[i]);
    const F = frameOf(W, h, [0, rmax * 1.08 || 1], [0, w.X], { l: 40, b: 26, rot: rotC.on });
    ctx.fillStyle = C.pot;     // above the apex H
    Plot.band(ctx, F, 'y', w.H, w.X);
    axes(ctx, F, 'density', 'height x', 5, 6);
    ctx.save();
    ctx.fillStyle = C.wave; ctx.globalAlpha = 0.18;
    Plot.poly(ctx, F, [[0, 0], ...Array.from(w.x, (x, i) => [I[i], x]), [0, w.X]]);
    ctx.restore();
    curve(ctx, F, I, w.x, C.wave, 1.6);
    curve(ctx, F, Q, w.x, C.sch, 1.6);
    $('compareNote').textContent =
      `ħ_eff = c²/ω = ${sim.hEff.toFixed(3)}. Difference now ½∫|I − |ψ|²| dx = ${(100 * sim.dSQ).toFixed(1)} % ` +
      `(0 % = identical). Bounce period ${sim.q.Tcl.toFixed(2)} for both; revival time ${sim.TrevS.toFixed(0)} for the string, ` +
      `${sim.TrevQ.toFixed(0)} for stage 4.`;
  }

  function drawReturn() {
    const { ctx, w: W, h } = prep($('cvReturn'));
    const rows = sim.ret, t1 = Math.max(sim.w.t, 40);
    const F = frameOf(W, h, [0, t1], [0, 1]);
    axes(ctx, F, 't', 'distance', 6, 5);
    // predicted returns: multiples of half of each revival time
    ctx.save(); clip(ctx, F); ctx.setLineDash([2, 4]); ctx.lineWidth = 1.2;
    for (const [T, col] of [[sim.TrevS / 2, C.wave], [sim.TrevQ / 2, C.sch]]) {
      ctx.strokeStyle = col;
      for (let k = 1; k * T <= t1; k++) {
        const X = F.X(k * T);
        ctx.beginPath(); ctx.moveTo(X, F.pad.t); ctx.lineTo(X, F.pad.t + F.ih); ctx.stroke();
      }
    }
    ctx.restore();
    const ts = rows.map(r => r.t);
    curve(ctx, F, ts, rows.map(r => r.sq), C.muted, 1.1, [4, 3]);
    curve(ctx, F, ts, rows.map(r => r.q), C.sch, 1.4);
    curve(ctx, F, ts, rows.map(r => r.s), C.wave, 1.4);
  }

  function drawSpace() {
    const { ctx, w: W, h } = prep($('cvSpace'));
    const w = sim.w, cols = sim.cols, t0 = cols[0].t, t1 = Math.max(cols[cols.length - 1].t, t0 + 1e-9);
    const F = frameOf(W, h, [t0, t1], [0, w.X]);
    // sequential single-hue map: surface → wave colour
    const lo = hexRgb(C.card), hi = hexRgb(C.wave), n = cols.length;
    const img = new ImageData(n, NY), Iref = sim.Imax || 1;
    for (let c = 0; c < n; c++) {
      const col = cols[c].col;
      for (let j = 0; j < NY; j++) {
        const f = Math.sqrt(Math.min(1, col[j] / Iref)), p = 4 * ((NY - 1 - j) * n + c);
        for (let k = 0; k < 3; k++) img.data[p + k] = lo[k] + (hi[k] - lo[k]) * f;
        img.data[p + 3] = 255;
      }
    }
    const off = document.createElement('canvas');
    off.width = n; off.height = NY;
    off.getContext('2d').putImageData(img, 0, 0);
    ctx.save(); clip(ctx, F);   // the image spans t0..t1 × 0..X, wherever that is when zoomed
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, F.X(t0), F.Y(w.X), F.X(t1) - F.X(t0), F.Y(0) - F.Y(w.X));
    ctx.restore();
    axes(ctx, F, 't', 'height x', 6, 6);
    hline(ctx, F, w.H, '', C.potline, [2, 3]);
    const ts = [], xs = [];
    for (let i = 0; i <= 500; i++) { const t = t0 + (t1 - t0) * i / 500; ts.push(t); xs.push(B.exactAt(w.orbit, t).x); }
    curve(ctx, F, ts, xs, C.fg, 1.2, [5, 4]);
  }

  function drawMean() {
    const { ctx, w: W, h } = prep($('cvMean'));
    const w = sim.w, rows = sim.hist, t0 = rows[0].t, t1 = Math.max(w.t, t0 + 2 * w.orbit.T);
    const F = frameOf(W, h, [t0, t1], [0, w.X]);
    axes(ctx, F, 't', 'height', 6, 6);
    ctx.save(); clip(ctx, F);
    ctx.fillStyle = C.wave; ctx.globalAlpha = 0.16;
    ctx.beginPath();
    rows.forEach((r, i) => { const X = F.X(r.t), Y = F.Y(r.x + r.dx); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(F.X(rows[i].t), F.Y(Math.max(0, rows[i].x - rows[i].dx)));
    ctx.closePath(); ctx.fill();
    ctx.restore();
    const ts = rows.map(r => r.t);
    curve(ctx, F, ts, rows.map(r => r.ball), C.fg, 1.2, [5, 4]);
    curve(ctx, F, ts, rows.map(r => r.x), C.wave, 2.4);
  }

  function updateTable() {
    const w = sim.w, o = sim.obs, ex = B.exactAt(w.orbit, w.t);
    const rows = [
      ['height ⟨x⟩', o.x, ex.x],
      ['width Δx', o.dx, 0],
      ['share above the apex H (%)', 100 * o.above, 0],
      ['energy kept E/E₀', o.Ekept, 1],
    ];
    $('obsBody').innerHTML = rows.map(([lab, a, b]) =>
      `<tr><td>${lab}</td><td>${fmt(a, lab.startsWith('energy') ? 5 : 3)}</td><td>${fmt(b)}</td></tr>`).join('');
    const hEff = w.c * w.c / w.omega;
    $('obsNote').textContent =
      `Carrier ω = 2πc/λ₀ = ${w.omega.toFixed(1)}; Airy length at the turning point ℓ = (c²H/ω²)^⅓ = ${w.ell.toFixed(3)}. ` +
      `The ray–particle map p = (c²/ω)k acts like an effective ħ = c²/ω = ${hEff.toFixed(3)}: ` +
      `smaller λ₀ means smaller ħ_eff and a packet that behaves more like the ball. ` +
      `The leapfrog integrator keeps E within a fraction of a percent; it oscillates rather than drifts.`;
  }

  function render() { drawScene(); drawDensity(); drawSpace(); drawMean(); drawCompare(); drawReturn(); updateTable(); }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    ax = Plot.axisControl('ax', () => { dirty = true; });
    zoom = Plot.zoomable($('cvDensity'), () => { dirty = true; }, 'zoom-reset');
    rot = Plot.rotateButton($('cvDensity'), () => { dirty = true; }, zoom);
    rotC = Plot.rotateButton($('cvCompare'), () => { dirty = true; });
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        if (!el.hasAttribute('data-noreset')) reset();
      });
    });
    $('btnPlay').addEventListener('click', () => {
      running = !running;
      $('btnPlay').textContent = running ? 'Pause' : 'Play';
    });
    $('btnStep').addEventListener('click', () => {
      running = false; $('btnPlay').textContent = 'Play';
      advance(1);
    });
    $('btnReset').addEventListener('click', reset);
    const redraw = () => { readColors(); dirty = true; };
    window.addEventListener('resize', redraw);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
    reset();
    requestAnimationFrame(loop);
  }

  function loop() {
    if (running) advance(S.speed);
    if (dirty) { render(); dirty = false; }
    requestAnimationFrame(loop);
  }

  init();
})();
