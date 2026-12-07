'use strict';
/* paths.js — stage 5: the path integral (paths as balls, and time slicing) */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, hline, clip, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const MAXHIST = 20000;

  const S = { g: 1, hbar: 1, xa: 2, xb: 2, T: 2, M: 400, amp: 0.6, h0: 8, v0: 0, sigma: 0.5, eps: 0.05, speed: 4 };
  const sim = {};
  let ballsRunning = true, sliceRunning = true, dirty = true, rot = null;   // rot: slice plot axes swapped
  let drag = null;   // dragging an end point of the paths: { which: 'a' | 'b', F0, T0 }
  const setSlider = (key, value) => Plot.setSlider(S, key, value);
  const hue = ph => ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 360;
  const wrap = ph => Math.atan2(Math.sin(ph), Math.cos(ph));
  const famLabel = f => f.n === 0 ? 'direct' : `${f.n} bounce${f.n > 1 ? 's' : ''}, ${f.v0 > 0 ? 'up' : 'down'} first`;

  // ------------------------------------------------------------- paths --
  function computePaths() {
    const ps = sim.ps = new B.PathSum({ xa: S.xa, xb: S.xb, T: S.T, g: S.g, hbar: S.hbar, M: S.M, amp: S.amp, nMax: 3 });
    sim.tauF = 0; sim.hold = 0;
    let top = Math.max(S.xa, S.xb);
    for (const f of ps.families) for (const v of f.y) top = Math.max(top, Math.abs(v));
    const yTop = 1.15 * top + 1.2 * S.amp + 0.3;
    sim.yTopP = drag && sim.yTopP ? Math.max(sim.yTopP, yTop) : yTop;   // no rescaling under the pointer mid-drag
    // fixed sideways jitter for each ball inside its lane
    sim.jit = ps.paths.map((_, i) => ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1);
    $('famInfo').textContent =
      `${ps.families.length} classical path${ps.families.length > 1 ? 's' : ''} between these heights; ` +
      `${ps.M} paths in total, ${ps.families[0].count} per classical path.`;
    famTable();
    dirty = true;
  }

  function famTable() {
    const ps = sim.ps, d = Math.atan2(ps.families[0].sum[1], ps.families[0].sum[0]);
    $('famBody').innerHTML = ps.families.map(f => {
      const stat = wrap((f.Scl - ps.Sref) / S.hbar + f.n * Math.PI);
      const res = wrap(Math.atan2(f.sum[1], f.sum[0]) - d);       // relative to the direct arc's sum
      return `<tr><td>${famLabel(f)}</td><td>${f.n}</td><td>${f.Scl.toFixed(3)}</td>` +
        `<td>${stat.toFixed(2)} rad</td><td>${res.toFixed(2)} rad</td><td>${(Math.hypot(...f.sum) / f.count).toFixed(3)}</td></tr>`;
    }).join('');
    $('famNote').textContent =
      `Total |Σ e^{iφ}|/N = ${Math.hypot(...ps.total).toFixed(3)}: the families' resultants interfere with each other. ` +
      `Bounce paths are stationary only up to the time step, because the floor puts a kink in them. ` +
      `Try wiggle amplitude 0.1: every |Σ|/count → 1 and measured ≈ predicted.`;
  }

  function drawBalls() {
    const { ctx, w, h } = prep($('cvBalls'));
    const ps = sim.ps, nF = ps.families.length, ns = ps.ns;
    const F = frameOf(w, h, [0, nF], [0, sim.yTopP], { l: 40, b: 26, r: Plot.WHEEL_W });
    axes(ctx, F, '', 'height x', nF, 6, false);
    hline(ctx, F, S.xa, 'x_a', C.potline, [2, 4]);
    if (Math.abs(S.xb - S.xa) > 0.05 * sim.yTopP) hline(ctx, F, S.xb, 'x_b', C.potline, [2, 4]);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);
    const s = sim.tauF * ns, j = Math.min(ns - 1, Math.floor(s)), u = s - j;
    ctx.save(); clip(ctx, F);
    ps.paths.forEach((p, i) => {
      if (p.classical) return;
      const x = Math.abs(p.y[j] * (1 - u) + p.y[j + 1] * u);
      ctx.fillStyle = `hsla(${hue(p.phaseAt(j))}, 75%, 52%, 0.85)`;
      ctx.beginPath(); ctx.arc(F.X(p.fam + 0.12 + 0.76 * sim.jit[i]), F.Y(x) - 3, 3, 0, 2 * Math.PI); ctx.fill();
    });
    ps.paths.forEach(p => {
      if (!p.classical) return;
      const x = Math.abs(p.y[j] * (1 - u) + p.y[j + 1] * u), cx = F.X(p.fam + 0.5), cy = F.Y(x) - 8;
      ctx.fillStyle = `hsl(${hue(p.phaseAt(j))}, 75%, 52%)`;
      ctx.beginPath(); ctx.arc(cx, cy, 8, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = C.fg; ctx.lineWidth = 2; ctx.stroke();
    });
    ctx.restore();
    // key: the hands are the classical (ringed) balls' phases now
    Plot.wheelInMargin(ctx, F, ps.paths.filter(p => p.classical).map(p => ({ ph: p.phaseAt(j) * (1 - u) + p.phaseAt(j + 1) * u, color: C.fg })));
    ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ps.families.forEach((f, k) => ctx.fillText(famLabel(f), F.X(k + 0.5), F.Y(0) + 17));
    $('clockPaths').textContent = `τ = ${(sim.tauF * S.T).toFixed(2)} of T = ${S.T.toFixed(2)}`;
  }

  function drawPaths() {
    const { ctx, w, h } = prep($('cvPaths'));
    const ps = sim.ps, ns = ps.ns, ts = Array.from({ length: ns + 1 }, (_, j) => j * S.T / ns);
    const F = sim.FP = frameOf(w, h, [0, S.T], [0, sim.yTopP], { r: Plot.WHEEL_W });
    axes(ctx, F, 'time τ', 'height x', 5, 6);
    Plot.wheelInMargin(ctx, F, [], 'final phase');
    const step = Math.max(1, Math.floor(ps.M / 400));
    for (let i = ps.M - 1; i >= 0; i -= step) {
      const p = ps.paths[i];
      if (p.classical) continue;
      curve(ctx, F, ts, Array.from(p.y, Math.abs), `hsla(${hue(p.phiEnd)}, 75%, 55%, 0.32)`, 1);
    }
    for (const f of ps.families) curve(ctx, F, ts, Array.from(f.y, Math.abs), C.fg, 2.6);
    const X = F.X(sim.tauF * S.T);
    ctx.save(); ctx.strokeStyle = C.muted; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(X, F.pad.t); ctx.lineTo(X, F.pad.t + F.ih); ctx.stroke(); ctx.restore();
    // the two end points are handles: drag them to move x_a, or x_b and T
    for (const [t, x, k, lab] of [[0, S.xa, 'a', 'x_a'], [S.T, S.xb, 'b', 'x_b']]) {
      const on = (drag && drag.which === k) || sim.hover === k;
      ctx.beginPath(); ctx.arc(F.X(t), F.Y(x), on ? 9 : 7, 0, 2 * Math.PI);
      ctx.fillStyle = C.card; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = C.pi; ctx.stroke();
      ctx.beginPath(); ctx.arc(F.X(t), F.Y(x), 3, 0, 2 * Math.PI); ctx.fillStyle = C.fg; ctx.fill();
      ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = k === 'a' ? 'left' : 'right';
      ctx.fillText(lab, F.X(t) + (k === 'a' ? 12 : -12), F.Y(x) - 9);
    }
  }

  // Drag the start point (x_a) up and down, and the end point (x_b and T) anywhere.
  // The pointer is mapped through the frame from the start of the drag, so the axes
  // rescaling as T or the heights change can't make the handle run away.
  function dragHandles() {
    const cv = $('cvPaths');
    const near = e => {
      const F = sim.FP; if (!F) return null;
      const da = Math.hypot(e.offsetX - F.X(0), e.offsetY - F.Y(S.xa));
      const db = Math.hypot(e.offsetX - F.X(S.T), e.offsetY - F.Y(S.xb));
      return Math.min(da, db) > 14 ? null : da <= db ? 'a' : 'b';
    };
    const snap = (key, v) => {
      const el = $('in-' + key), lo = +el.min, hi = +el.max, st = +el.step;
      return Math.min(hi, Math.max(lo, Math.round(v / st) * st));
    };
    let queued = false;
    const apply = () => { queued = false; computePaths(); };
    cv.addEventListener('pointerdown', e => {
      const k = e.button === 0 && near(e);
      if (!k) return;
      e.stopImmediatePropagation(); e.preventDefault();     // not a zoom drag
      const F = sim.FP;
      drag = { which: k, F0: { yr: F.yr.slice(), xr: F.xr.slice(), pad: F.pad, iw: F.iw, ih: F.ih }, T0: S.T };
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* fine without */ }
      dirty = true;
    }, true);
    cv.addEventListener('pointermove', e => {
      if (!drag) {
        const k = near(e);
        if (k !== sim.hover) { sim.hover = k; dirty = true; }
        cv.style.cursor = k ? (k === 'a' ? 'ns-resize' : 'move') : 'crosshair';
        return;
      }
      e.stopImmediatePropagation();
      const G = drag.F0;
      const x = G.yr[0] + (G.pad.t + G.ih - e.offsetY) / G.ih * (G.yr[1] - G.yr[0]);
      if (drag.which === 'a') setSlider('xa', snap('xa', x));
      else {
        setSlider('xb', snap('xb', x));
        const t = G.xr[0] + (e.offsetX - G.pad.l) / G.iw * (G.xr[1] - G.xr[0]);
        setSlider('T', snap('T', t));
      }
      if (!queued) { queued = true; requestAnimationFrame(apply); }
    }, true);
    const end = e => {
      if (!drag) return;
      e.stopImmediatePropagation();
      drag = null; computePaths();          // final values, and the axes fitted again
    };
    cv.addEventListener('pointerup', end, true);
    cv.addEventListener('pointercancel', end, true);
    cv.addEventListener('pointerleave', () => { if (!drag && sim.hover) { sim.hover = null; dirty = true; } });
  }

  function drawPhasor() {
    const { ctx, w, h } = prep($('cvPhasor'));
    const ps = sim.ps, M = ps.M, pts = [[0, 0]];
    let zr = 0, zi = 0;
    for (const p of ps.paths) { zr += Math.cos(p.phiEnd) / M; zi += Math.sin(p.phiEnd) / M; pts.push([zr, zi]); }
    let xl = 0, xh = 0, yl = 0, yh = 0;
    for (const [a, b] of pts) { xl = Math.min(xl, a); xh = Math.max(xh, a); yl = Math.min(yl, b); yh = Math.max(yh, b); }
    const pad = { l: 44, r: 12, t: 10, b: 30 }, iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const sc = Math.min(iw / Math.max(xh - xl, 1e-3), ih / Math.max(yh - yl, 1e-3)) * 0.9;
    const cx = (xl + xh) / 2, cy = (yl + yh) / 2;
    const F = frameOf(w, h, [cx - iw / 2 / sc, cx + iw / 2 / sc], [cy - ih / 2 / sc, cy + ih / 2 / sc], pad);
    axes(ctx, F, 'Re', 'Im', 5, 5);
    ctx.lineWidth = 1.6;
    for (let i = 0; i < M; i++) {
      ctx.strokeStyle = `hsl(${hue(ps.paths[i].phiEnd)}, 75%, 52%)`;
      ctx.beginPath(); ctx.moveTo(F.X(pts[i][0]), F.Y(pts[i][1])); ctx.lineTo(F.X(pts[i + 1][0]), F.Y(pts[i + 1][1])); ctx.stroke();
    }
    const x0 = F.X(0), y0 = F.Y(0), x1 = F.X(zr), y1 = F.Y(zi), ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.strokeStyle = C.fg; ctx.fillStyle = C.fg; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - 11 * Math.cos(ang - 0.4), y1 - 11 * Math.sin(ang - 0.4));
    ctx.lineTo(x1 - 11 * Math.cos(ang + 0.4), y1 - 11 * Math.sin(ang + 0.4));
    ctx.closePath(); ctx.fill();
  }

  // ------------------------------------------------------- time slicing --
  function resetSlice() {
    const q = sim.q = new B.Bouncer(S.h0, S.v0, S.g, S.hbar, S.sigma);
    const sb = sim.sb = new B.SlicedBouncer(S.h0, S.v0, S.g, S.hbar, S.sigma, S.eps, q.X);
    sim.yTopQ = Math.min(q.X, Math.max(q.orbit.H, q.Emean / S.g) + Math.max(4 * q.dE / S.g, 3 * q.ell) + 1);
    sim.hist = [];
    record();
    $('sliceInfo').textContent =
      `Each slice sums over all ${sb.N - 1} intermediate heights x′ (and their mirror images) for each of ${sb.N - 1} heights x.`;
    dirty = true;
  }

  function record() {
    const q = sim.q, sb = sim.sb;
    q.setTime(sb.t);
    const d = sb.density();
    let md = 0, mx = 0;
    for (let i = 0; i <= sb.N; i++) {
      const s = sb.x[i] / q.dx, k = Math.min(q.N - 1, Math.floor(s)), u = s - k;
      const r = (q.re[k] * (1 - u) + q.re[k + 1] * u) ** 2 + (q.im[k] * (1 - u) + q.im[k + 1] * u) ** 2;
      md = Math.max(md, Math.abs(d[i] - r)); mx = Math.max(mx, r);
    }
    const o = sim.sobs = sb.observables(), oq = q.observables();
    sim.gap = 100 * md / (mx || 1);
    sim.hist.push({ t: sb.t, pi: o.x, ex: oq.x });
    if (sim.hist.length > MAXHIST) sim.hist.shift();
  }

  function advanceSlice() {
    for (let i = 0; i < S.speed; i++) sim.sb.slice();
    record();
    dirty = true;
  }

  function drawSlice() {
    const { ctx, w, h } = prep($('cvSlice'));
    const q = sim.q, sb = sim.sb, rq = Array.from(q.re, (r, i) => r * r + q.im[i] ** 2), rp = sb.density();
    let ymax = 0;
    for (const v of rq) ymax = Math.max(ymax, v);
    for (const v of rp) ymax = Math.max(ymax, v);
    const F = frameOf(w, h, [0, sim.yTopQ], [0, ymax * 1.1], { rot: rot.on });
    ctx.fillStyle = C.pot;     // above the apex H
    Plot.band(ctx, F, 'x', q.orbit.H, sim.yTopQ);
    axes(ctx, F, 'height x', '|ψ|²', 8, 5);
    curve(ctx, F, q.x, rq, C.sch, 2.6);
    curve(ctx, F, sb.x, rp, C.pi, 2, [7, 5]);
    $('clockSlice').textContent = `t = ${sb.t.toFixed(2)}  (${sb.slices} slices)`;
  }

  function drawMean() {
    const { ctx, w, h } = prep($('cvMean'));
    const rows = sim.hist, t1 = Math.max(sim.sb.t, 4 * sim.q.orbit.T);
    const F = frameOf(w, h, [0, t1], [0, sim.yTopQ]);
    axes(ctx, F, 't', 'height', 6, 6);
    const ts = rows.map(r => r.t);
    curve(ctx, F, ts, rows.map(r => r.ex), C.sch, 2.6);
    curve(ctx, F, ts, rows.map(r => r.pi), C.pi, 2, [7, 5]);
    $('sliceNote').textContent =
      `Largest gap between the two |ψ|² now: ${sim.gap.toFixed(3)} % of the peak. Norm from the path integral: ` +
      `${sim.sobs.norm.toFixed(6)} (each slice is unitary). Halving ε cuts the slicing error roughly fourfold.`;
  }

  function render() { drawBalls(); drawPaths(); drawPhasor(); drawSlice(); drawMean(); }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    rot = Plot.rotateButton($('cvSlice'), () => { dirty = true; });
    dragHandles();
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        const g = el.dataset.group;
        if (g === 'paths' || g === 'all') computePaths();
        if (g === 'slice' || g === 'all') resetSlice();
      });
    });
    $('btnResample').addEventListener('click', computePaths);
    $('btnRun').addEventListener('click', () => {
      ballsRunning = !ballsRunning;
      $('btnRun').textContent = ballsRunning ? 'Pause balls' : 'Play balls';
    });
    $('btnPlay').addEventListener('click', () => {
      sliceRunning = !sliceRunning;
      $('btnPlay').textContent = sliceRunning ? 'Pause' : 'Play';
    });
    $('btnReset').addEventListener('click', resetSlice);
    const redraw = () => { readColors(); dirty = true; };
    window.addEventListener('resize', redraw);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
    computePaths(); resetSlice();
    requestAnimationFrame(loop);
  }

  function loop() {
    if (ballsRunning) {
      if (sim.tauF < 1) sim.tauF = Math.min(1, sim.tauF + 1 / 240);
      else if (++sim.hold > 60) { sim.tauF = 0; sim.hold = 0; }      // pause at T, then go again
      dirty = true;
    }
    if (sliceRunning) advanceSlice();
    if (dirty) { render(); dirty = false; }
    requestAnimationFrame(loop);
  }

  // test hook: advance both parts without animation frames
  window.__stage5 = { get F() { return sim.FP; }, get S() { return S; }, step(nFrames) { for (let i = 0; i < nFrames; i++) { sim.tauF = Math.min(1, sim.tauF + 1 / 240); advanceSlice(); } dirty = true; } };

  init();
})();
