'use strict';
/* fewballs.js — stage 2: a few balls (2–20) dropped from different heights.
   Each is bounced exactly; they drift out of step and, with evenly spaced heights,
   come nearly back into step near t ≈ 1/Δf (a classical revival). */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, clip, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const NB = 50, MAXHIST = 6000, MAXSYNC = 4000;   // NB: few balls, so coarse bins

  const S = { n: 5, h0: 8, dh: 2, g: 1, dt: 0.05, speed: 3 };
  const sim = {};
  let running = true, dirty = true, rot = null;   // rot: density axes swapped
  const setSlider = (key, value) => Plot.setSlider(S, key, value);

  // the sequential blue ramp of stage 3, by drop height (light → dark on a light surface)
  const RAMP_LIGHT = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#104281'];
  const RAMP_DARK = ['#184f95', '#256abf', '#3987e5', '#6da7ec', '#b7d3f6'];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function rampColor(f) {
    const r = C.dark ? RAMP_DARK : RAMP_LIGHT, s = Math.min(0.9999, Math.max(0, f)) * (r.length - 1);
    const i = Math.floor(s), u = s - i, a = hex(r[i]), b = hex(r[i + 1]);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * u)).join(',')})`;
  }
  const colour = k => rampColor(sim.n > 1 ? k / (sim.n - 1) : 0.5);

  // ---------------------------------------------------------- simulation --
  function reset() {
    const n = sim.n = S.n, even = $('spacing').value === 'even';
    const hs = Array.from({ length: n }, (_, k) =>
      Math.max(0.05, S.h0 + S.dh * ((even ? k / (n - 1) : Math.random()) - 0.5)));
    hs.sort((a, b) => a - b);                              // lane order = drop height
    const e = sim.ens = B.Ensemble.fromStarts(hs, hs.map(() => 0), S.g);
    sim.T = hs.map(h => 2 * Math.sqrt(2 * h / S.g));
    sim.yTop = 1.1 * hs[n - 1];
    // predicted returns: the beat time for two balls, 1/Δf for evenly spaced heights
    const f = sim.T.map(T => 1 / T);
    sim.tRet = n === 2 || even ? (n - 1) / Math.abs(f[0] - f[n - 1]) : null;
    sim.longTime = e.longTimeDensity(sim.yTop, NB);
    sim.avgSum = new Float64Array(NB); sim.avgT = 0;
    sim.hist = []; sim.sync = []; sim.syncStride = 1; sim.syncCount = 0;
    record();
    $('setInfo').textContent =
      `Periods from ${sim.T[0].toFixed(2)} to ${sim.T[n - 1].toFixed(2)}. ` +
      (sim.tRet ? `Predicted return near t = ${sim.tRet.toFixed(1)}` + (n === 2 ? ' (the beat time).' : ' (1/Δf).')
                : 'Random heights: no common frequency spacing, so no predicted return.');
    dirty = true;
  }

  // each ball's phase from its state: 0 at its apex, 2π per bounce
  function phases() {
    const e = sim.ens, g = S.g;
    return Array.from({ length: sim.n }, (_, k) => {
      const v = e.v[k], T = sim.T[k], tau = v <= 0 ? -v / g : T - v / g;
      return 2 * Math.PI * tau / T;
    });
  }

  function record() {
    const e = sim.ens, th = sim.th = phases();
    let cr = 0, ci = 0;
    for (const a of th) { cr += Math.cos(a); ci += Math.sin(a); }
    sim.mean = [cr / sim.n, ci / sim.n];
    sim.R = Math.hypot(cr, ci) / sim.n;
    sim.hist.push({ t: e.t, x: Float64Array.from(e.x) });
    if (sim.hist.length > MAXHIST) sim.hist.shift();
    if (sim.syncCount++ % sim.syncStride === 0) {
      sim.sync.push({ t: e.t, R: sim.R });
      if (sim.sync.length > MAXSYNC) { sim.sync = sim.sync.filter((_, i) => i % 2 === 0); sim.syncStride *= 2; }
    }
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
  function drawScene() {
    const { ctx, w, h } = prep($('cvScene'));
    const n = sim.n, e = sim.ens;
    const F = frameOf(w, h, [0, n], [0, sim.yTop], { l: 40, b: 26 });
    axes(ctx, F, '', 'height x', 3, 6, false);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);
    const lane = F.iw / n, R = Math.max(4, Math.min(11, lane * 0.32));
    ctx.save(); clip(ctx, F);
    for (let k = 0; k < n; k++) {
      const cx = F.X(k + 0.5), H = e.H[k];
      ctx.strokeStyle = C.potline; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx - lane * 0.4, F.Y(H)); ctx.lineTo(cx + lane * 0.4, F.Y(H)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = colour(k); ctx.strokeStyle = C.card; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, F.Y(e.x[k]) - R, R, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
    $('clock').textContent = `t = ${e.t.toFixed(2)}`;
  }

  function drawPhase() {
    const { ctx, w, h } = prep($('cvPhase'));
    const n = sim.n, e = sim.ens, pm = 1.12 * Math.sqrt(2 * S.g * sim.yTop / 1.1);
    const F = frameOf(w, h, [0, sim.yTop], [-pm, pm]);
    axes(ctx, F, 'height x', 'momentum p', 6, 6);
    for (let k = 0; k < n; k++) {
      const H = e.H[k], xs = [], ps = [];
      for (let i = 0; i <= 200; i++) { const x = H * i / 200; xs.push(x); ps.push(Math.sqrt(2 * S.g * (H - x))); }
      ctx.save(); ctx.globalAlpha = 0.45;
      curve(ctx, F, xs, ps, colour(k), 1.2);
      curve(ctx, F, xs, ps.map(p => -p), colour(k), 1.2);
      ctx.restore();
    }
    ctx.save(); clip(ctx, F);
    for (let k = 0; k < n; k++) {
      ctx.fillStyle = colour(k); ctx.strokeStyle = C.fg; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(F.X(e.x[k]), F.Y(e.v[k]), 5.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawHeight() {
    const { ctx, w, h } = prep($('cvHeight'));
    const Tm = sim.T[sim.n - 1], tw = 3 * Tm, t1 = Math.max(sim.ens.t, tw), t0 = t1 - tw;
    const rows = sim.hist.filter(r => r.t >= t0), ts = rows.map(r => r.t);
    const F = frameOf(w, h, [t0, t1], [0, sim.yTop]);
    axes(ctx, F, 't', 'height x', 6, 6);
    for (let k = 0; k < sim.n; k++) curve(ctx, F, ts, rows.map(r => r.x[k]), colour(k), 1.6);
  }

  // one dial, a hand per ball, and the average arrow (length R)
  function drawClock() {
    const { ctx, w, h } = prep($('cvClock'));
    const cx = w / 2, cy = h / 2, Rad = Math.min(w, h) * 0.4;
    ctx.save();
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, Rad, 0, 2 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - Rad, cy); ctx.lineTo(cx + Rad, cy); ctx.moveTo(cx, cy - Rad); ctx.lineTo(cx, cy + Rad); ctx.stroke();
    ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('apex', cx + Rad + 6, cy);
    ctx.textAlign = 'center';
    ctx.fillText('floor', cx - Rad - 18, cy);
    ctx.fillText('falling', cx, cy - Rad - 10);
    ctx.fillText('rising', cx, cy + Rad + 12);
    const hand = (a, len, col, lw) => {
      const x = cx + len * Math.cos(a), y = cy - len * Math.sin(a);
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
      return [x, y];
    };
    sim.th.forEach((a, k) => {
      const [x, y] = hand(a, Rad, colour(k), 2);
      ctx.fillStyle = colour(k); ctx.beginPath(); ctx.arc(x, y, 4, 0, 2 * Math.PI); ctx.fill();
    });
    const [mr, mi] = sim.mean, a = Math.atan2(mi, mr);
    const [x, y] = hand(a, Rad * sim.R, C.fg, 3.5);
    ctx.fillStyle = C.fg; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 2 * Math.PI); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = C.fg; ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`R = ${sim.R.toFixed(3)}`, 8, 14);
    ctx.restore();
  }

  function drawSync() {
    const { ctx, w, h } = prep($('cvSync'));
    const rows = sim.sync, t1 = Math.max(sim.ens.t, sim.tRet ? 1.1 * sim.tRet : 60);
    const F = frameOf(w, h, [0, t1], [0, 1.05]);
    axes(ctx, F, 't', 'R', 6, 5);
    ctx.save(); clip(ctx, F);
    if (sim.tRet) {
      ctx.strokeStyle = C.accent || C.fg; ctx.setLineDash([2, 4]); ctx.lineWidth = 1.2;
      for (let k = 1; k * sim.tRet <= t1; k++) {
        const X = F.X(k * sim.tRet);
        ctx.beginPath(); ctx.moveTo(X, F.pad.t); ctx.lineTo(X, F.pad.t + F.ih); ctx.stroke();
      }
    }
    ctx.restore();
    Plot.hline(ctx, F, 1 / Math.sqrt(sim.n), '1/√N', C.muted, [5, 4]);
    curve(ctx, F, rows.map(r => r.t), rows.map(r => r.R), C.exact, 1.5);
    // best return so far, after the balls first fell out of step
    let fell = -1, best = null;
    for (let i = 0; i < rows.length; i++) {
      if (fell < 0 && rows[i].R < 0.5) fell = i;
      if (fell >= 0 && (!best || rows[i].R > best.R)) best = rows[i];
    }
    $('syncNote').textContent = fell < 0
      ? `R = ${sim.R.toFixed(3)} now; the balls haven't fallen out of step yet (R has stayed above 0.5).`
      : `R = ${sim.R.toFixed(3)} now. They fell out of step (R < 0.5) by t = ${rows[fell].t.toFixed(1)}; ` +
        `best return since then: R = ${best.R.toFixed(3)} at t = ${best.t.toFixed(1)}.`;
  }

  function drawDensity() {
    const { ctx, w, h } = prep($('cvDensity'));
    const bw = sim.yTop / NB, ys = Array.from({ length: NB }, (_, j) => (j + 0.5) * bw);
    const avg = sim.avgT > 0 ? Array.from(sim.avgSum, v => v / sim.avgT) : new Float64Array(NB);
    let rmax = 0;
    for (const v of sim.longTime) rmax = Math.max(rmax, v);
    rmax *= 1.6;
    const F = frameOf(w, h, [0, rmax], [0, sim.yTop], { l: 40, b: 26, rot: rot.on });
    axes(ctx, F, 'ρ', 'height x', 5, 6);
    ctx.save(); clip(ctx, F);
    ctx.fillStyle = C.exact; ctx.globalAlpha = 0.28;
    for (let j = 0; j < NB; j++) Plot.rect(ctx, F, 0, avg[j], j * bw, (j + 1) * bw);
    ctx.restore();
    curve(ctx, F, avg, ys, C.exact, 1.6);
    curve(ctx, F, sim.longTime, ys, C.fg, 1.4, [5, 4]);
  }

  function updateTable() {
    const e = sim.ens;
    $('ballBody').innerHTML = sim.th.map((a, k) =>
      `<tr><td><i class="dot-sw" style="background:${colour(k)}"></i> ${k + 1}</td><td>${fmt(e.H[k], 3)}</td>` +
      `<td>${fmt(sim.T[k], 3)}</td><td>${e.bounces[k]}</td><td>${(a / (2 * Math.PI)).toFixed(3)} of a bounce</td></tr>`).join('');
  }

  function render() { drawScene(); drawPhase(); drawHeight(); drawClock(); drawSync(); drawDensity(); updateTable(); }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    rot = Plot.rotateButton($('cvDensity'), () => { dirty = true; });
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        if (!el.hasAttribute('data-noreset')) reset();
      });
    });
    $('spacing').addEventListener('change', reset);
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
