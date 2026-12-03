'use strict';
/* app.js — controls, simulation loop and canvas plotting */
(() => {
  const P = Physics;
  const N = 1024, L = 40, DT = 0.01, ABS = 0.08;
  const grid = P.makeGrid(N, L);
  const mask = P.makeMask(grid, ABS);
  const $ = id => document.getElementById(id);

  // Sensible starting conditions for each potential
  const PRESETS = {
    free:       { s: 0,   x0: -8, p0: 2,   sigma: 1 },
    harmonic:   { s: 0.5, x0: -6, p0: 0,   sigma: 1 },
    barrier:    { s: 2.5, x0: -7, p0: 2,   sigma: 1.2 },
    doublewell: { s: 1.5, x0: -3, p0: 1,   sigma: 0.7 },
    box:        { s: 8,   x0: -1.5, p0: 3, sigma: 0.6 },
  };

  const S = {
    pot: 'harmonic', ...PRESETS.harmonic, hbar: 1, m: 1,
    c: 2, kappa: 1, nEns: 4000, eps: 0.05, speed: 4,
    pxa: -2, pxb: 2, pT: 2, pM: 400, pA: 0.6,
    mcPot: 'doublewell', beta: 6, slices: 64, sweeps: 20,
  };
  const show = { wave: true, ens: true, sch: true, pi: true };
  const sim = {};
  let running = true, dirty = true, mcDirty = true, mcRunning = false, mcTimer = 0;

  // ------------------------------------------------------------- colours --
  const C = {};
  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    for (const k of ['fg', 'muted', 'grid', 'border', 'card', 'wave', 'ens', 'sch', 'pi', 'pot', 'potline', 'absorb'])
      C[k] = cs.getPropertyValue('--c-' + k).trim();
  }

  // -------------------------------------------------------- plot helpers --
  function prep(cv) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function frameOf(w, h, xr, yr, pad) {
    pad = Object.assign({ l: 48, r: 12, t: 10, b: 30 }, pad);
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    return {
      X: x => pad.l + (x - xr[0]) / (xr[1] - xr[0]) * iw,
      Y: y => pad.t + ih - (y - yr[0]) / (yr[1] - yr[0]) * ih,
      pad, iw, ih, xr, yr,
    };
  }

  function ticks(a, b, n = 6) {
    const raw = (b - a) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
    for (let v = Math.ceil(a / st) * st; v <= b + 1e-9 * st; v += st) out.push(+v.toFixed(10));
    return out;
  }

  function axes(ctx, F, xlabel, ylabel, nx = 8, ny = 5) {
    ctx.save();
    ctx.font = '11px system-ui, sans-serif';
    ctx.strokeStyle = C.grid; ctx.fillStyle = C.muted; ctx.lineWidth = 1;
    const { pad, iw, ih } = F;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const t of ticks(F.xr[0], F.xr[1], nx)) {
      const X = Math.round(F.X(t)) + 0.5;
      ctx.beginPath(); ctx.moveTo(X, pad.t); ctx.lineTo(X, pad.t + ih); ctx.stroke();
      ctx.fillText(String(+t.toPrecision(4)), X, pad.t + ih + 4);
    }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const t of ticks(F.yr[0], F.yr[1], ny)) {
      const Y = Math.round(F.Y(t)) + 0.5;
      ctx.beginPath(); ctx.moveTo(pad.l, Y); ctx.lineTo(pad.l + iw, Y); ctx.stroke();
      ctx.fillText(String(+t.toPrecision(3)), pad.l - 5, Y);
    }
    ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    if (xlabel) ctx.fillText(xlabel, pad.l + iw, pad.t + ih + 28);
    if (ylabel) {
      ctx.translate(12, pad.t + ih / 2); ctx.rotate(-Math.PI / 2);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(ylabel, 0, 0);
    }
    ctx.restore();
  }

  function curve(ctx, F, xs, ys, color, lw = 2, dash = null) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(F.pad.l, F.pad.t, F.iw, F.ih); ctx.clip();
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i];
      if (!Number.isFinite(y)) { pen = false; continue; }
      const X = F.X(xs[i]), Y = F.Y(y);
      if (pen) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); pen = true; }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Potential drawn as a filled silhouette scaled so that Vscale ↦ ymax
  function potential(ctx, F, xs, Vs, Vscale, ymax) {
    const ys = Array.from(Vs, v => Math.min(v / Vscale * ymax, ymax * 1.02));
    ctx.save();
    ctx.beginPath(); ctx.rect(F.pad.l, F.pad.t, F.iw, F.ih); ctx.clip();
    ctx.beginPath();
    ctx.moveTo(F.X(xs[0]), F.Y(0));
    for (let i = 0; i < xs.length; i++) ctx.lineTo(F.X(xs[i]), F.Y(ys[i]));
    ctx.lineTo(F.X(xs[xs.length - 1]), F.Y(0));
    ctx.closePath();
    ctx.fillStyle = C.pot; ctx.fill();
    ctx.restore();
    curve(ctx, F, xs, ys, C.potline, 1.2);
  }

  const fmt = (v, d = 3) => Number.isFinite(v) ? v.toFixed(d) : '—';

  // ---------------------------------------------------------- simulation --
  function potFns() {
    const pot = P.POTENTIALS[S.pot];
    // box walls sit on grid points; use the snapped width so V matches them
    const s = pot.wall ? 2 * P.boxHalfWidth(grid, pot.wall(S.s)) : S.s;
    return { V: x => pot.V(x, s), dV: x => pot.dV(x, s), d2V: x => pot.d2V(x, s) };
  }

  function resetSim() {
    const { V, dV } = potFns();
    const Vx = grid.x.map(V);
    const psi = P.gaussianPacket(grid, S.x0, S.p0, S.sigma, S.hbar);
    const pot = P.POTENTIALS[S.pot];
    const box = sim.box = pot.wall ? P.makeBox(grid, pot.wall(S.s)) : null;
    if (box) {   // cut the packet to the box and renormalise
      box.soften(psi.re, psi.im);
      let n = 0;
      for (let i = 0; i < N; i++) n += psi.re[i] * psi.re[i] + psi.im[i] * psi.im[i];
      const f = 1 / Math.sqrt(n * grid.dx || 1);
      for (let i = 0; i < N; i++) { psi.re[i] *= f; psi.im[i] *= f; }
    }
    sim.Vx = Vx;
    sim.sch = new P.Schrodinger(grid, Vx, S.hbar, S.m, DT, mask, box);
    sim.sch.load(psi.re, psi.im);
    sim.pi = new P.PathIntegral(grid, Vx, S.hbar, S.m, S.eps, DT, mask, box);
    sim.pi.load(psi.re, psi.im);
    sim.ens = new P.Ensemble(S.nEns, S.x0, S.p0, S.sigma, S.hbar, S.m, V, dV, L, ABS, box ? box.a : Infinity);
    sim.wave = new P.ClassicalWave(grid, Vx, S.c, S.kappa, S.x0, S.p0, S.sigma, S.hbar, DT, ABS, box);
    sim.t = 0;
    sim.series = [];
    sim.yMax = 0;
    measure();
    sim.E0 = sim.obs.sch.E;
    sim.pmax = Math.max(3, Math.abs(S.p0) + 4 * S.hbar / (2 * S.sigma), Math.sqrt(2 * S.m * Math.max(sim.obs.ens.E, 0.5)) * 1.25);
    $('piInfo').textContent =
      `Slice ε = ${sim.pi.eps.toFixed(2)} (${(sim.pi.eps / DT).toFixed(0)} steps). ` +
      (box
        ? `Box of width ${(2 * box.a).toFixed(2)}: each slice sums over all ${sim.pi.nIn} points x′ inside, ` +
          `with the kernel's mirror images making ψ vanish at the walls.`
        : `Each slice sums over ${2 * sim.pi.M + 1} intermediate points x′ (|x−x′| ≤ ${(sim.pi.M * grid.dx).toFixed(2)}).`) +
      (sim.pi.eps > S.eps + 1e-9 ? ' ε was raised so the kernel spans enough grid points at this ħ.' : '');
    dirty = true;
  }

  function measure() {
    sim.obs = {
      wave: sim.wave.observables(), ens: sim.ens.observables(),
      sch: sim.sch.observables(), pi: sim.pi.observables(),
    };
    sim.series.push({ t: sim.t, o: sim.obs });
    if (sim.series.length > 3000) sim.series.shift();
  }

  function advance(n) {
    for (let i = 0; i < n; i++) {
      sim.sch.step();
      sim.pi.tick();
      sim.ens.step(DT);
      sim.wave.step();
      sim.t += DT;
    }
    measure();
    dirty = true;
  }

  // ------------------------------------------------------- main drawings --
  const HB = 200;  // ensemble histogram bins
  const hbX = Float64Array.from({ length: HB }, (_, j) => -L / 2 + (j + 0.5) * L / HB);

  function drawDensity() {
    const { ctx, w, h } = prep($('cvDensity'));
    const dS = sim.sch.density(), dP = sim.pi.density(), dW = sim.wave.density();
    const dE = sim.ens.histogram(-L / 2, L / 2, HB);
    let peak = 0;
    const consider = (on, arr) => { if (on) for (const v of arr) if (v > peak) peak = v; };
    consider(show.sch, dS); consider(show.pi, dP); consider(show.wave, dW); consider(show.ens, dE);
    sim.yMax = Math.max(peak * 1.15, sim.yMax * 0.995, 0.05);
    const F = frameOf(w, h, [-L / 2, L / 2], [0, sim.yMax], { r: 16 });

    ctx.fillStyle = C.absorb;
    ctx.fillRect(F.X(-L / 2), F.pad.t, F.X(-L / 2 + ABS * L) - F.X(-L / 2), F.ih);
    ctx.fillRect(F.X(L / 2 - ABS * L), F.pad.t, F.X(L / 2) - F.X(L / 2 - ABS * L), F.ih);
    axes(ctx, F, 'x', 'density');

    const Eref = Math.max(sim.E0, 0.2), Vscale = 1.6 * Eref;
    if (S.pot !== 'free') potential(ctx, F, grid.x, sim.Vx, Vscale, sim.yMax);
    const yE = Eref / Vscale * sim.yMax;
    ctx.save();
    ctx.setLineDash([3, 4]); ctx.strokeStyle = C.potline; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(F.pad.l, F.Y(yE)); ctx.lineTo(F.pad.l + F.iw, F.Y(yE)); ctx.stroke();
    ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('⟨E⟩', F.pad.l + F.iw - 4, F.Y(yE) - 4);
    ctx.restore();

    if (show.wave) curve(ctx, F, grid.x, dW, C.wave, 2);
    if (show.ens) curve(ctx, F, hbX, dE, C.ens, 1.6);
    if (show.sch) curve(ctx, F, grid.x, dS, C.sch, 2.6);
    if (show.pi) curve(ctx, F, grid.x, dP, C.pi, 2, [7, 5]);

    $('clock').textContent = `t = ${sim.t.toFixed(2)}   (path integral: ${sim.pi.time.toFixed(2)})`;
  }

  function drawPhase() {
    const { ctx, w, h } = prep($('cvPhase'));
    const xr = [-L / 2 + ABS * L, L / 2 - ABS * L], pr = [-sim.pmax, sim.pmax];
    const F = frameOf(w, h, xr, pr);
    axes(ctx, F, 'x', 'p', 6, 6);
    const { V } = potFns();

    // energy contours p = ±√(2m(E − V))
    const Em = Math.max(sim.obs.ens.E || sim.E0, 0.3);
    const levels = [0.25, 0.5, 1, 1.5, 2, 3].map(f => f * Em);
    const xs = [];
    for (let x = xr[0]; x <= xr[1]; x += 0.04) xs.push(x);
    for (const E of levels) {
      const up = xs.map(x => E > V(x) ? Math.sqrt(2 * S.m * (E - V(x))) : NaN);
      const color = E === Em ? C.potline : C.grid;
      curve(ctx, F, xs, up, color, E === Em ? 1.4 : 1);
      curve(ctx, F, xs, up.map(p => -p), color, E === Em ? 1.4 : 1);
    }

    // ensemble scatter
    const ens = sim.ens, stride = Math.max(1, Math.floor(ens.n / 3000));
    ctx.save();
    ctx.beginPath(); ctx.rect(F.pad.l, F.pad.t, F.iw, F.ih); ctx.clip();
    ctx.fillStyle = C.ens; ctx.globalAlpha = 0.45;
    for (let i = 0; i < ens.n; i += stride) {
      if (!ens.alive[i]) continue;
      ctx.fillRect(F.X(ens.x[i]) - 1, F.Y(ens.p[i]) - 1, 2, 2);
    }
    ctx.globalAlpha = 1;

    // quantum centroid ± spread
    const o = sim.obs.sch;
    if (Number.isFinite(o.x)) {
      const cx = F.X(o.x), cy = F.Y(o.p);
      const rx = Math.abs(F.X(o.x + o.dx) - cx), ry = Math.abs(F.Y(o.p + o.dp) - cy);
      ctx.strokeStyle = C.sch; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI); ctx.stroke();
      ctx.fillStyle = C.sch;
      ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, 2 * Math.PI); ctx.fill();
    }
    ctx.restore();
  }

  function drawSeries() {
    const { ctx, w, h } = prep($('cvSeries'));
    const mode = $('tsMode').value, ser = sim.series;
    const t1 = Math.max(sim.t, 1), t0 = ser.length ? ser[0].t : 0;
    const keys = ['wave', 'ens', 'sch', 'pi'].filter(k => show[k] && !(mode === 'p' && k === 'wave'));
    let lo = Infinity, hi = -Infinity;
    for (const r of ser) for (const k of keys) {
      const v = r.o[k][mode];
      if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    if (mode === 'norm') { lo = Math.min(lo, 0); hi = Math.max(hi, 1.05); }
    const padv = Math.max((hi - lo) * 0.08, 0.05);
    const F = frameOf(w, h, [t0, t1], [lo - padv, hi + padv]);
    const labels = { x: '⟨x⟩', dx: 'Δx', p: '⟨p⟩', norm: 'fraction kept' };
    axes(ctx, F, 't', labels[mode], 6, 5);
    const ts = ser.map(r => r.t);
    const style = { wave: [C.wave, 2], ens: [C.ens, 1.8], sch: [C.sch, 2.6], pi: [C.pi, 2, [7, 5]] };
    for (const k of keys) curve(ctx, F, ts, ser.map(r => r.o[k][mode]), ...style[k]);
  }

  function updateTable() {
    const o = sim.obs, rows = [
      ['norm / energy kept', 'norm'], ['⟨x⟩', 'x'], ['Δx', 'dx'], ['⟨p⟩', 'p'], ['Δp', 'dp'], ['⟨E⟩', 'E'],
    ];
    $('obsBody').innerHTML = rows.map(([lab, k]) =>
      `<tr><td>${lab}</td>` + ['wave', 'ens', 'sch', 'pi'].map(m =>
        Number.isFinite(o[m][k]) ? `<td>${fmt(o[m][k])}</td>` : '<td class="na">—</td>').join('') + '</tr>').join('');
    const a = sim.sch.rho, b = sim.pi.rho;
    let md = 0, mx = 0;
    for (let i = 0; i < a.length; i++) { md = Math.max(md, Math.abs(a[i] - b[i])); mx = Math.max(mx, a[i]); }
    $('agree').textContent =
      `Largest gap between the Schrödinger and path-integral |ψ|²: ${(100 * md / (mx || 1)).toFixed(2)}% of the peak ` +
      `(part of it is the path integral's clock lagging by ≤ ε). The wave has no momentum or particle energy: ` +
      `its "norm" is the fraction of its field energy still in the box.`;
  }

  function renderMain() {
    drawDensity(); drawPhase(); drawSeries(); updateTable();
  }

  // -------------------------------------------------- sum over histories --
  function computePaths() {
    sim.paths = P.sumOverPaths({
      ...potFns(), xa: S.pxa, xb: S.pxb, T: S.pT, hbar: S.hbar, m: S.m, nPaths: S.pM, amp: S.pA,
    });
    drawPaths();
  }

  const hue = ph => ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 360;

  function drawPaths() {
    const r = sim.paths;
    if (!r) return;
    const ns = r.cl.length - 1, ts = Array.from({ length: ns + 1 }, (_, j) => j * S.pT / ns);

    // left: x(t) for each path, coloured by phase
    {
      const { ctx, w, h } = prep($('cvPaths'));
      let lo = Infinity, hi = -Infinity;
      for (const v of r.cl) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
      const span = 2.2 * S.pA + 0.5;
      const F = frameOf(w, h, [0, S.pT], [lo - span, hi + span]);
      axes(ctx, F, 'time t', 'position x', 5, 6);
      const step = Math.max(1, Math.floor(r.paths.length / 400));
      for (let i = r.paths.length - 1; i >= 1; i -= step) {
        const p = r.paths[i];
        curve(ctx, F, ts, p.xs, `hsla(${hue(p.phase)}, 75%, 55%, 0.35)`, 1);
      }
      curve(ctx, F, ts, r.cl, C.fg, 3);
      ctx.fillStyle = C.fg;
      for (const [t, x] of [[0, S.pxa], [S.pT, S.pxb]]) {
        ctx.beginPath(); ctx.arc(F.X(t), F.Y(x), 4.5, 0, 2 * Math.PI); ctx.fill();
      }
    }

    // right: phasor chain in the complex plane
    {
      const { ctx, w, h } = prep($('cvPhasor'));
      const M = r.paths.length, pts = [[0, 0]];
      let zr = 0, zi = 0;
      for (const p of r.paths) { zr += Math.cos(p.phase) / M; zi += Math.sin(p.phase) / M; pts.push([zr, zi]); }
      let xl = 0, xh = 0, yl = 0, yh = 0;
      for (const [a, b] of pts) { xl = Math.min(xl, a); xh = Math.max(xh, a); yl = Math.min(yl, b); yh = Math.max(yh, b); }
      const pad = { l: 44, r: 12, t: 10, b: 30 };
      const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
      // equal scale on both axes
      const sc = Math.min(iw / Math.max(xh - xl, 1e-3), ih / Math.max(yh - yl, 1e-3)) * 0.9;
      const cx = (xl + xh) / 2, cy = (yl + yh) / 2;
      const xr = [cx - iw / 2 / sc, cx + iw / 2 / sc], yr = [cy - ih / 2 / sc, cy + ih / 2 / sc];
      const F = frameOf(w, h, xr, yr, pad);
      axes(ctx, F, 'Re', 'Im', 5, 5);
      ctx.lineWidth = 1.6;
      for (let i = 0; i < M; i++) {
        ctx.strokeStyle = `hsl(${hue(r.paths[i].phase)}, 75%, 52%)`;
        ctx.beginPath(); ctx.moveTo(F.X(pts[i][0]), F.Y(pts[i][1]));
        ctx.lineTo(F.X(pts[i + 1][0]), F.Y(pts[i + 1][1])); ctx.stroke();
      }
      // resultant
      const x0 = F.X(0), y0 = F.Y(0), x1 = F.X(zr), y1 = F.Y(zi), ang = Math.atan2(y1 - y0, x1 - x0);
      ctx.strokeStyle = C.fg; ctx.fillStyle = C.fg; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - 11 * Math.cos(ang - 0.4), y1 - 11 * Math.sin(ang - 0.4));
      ctx.lineTo(x1 - 11 * Math.cos(ang + 0.4), y1 - 11 * Math.sin(ang + 0.4));
      ctx.closePath(); ctx.fill();
    }

    const near = r.paths.filter(p => Math.abs(p.phase) < Math.PI).length;
    $('pathStats').innerHTML =
      `Classical action S<sub>cl</sub> = ${r.Scl.toFixed(3)} (S<sub>cl</sub>/ħ = ${(r.Scl / S.hbar).toFixed(2)} rad)` +
      (r.converged ? '' : ' (Newton did not converge, so the straight line is shown as the reference)') +
      `. Arrows are added in order of distance from the classical path, and the bold arrow is their average: ` +
      `|Σ e<sup>iΔS/ħ</sup>| / N = ${Math.hypot(r.sumRe, r.sumIm).toFixed(3)}. ` +
      `${near} of ${r.paths.length} paths have |S − S<sub>cl</sub>| < πħ. Lower ħ to make the cancellation sharper.`;
  }

  // ------------------------------------------------------ imaginary time --
  const MC_RANGE = [-4, 4], MC_BINS = 160;
  const eigCache = new Map();

  function resetMC() {
    const pot = P.PIMC_POTENTIALS[S.mcPot];
    sim.mc = new P.PIMC(pot.V, pot.dV, S.hbar, S.m, S.beta, S.slices, MC_RANGE, MC_BINS);
    const key = `${S.mcPot}|${S.hbar}|${S.m}`;
    if (!eigCache.has(key)) eigCache.set(key, P.lowEigenstates(pot.V, S.hbar, S.m, 6));
    const eig = sim.eig = eigCache.get(key);
    const { grid: g, states, energies, Vx } = eig;
    // quantum thermal density from the 6 lowest eigenstates
    const wts = energies.map(E => Math.exp(-S.beta * (E - energies[0])));
    const Z = wts.reduce((a, b) => a + b, 0);
    sim.thermal = g.x.map((_, i) => states.reduce((a, phi, n) => a + wts[n] * phi[i] * phi[i], 0) / Z);
    sim.Eq = energies.reduce((a, E, n) => a + E * wts[n], 0) / Z;
    sim.truncated = wts[wts.length - 1] / Z > 0.01;
    sim.ground = g.x.map((_, i) => states[0][i] * states[0][i]);
    // classical Boltzmann
    const b = Vx.map(v => Math.exp(-S.beta * v));
    const Zc = b.reduce((a, c) => a + c, 0) * g.dx;
    sim.boltz = b.map(v => v / Zc);
    sim.Ecl = 1 / (2 * S.beta) + Vx.reduce((a, v, i) => a + v * sim.boltz[i], 0) * g.dx;
    mcDirty = true;
  }

  const mcX = Float64Array.from({ length: MC_BINS }, (_, j) => MC_RANGE[0] + (j + 0.5) * (MC_RANGE[1] - MC_RANGE[0]) / MC_BINS);

  function drawMC() {
    const { grid: g, energies, Vx } = sim.eig;
    const hist = sim.mc.density();
    {
      const { ctx, w, h } = prep($('cvMC'));
      let ymax = 0.1;
      for (const arr of [hist, sim.thermal, sim.ground, sim.boltz]) for (const v of arr) ymax = Math.max(ymax, v);
      ymax *= 1.12;
      const F = frameOf(w, h, MC_RANGE, [0, ymax]);
      axes(ctx, F, 'x', 'ρ(x)');
      potential(ctx, F, g.x, Vx, Math.max(3 * energies[0], 1), ymax);
      // histogram bars
      ctx.save();
      ctx.beginPath(); ctx.rect(F.pad.l, F.pad.t, F.iw, F.ih); ctx.clip();
      ctx.fillStyle = C.pi; ctx.globalAlpha = 0.3;
      const bw = (MC_RANGE[1] - MC_RANGE[0]) / MC_BINS;
      for (let j = 0; j < MC_BINS; j++) {
        const x0 = F.X(mcX[j] - bw / 2), x1 = F.X(mcX[j] + bw / 2);
        ctx.fillRect(x0, F.Y(hist[j]), x1 - x0 + 0.5, F.Y(0) - F.Y(hist[j]));
      }
      ctx.restore();
      curve(ctx, F, mcX, hist, C.pi, 1.2);
      curve(ctx, F, g.x, sim.boltz, C.ens, 2);
      curve(ctx, F, g.x, sim.ground, C.sch, 1.5, [5, 4]);
      curve(ctx, F, g.x, sim.thermal, C.sch, 2.6);
    }
    // ring polymer: current bead positions vs imaginary time
    {
      const { ctx, w, h } = prep($('cvRing'));
      const Pn = sim.mc.P, beta = S.beta;
      const F = frameOf(w, h, MC_RANGE, [0, S.hbar * beta], { l: 40 });
      axes(ctx, F, 'x', 'imaginary time τ', 4, 4);
      const xs = Array.from(sim.mc.x), ts = xs.map((_, j) => j * S.hbar * beta / Pn);
      xs.push(xs[0]); ts.push(S.hbar * beta);
      curve(ctx, F, xs, ts, C.pi, 1.6);
      ctx.fillStyle = C.pi;
      for (let j = 0; j < Pn; j++) { ctx.beginPath(); ctx.arc(F.X(xs[j]), F.Y(ts[j]), 2, 0, 2 * Math.PI); ctx.fill(); }
    }
    const mc = sim.mc;
    $('mcStats').innerHTML =
      `Sweeps: ${mc.sweeps} (first ${mc.burn} discarded) · acceptance ${(100 * mc.accRate).toFixed(0)}%. ` +
      `Energy: PIMC (virial) <b>${fmt(mc.energy())}</b>, exact quantum ${fmt(sim.Eq)}` +
      (sim.truncated ? ' (6-state sum, approximate at this temperature)' : '') +
      `, ground state E₀ = ${fmt(energies[0])}, classical ${fmt(sim.Ecl)}. ` +
      `Δτ = ħβ/P = ${(S.hbar * S.beta / S.slices).toFixed(3)}.`;
  }

  // ------------------------------------------------------------ controls --
  function setSlider(key, value) {
    const el = $('in-' + key);
    if (!el) return;
    if (value !== undefined) el.value = value;
    S[key] = parseFloat(el.value);
    const step = parseFloat(el.step) || 1, dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
    $('out-' + key).textContent = S[key].toFixed(dec);
  }

  function configureStrength() {
    const pot = P.POTENTIALS[S.pot], el = $('in-s'), [lo, hi, st] = pot.range;
    el.min = lo; el.max = hi; el.step = st;
    el.disabled = S.pot === 'free';
    $('lab-s').textContent = S.pot === 'free' ? 'strength' : pot.sLabel;
  }

  function init() {
    readColors();
    for (const [k, p] of Object.entries(P.POTENTIALS)) $('pot').add(new Option(p.name, k));
    for (const [k, p] of Object.entries(P.PIMC_POTENTIALS)) $('mcPot').add(new Option(p.name, k));
    $('pot').value = S.pot; $('mcPot').value = S.mcPot;
    configureStrength();
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        const grp = el.dataset.group;
        if (grp === 'sim' || grp === 'all') resetSim();
        if (grp === 'paths' || grp === 'all' || grp === 'sim') computePaths();
        if (grp === 'mc') resetMC();
        if (grp === 'all') { clearTimeout(mcTimer); mcTimer = setTimeout(resetMC, 250); }
      });
    });

    $('pot').addEventListener('change', () => {
      S.pot = $('pot').value;
      configureStrength();
      for (const [k, v] of Object.entries(PRESETS[S.pot])) setSlider(k, v);
      resetSim(); computePaths();
    });
    $('mcPot').addEventListener('change', () => { S.mcPot = $('mcPot').value; resetMC(); });
    $('tsMode').addEventListener('change', () => { dirty = true; });
    document.querySelectorAll('input[data-show]').forEach(el =>
      el.addEventListener('change', () => { show[el.dataset.show] = el.checked; dirty = true; }));

    $('btnPlay').addEventListener('click', () => {
      running = !running;
      $('btnPlay').textContent = running ? 'Pause' : 'Play';
    });
    $('btnStep').addEventListener('click', () => {
      running = false; $('btnPlay').textContent = 'Play';
      advance(S.speed);
    });
    $('btnReset').addEventListener('click', resetSim);
    $('btnResample').addEventListener('click', computePaths);
    $('btnMcRun').addEventListener('click', () => {
      mcRunning = !mcRunning;
      $('btnMcRun').textContent = mcRunning ? 'Pause' : 'Run';
    });
    $('btnMcReset').addEventListener('click', resetMC);

    const redrawAll = () => { readColors(); dirty = true; mcDirty = true; drawPaths(); };
    window.addEventListener('resize', redrawAll);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redrawAll);

    resetSim(); computePaths(); resetMC();
    requestAnimationFrame(loop);
  }

  let frameNo = 0;
  function loop() {
    if (running) advance(S.speed);
    if (mcRunning) {
      for (let i = 0; i < S.sweeps; i++) sim.mc.sweep();
      mcDirty = true;
    }
    if (dirty) { renderMain(); dirty = false; }
    if (mcDirty && frameNo % 3 === 0) { drawMC(); mcDirty = false; }
    frameNo++;
    requestAnimationFrame(loop);
  }

  init();
})();
