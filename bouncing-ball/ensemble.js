'use strict';
/* ensemble.js — stage 3: a cloud of perfectly elastic balls */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, hline, clip, ball, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const NB = 100, MAXHIST = 6000, MAXDRAW = 4000, NCOL = 32;

  const S = { h0: 8, v0: 0, g: 1, sx: 0.5, sp: 1, n: 4000, dt: 0.05, speed: 3 };
  const sim = {};
  let running = true, dirty = true, ax = null, zoom = null, rot = null;   // ax: density-axis range; zoom: drag-to-zoom on it; rot: axes swapped
  const setSlider = (key, value) => Plot.setSlider(S, key, value);

  // Sequential blue ramp (reference palette steps), light → dark on a light
  // surface and dark → light on a dark one, so high energy always has the most contrast.
  const RAMP_LIGHT = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#104281'];
  const RAMP_DARK = ['#184f95', '#256abf', '#3987e5', '#6da7ec', '#b7d3f6'];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function rampColor(f) {
    const r = C.dark ? RAMP_DARK : RAMP_LIGHT, s = Math.min(0.9999, Math.max(0, f)) * (r.length - 1);
    const i = Math.floor(s), u = s - i, a = hex(r[i]), b = hex(r[i + 1]);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * u)).join(',')})`;
  }

  // ---------------------------------------------------------- simulation --
  function reset() {
    ax.reset(); zoom.reset();
    const e = sim.ens = new B.Ensemble(S.n, S.h0, S.v0, S.sx, S.sp, S.g);
    sim.orbit = B.orbit(S.h0, S.v0, S.g);
    // colour bucket per ball from its energy rank, so the ramp is used evenly
    const order = Array.from({ length: S.n }, (_, i) => i).sort((a, b) => e.E[a] - e.E[b]);
    sim.bucket = new Uint8Array(S.n);
    order.forEach((i, r) => { sim.bucket[i] = Math.floor(r / S.n * NCOL); });
    // vertical extent: the 99.5th-percentile apex of the cloud
    const Hs = order.map(i => e.H[i]);
    sim.yTop = 1.08 * Math.max(sim.orbit.H, Hs[Math.floor(0.995 * (S.n - 1))]);
    sim.longTime = e.longTimeDensity(sim.yTop, NB);     // predicted limit: only used to cap the axis
    // running time average of the histogram: Σ h(t)·Δt / t, accumulated as the balls move
    sim.avgSum = new Float64Array(NB); sim.avgT = 0;
    sim.single = Array.from({ length: NB }, (_, j) =>
      B.classicalBinMass(j * sim.yTop / NB, (j + 1) * sim.yTop / NB, sim.orbit.H) / (sim.yTop / NB));
    sim.stride = Math.max(1, Math.ceil(S.n / MAXDRAW));
    sim.hist = [];
    record();
    dirty = true;
  }

  function record() {
    const o = sim.ens.observables();
    sim.obs = o;
    sim.hist.push({ t: sim.ens.t, x: o.x, dx: o.dx, single: B.exactAt(sim.orbit, sim.ens.t).x });
    if (sim.hist.length > MAXHIST) sim.hist.shift();
  }

  function advance(n) {
    for (let i = 0; i < n; i++) {
      sim.ens.step(S.dt); record();
      const h = sim.ens.histogram(sim.yTop, NB);
      for (let j = 0; j < NB; j++) sim.avgSum[j] += h[j] * S.dt;
      sim.avgT += S.dt;
    }
    dirty = true;
  }

  // ------------------------------------------------------------- drawing --
  // Draw the (sub-sampled) balls in colour batches: fn(i) → [px, py]
  function drawCloud(ctx, F, fn, r) {
    const e = sim.ens, colors = Array.from({ length: NCOL }, (_, k) => rampColor((k + 0.5) / NCOL));
    const byCol = Array.from({ length: NCOL }, () => []);
    for (let i = 0; i < e.n; i += sim.stride) byCol[sim.bucket[i]].push(i);
    ctx.save(); clip(ctx, F);
    byCol.forEach((list, k) => {
      ctx.fillStyle = colors[k];
      ctx.beginPath();
      for (const i of list) { const [px, py] = fn(i); ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, 2 * Math.PI); }
      ctx.fill();
    });
    ctx.restore();
  }

  function drawScene() {
    const { ctx, w, h } = prep($('cvScene'));
    const F = frameOf(w, h, [0, 1], [0, sim.yTop], { l: 40, b: 26 });
    axes(ctx, F, '', 'height x', 3, 6, false);
    hline(ctx, F, sim.orbit.H, 'apex H₀', C.potline);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);
    const e = sim.ens, r = sim.stride > 1 || e.n > 1500 ? 2 : 2.8;
    drawCloud(ctx, F, i => [F.X(0.04 + 0.92 * e.lane[i]), F.Y(e.x[i]) - r], r);
    // the single stage-1 ball
    const R = 10, cx = F.X(0.5), cy = F.Y(B.exactAt(sim.orbit, e.t).x) - R;
    ctx.save();
    ctx.strokeStyle = C.card; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.strokeStyle = C.fg; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.restore();
    $('clock').textContent = `t = ${e.t.toFixed(2)}`;
  }

  // Density drawn sideways so its height axis lines up with the scene.
  function drawDensity() {
    const { ctx, w, h } = prep($('cvDensity'));
    const now = sim.ens.histogram(sim.yTop, NB), bw = sim.yTop / NB;
    const ys = Array.from({ length: NB }, (_, j) => (j + 0.5) * bw);
    const avg = sim.avgT > 0 ? Array.from(sim.avgSum, v => v / sim.avgT) : now;
    let rmax = 0;
    for (const v of avg) rmax = Math.max(rmax, v);
    for (const v of now) rmax = Math.max(rmax, v);
    rmax = Math.min(rmax, 3 * Math.max(...sim.longTime)) * 1.08;
    const [xr, yr] = zoom.view([0, ax.max(rmax)], [0, sim.yTop]);
    const F = frameOf(w, h, xr, yr, { l: 40, b: 26, rot: rot.on });
    axes(ctx, F, 'ρ', 'height x', 5, 6);
    ctx.save(); clip(ctx, F);
    ctx.fillStyle = C.exact; ctx.globalAlpha = 0.28;
    for (let j = 0; j < NB; j++) Plot.rect(ctx, F, 0, now[j], j * bw, (j + 1) * bw);
    ctx.restore();
    curve(ctx, F, now, ys, C.exact, 1.6);
    curve(ctx, F, sim.single, ys, C.muted, 1.3, [3, 4]);
    curve(ctx, F, avg, ys, C.fg, 1.8, [6, 4]);
    zoom.finish(ctx, F);
  }

  function drawPhase() {
    const { ctx, w, h } = prep($('cvPhase'));
    const pm = 1.1 * Math.sqrt(2 * S.g * sim.yTop);
    const F = frameOf(w, h, [0, sim.yTop], [-pm, pm]);
    axes(ctx, F, 'x', 'p', 6, 6);
    const e = sim.ens;
    drawCloud(ctx, F, i => [F.X(e.x[i]), F.Y(e.v[i])], 1.6);
    const o = sim.orbit, xs = [], up = [];
    for (let i = 0; i <= 300; i++) { const x = o.H * i / 300; xs.push(x); up.push(Math.sqrt(2 * o.g * (o.H - x))); }
    curve(ctx, F, xs, up, C.fg, 1.3, [5, 4]);
    curve(ctx, F, xs, up.map(p => -p), C.fg, 1.3, [5, 4]);
  }

  function drawMean() {
    const { ctx, w, h } = prep($('cvMean'));
    const rows = sim.hist, t0 = rows[0].t, t1 = Math.max(sim.ens.t, t0 + 2 * sim.orbit.T);
    const F = frameOf(w, h, [t0, t1], [0, sim.yTop]);
    axes(ctx, F, 't', 'height', 6, 6);
    const ts = rows.map(r => r.t);
    // ± Δx band
    ctx.save(); clip(ctx, F);
    ctx.fillStyle = C.exact; ctx.globalAlpha = 0.16;
    ctx.beginPath();
    rows.forEach((r, i) => { const X = F.X(r.t), Y = F.Y(r.x + r.dx); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
    for (let i = rows.length - 1; i >= 0; i--) ctx.lineTo(F.X(rows[i].t), F.Y(Math.max(0, rows[i].x - rows[i].dx)));
    ctx.closePath(); ctx.fill();
    ctx.restore();
    hline(ctx, F, sim.obs.xInf, 'long-time ⟨x⟩', C.muted, [3, 4]);
    curve(ctx, F, ts, rows.map(r => r.single), C.fg, 1.2, [5, 4]);
    curve(ctx, F, ts, rows.map(r => r.x), C.exact, 2.4);
  }

  function updateTable() {
    const o = sim.obs, ex = B.exactAt(sim.orbit, sim.ens.t), E1 = S.g * sim.orbit.H;
    const rows = [
      ['⟨x⟩', o.x, o.xInf, ex.x],
      ['Δx', o.dx, o.dxInf, 0],
      ['⟨p⟩', o.p, 0, ex.v],
      ['Δp', o.dp, o.dpInf, 0],
      ['⟨E⟩', o.E, o.E, E1],
      ['ΔE', o.dE, o.dE, 0],
      ['⟨T⟩ (period)', o.T, o.T, sim.orbit.T],
      ['ΔT', o.dT, o.dT, 0],
    ];
    $('obsBody').innerHTML = rows.map(([lab, ...v]) =>
      `<tr><td>${lab}</td>${v.map(x => `<td>${fmt(x)}</td>`).join('')}</tr>`).join('');
    // After n bounces the balls' timing spreads by nΔT; the oscillation of ⟨x⟩
    // fades like exp(−(2πnΔT/⟨T⟩)²/2), i.e. over about ⟨T⟩/(2πΔT) bounces.
    const k = o.dT > 0 ? o.T / (2 * Math.PI * o.dT) : Infinity;
    $('obsNote').textContent =
      `Δx·Δp now = ${(o.dx * o.dp).toFixed(3)} (started at ${(S.sx * S.sp).toFixed(3)}; ħ/2 = 0.5). ` +
      (Number.isFinite(k)
        ? `The spread of periods ΔT makes the bounces of ⟨x⟩ fade over about ⟨T⟩/(2πΔT) ≈ ${k.toFixed(1)} bounces ` +
          `(t ≈ ${(k * o.T).toFixed(0)}) and die out a few times later. Every ball conserves its energy, so ⟨E⟩ and ΔE never change.`
        : 'All balls have the same energy, so they stay in step forever.');
  }

  function render() { drawScene(); drawDensity(); drawPhase(); drawMean(); updateTable(); }

  // ------------------------------------------------------------ controls --
  function applyLock() {
    const locked = $('lock').checked;
    $('in-sp').disabled = locked;
    if (locked) setSlider('sp', Math.min(3, 1 / (2 * Math.max(S.sx, 1e-3))));
  }

  function init() {
    readColors();
    ax = Plot.axisControl('ax', () => { dirty = true; });
    zoom = Plot.zoomable($('cvDensity'), () => { dirty = true; }, 'zoom-reset');
    rot = Plot.rotateButton($('cvDensity'), () => { dirty = true; }, zoom);
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        if (el.dataset.key === 'sx') applyLock();
        if (!el.hasAttribute('data-noreset')) reset();
      });
    });
    $('lock').addEventListener('change', () => { applyLock(); reset(); });
    applyLock();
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
