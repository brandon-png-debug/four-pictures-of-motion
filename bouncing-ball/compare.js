'use strict';
/* compare.js — stage 7: the classical cloud, Schrödinger and the path integral, two at a time */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const NB = 90, MAXHIST = 30000;

  const S = { h0: 8, v0: 0, g: 1, sigma: 0.5, hbar: 1, eps: 0.05, speed: 4, n: 20000 };
  const sim = {};
  let running = true, dirty = true;
  const rot = {};
  const setSlider = (key, value) => Plot.setSlider(S, key, value);

  // The three pictures and the three pairs. Each pair line is drawn in both pictures' colours.
  const PIC = {
    ens: { name: 'classical cloud', col: () => C.ens },
    sch: { name: 'Schrödinger', col: () => C.sch },
    pi: { name: 'path integral', col: () => C.pi },
  };
  const PAIRS = [
    { a: 'ens', b: 'sch', cv: 'cvES', note: 'noteES' },
    { a: 'sch', b: 'pi', cv: 'cvSP', note: 'noteSP' },
    { a: 'ens', b: 'pi', cv: 'cvEP', note: 'noteEP' },
  ];
  const key = p => p.a + p.b;

  // ---------------------------------------------------------- simulation --
  function reset() {
    const q = sim.q = new B.Bouncer(S.h0, S.v0, S.g, S.hbar, S.sigma);
    sim.sb = new B.SlicedBouncer(S.h0, S.v0, S.g, S.hbar, S.sigma, S.eps, q.X);
    // the classical twin of the packet: Δx = σ, Δp = ħ/2σ (as on stages 3 and 6)
    sim.cloud = new B.Ensemble(S.n, S.h0, S.v0, S.sigma, S.hbar / (2 * S.sigma), S.g);
    sim.yTop = Math.min(q.X, Math.max(q.orbit.H, q.Emean / S.g) + Math.max(4 * q.dE / S.g, 3 * q.ell) + 1);
    sim.bw = sim.yTop / NB;
    sim.yc = Array.from({ length: NB }, (_, j) => (j + 0.5) * sim.bw);
    sim.hist = []; sim.maxD = { enssch: 0, schpi: 0, enspi: 0 };
    measure();
    $('piInfo').textContent = `Each slice sums over ${sim.sb.N - 1} heights (and their mirror images) for each of ` +
      `${sim.sb.N - 1} heights.`;
    $('schInfo').textContent = `Computed exactly from ${q.M} Airy energy levels, so it has no time step and nothing to ` +
      `tune. Bounce period ${q.Tcl.toFixed(2)}, revival time T_rev = ${q.Trev.toFixed(0)}.`;
    dirty = true;
  }

  // Probability in each of NB bins over [0, yTop], from a density on a grid: the
  // cumulative integral (trapezoid) read off at the bin edges, so no grid/bin aliasing.
  function binGrid(x, rho, dx) {
    const n = x.length, cum = new Float64Array(n);
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + 0.5 * (rho[i - 1] + rho[i]) * dx;
    const at = y => { const s = Math.min(n - 1, y / dx), i = Math.min(n - 2, Math.floor(s)), u = s - i; return cum[i] * (1 - u) + cum[i + 1] * u; };
    const m = new Float64Array(NB);
    for (let j = 0; j < NB; j++) m[j] = at((j + 1) * sim.bw) - at(j * sim.bw);
    return norm1(m);
  }
  function norm1(m) { let s = 0; for (const v of m) s += v; for (let j = 0; j < m.length; j++) m[j] /= s || 1; return m; }
  const tv = (a, b) => { let s = 0; for (let j = 0; j < NB; j++) s += Math.abs(a[j] - b[j]); return 0.5 * s; };

  function measure() {
    const q = sim.q, sb = sim.sb, cl = sim.cloud;
    q.setTime(sb.t); cl.step(sb.t - cl.t);
    sim.rq = Array.from(q.re, (r, i) => r * r + q.im[i] ** 2);
    sim.rp = sb.density();
    const m = sim.m = {
      ens: norm1(cl.histogram(sim.yTop, NB).map(v => v * sim.bw)),
      sch: binGrid(q.x, sim.rq, q.dx),
      pi: binGrid(sb.x, sim.rp, sb.dx),
    };
    // sampling noise of a histogram of N balls: E|m̂ − m| ≈ √(2m(1 − m)/πn) per bin
    let floor = 0;
    for (const v of m.ens) floor += Math.sqrt(2 * v * (1 - v) / (Math.PI * S.n));
    sim.floor = 0.5 * floor;
    const row = { t: sb.t, floor: sim.floor, x: {} };
    for (const p of PAIRS) { const d = tv(m[p.a], m[p.b]); row[key(p)] = d; sim.maxD[key(p)] = Math.max(sim.maxD[key(p)], d); }
    sim.obs = { ens: cl.observables(), sch: q.observables(), pi: sb.observables() };
    for (const k in PIC) row.x[k] = sim.obs[k].x;
    row.ball = B.exactAt(q.orbit, sb.t).x;
    sim.hist.push(row);
    if (sim.hist.length > MAXHIST) sim.hist.splice(0, sim.hist.length - MAXHIST);
  }

  function advance() {
    for (let i = 0; i < S.speed; i++) sim.sb.slice();
    measure();
    dirty = true;
  }

  // ------------------------------------------------------------- drawing --
  // a line in picture a's colour with picture b's colour dashed over it
  function pairCurve(ctx, F, xs, ys, p, lw = 2.2) {
    curve(ctx, F, xs, ys, PIC[p.a].col(), lw);
    curve(ctx, F, xs, ys, PIC[p.b].col(), lw, [7, 7]);
  }

  function drawDistance() {
    const { ctx, w, h } = prep($('cvDist'));
    const rows = sim.hist, q = sim.q, t1 = Math.max(sim.sb.t, 4 * q.Tcl);
    let ymax = 0.05;
    for (const r of rows) for (const p of PAIRS) ymax = Math.max(ymax, r[key(p)]);
    const F = frameOf(w, h, [0, t1], [0, Math.min(1, ymax * 1.1)]);
    axes(ctx, F, 't', 'distance D', 6, 5);
    for (const [tt, lab] of [[q.Trev / 2, 'T_rev/2'], [q.Trev, 'T_rev']]) {
      if (tt > t1) continue;
      ctx.save(); ctx.strokeStyle = C.muted; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(F.X(tt), F.pad.t); ctx.lineTo(F.X(tt), F.pad.t + F.ih); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(lab, F.X(tt) + 4, F.pad.t + 12); ctx.restore();
    }
    const ts = rows.map(r => r.t);
    curve(ctx, F, ts, rows.map(r => r.floor), C.muted, 1.2, [3, 3]);
    // cloud vs. Schrödinger is drawn wide underneath: cloud vs. path integral lies almost on top of it
    PAIRS.forEach((p, i) => { if (!Plot.off(key(p))) pairCurve(ctx, F, ts, rows.map(r => r[key(p)]), p, i === 0 ? 4.5 : 2); });
    $('clock').textContent = `t = ${sim.sb.t.toFixed(2)}`;
  }

  // densities sideways (height up), like stages 3 and 6
  function densityFrame(cvId, list) {
    const { ctx, w, h } = prep($(cvId));
    const dens = list.map(k => k === 'ens' ? Array.from(sim.m.ens, v => v / sim.bw) : k === 'sch' ? sim.rq : sim.rp);
    let rmax = 0;
    for (const d of dens) for (const v of d) rmax = Math.max(rmax, v);
    const F = frameOf(w, h, [0, rmax * 1.08], [0, sim.yTop], { l: 40, b: 26, rot: rot[cvId] && rot[cvId].on });
    ctx.fillStyle = C.pot;     // above the stage-1 ball's apex
    Plot.band(ctx, F, 'y', sim.q.orbit.H, sim.yTop);
    axes(ctx, F, 'ρ', 'height x', 5, 6);
    list.forEach((k, i) => {
      const xs = k === 'ens' ? sim.yc : k === 'sch' ? sim.q.x : sim.sb.x;
      if (i === 0 && list.length === 2) {          // the first picture lightly filled
        ctx.save(); ctx.fillStyle = PIC[k].col(); ctx.globalAlpha = 0.16;
        Plot.poly(ctx, F, [[0, 0], ...Array.from(xs, (x, j) => [dens[i][j], x]), [0, xs[xs.length - 1]]]);
        ctx.restore();
      }
      curve(ctx, F, dens[i], xs, PIC[k].col(), k === 'pi' ? 2 : 2.2, k === 'pi' ? [7, 5] : null);
    });
  }

  function drawPairs() {
    for (const p of PAIRS) {
      densityFrame(p.cv, [p.a, p.b]);
      const d = sim.hist[sim.hist.length - 1][key(p)];
      $(p.note).textContent = `D = ${d.toFixed(3)} now, largest so far ${sim.maxD[key(p)].toFixed(3)}` +
        (p.a === 'ens' ? ` (sampling-noise floor ≈ ${sim.floor.toFixed(3)}).` : '.');
    }
  }

  function drawMeans() {
    const { ctx, w, h } = prep($('cvMeans'));
    const rows = sim.hist, t1 = Math.max(sim.sb.t, 4 * sim.q.Tcl);
    const F = frameOf(w, h, [0, t1], [0, sim.yTop]);
    axes(ctx, F, 't', '⟨x⟩', 6, 6);
    const ts = rows.map(r => r.t);
    curve(ctx, F, ts, rows.map(r => r.ball), C.muted, 1, [2, 3]);
    curve(ctx, F, ts, rows.map(r => r.x.ens), C.ens, 2.2);
    curve(ctx, F, ts, rows.map(r => r.x.sch), C.sch, 2.2);
    curve(ctx, F, ts, rows.map(r => r.x.pi), C.pi, 2, [7, 5]);
  }

  function tables() {
    const o = sim.obs, last = sim.hist[sim.hist.length - 1];
    $('picBody').innerHTML = ['ens', 'sch', 'pi'].map(k =>
      `<tr><td><i class="dot ${k}"></i> ${PIC[k].name}</td><td>${fmt(o[k].x)}</td><td>${fmt(o[k].dx)}</td>` +
      `<td>${k === 'ens' ? S.n + ' balls' : fmt(o[k].norm, 6)}</td></tr>`).join('');
    $('pairBody').innerHTML = PAIRS.map(p =>
      `<tr><td>${PIC[p.a].name} vs. ${PIC[p.b].name}</td><td>${fmt(last[key(p)])}</td><td>${fmt(sim.maxD[key(p)])}</td>` +
      `<td>${fmt(Math.abs(o[p.a].x - o[p.b].x))}</td></tr>`).join('');
  }

  function render() {
    drawDistance(); drawPairs();
    densityFrame('cvAll', ['ens', 'sch', 'pi']);
    drawMeans(); tables();
  }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    for (const id of ['cvES', 'cvSP', 'cvEP', 'cvAll']) rot[id] = Plot.rotateButton($(id), () => { dirty = true; });
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        if (!('noreset' in el.dataset)) reset();
      });
    });
    $('btnPlay').addEventListener('click', () => {
      running = !running;
      $('btnPlay').textContent = running ? 'Pause' : 'Play';
    });
    $('btnStep').addEventListener('click', advance);
    $('btnReset').addEventListener('click', reset);
    const redraw = () => { readColors(); dirty = true; };
    window.addEventListener('resize', redraw);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
    reset();
    requestAnimationFrame(loop);
  }

  function loop() {
    if (running) advance();
    if (dirty) { render(); dirty = false; }
    requestAnimationFrame(loop);
  }

  // test hook: run n frames without animation, and read the latest numbers
  window.__compare = {
    run(n) { for (let i = 0; i < n; i++) advance(); render(); },
    get last() { return sim.hist[sim.hist.length - 1]; }, get maxD() { return sim.maxD; },
    get q() { return sim.q; }, get hist() { return sim.hist; },
  };

  init();
})();
