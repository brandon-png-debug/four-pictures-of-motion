'use strict';
/* quantum.js — stage 6: the Schrödinger bouncer */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, hline, clip, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const NB = 100, NCLOUD = 10000, MAXHIST = 40000;
  const WX = 220, WP = 170, NDOTS = 2500;   // Wigner grid (heights × momenta) and cloud dots drawn on it

  const S = { h0: 8, v0: 0, g: 1, sigma: 0.5, hbar: 1, dt: 0.05, speed: 3 };
  const sim = {};
  let running = true, dirty = true, ax = null, zoom = null, rot = null;   // ax: density-axis range; zoom: drag-to-zoom on it; rot: axes swapped
  const setSlider = (key, value) => Plot.setSlider(S, key, value);
  const hue = ph => ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 360;

  // ---------------------------------------------------------- simulation --
  function reset() {
    ax.reset(); zoom.reset();
    const q = sim.q = new B.Bouncer(S.h0, S.v0, S.g, S.hbar, S.sigma);
    sim.cloud = new B.Ensemble(NCLOUD, S.h0, S.v0, S.sigma, S.hbar / (2 * S.sigma), S.g);
    sim.yTop = Math.min(q.X, Math.max(q.orbit.H, q.Emean / S.g) + Math.max(4 * q.dE / S.g, 3 * q.ell) + 1);
    sim.single = q.x.map(x => B.classicalDensity(x, q.orbit.H));
    sim.hist = [];
    sim.clockLevels = [];
    const wmax = Math.max(...q.w);
    for (let n = 0; n < q.M; n++) if (q.w[n] > 2e-3 * wmax) sim.clockLevels.push(n);
    sim.clockLevels = sim.clockLevels.slice(0, 24);
    sim.phase0 = sim.clockLevels.map(n => q.clockPhase(n));
    record();
    $('levelsInfo').textContent =
      `${q.M} levels kept (captured ${(100 * q.captured).toFixed(4)} % of the packet). ` +
      `ℓ = ${q.ell.toFixed(3)}, energy unit ${q.eps.toFixed(3)}.`;
    levelTable();
    dirty = true;
  }

  function record() {
    const q = sim.q, o = sim.obs = q.observables(), oc = sim.cobs = sim.cloud.observables();
    sim.hist.push({ t: q.t, q: o.x, c: oc.x, b: B.exactAt(q.orbit, q.t).x });
    if (sim.hist.length > MAXHIST) sim.hist.shift();
  }

  function advance(n) {
    // both are exact for any step, so advance once per frame
    sim.cloud.step(n * S.dt); sim.q.setTime(sim.q.t + n * S.dt);
    record();
    dirty = true;
  }

  function jumpTo(t) {
    const q = sim.q;
    if (t < q.t) { reset(); }
    sim.hist.push({ t: NaN, q: NaN, c: NaN, b: NaN });   // break the line across the jump
    sim.cloud.step(t - q.t);                           // exact for any step (event-driven)
    q.setTime(t);
    record();
    dirty = true;
  }

  // ------------------------------------------------------------- drawing --
  function drawScene() {
    const { ctx, w, h } = prep($('cvScene'));
    const q = sim.q, F = frameOf(w, h, [-1, 1], [0, sim.yTop], { l: 40, b: 26, r: Plot.WHEEL_W });
    ctx.fillStyle = C.pot;
    ctx.fillRect(F.pad.l, F.pad.t, F.iw, F.Y(q.orbit.H) - F.pad.t);
    axes(ctx, F, '', 'height x', 3, 6, false);
    hline(ctx, F, q.orbit.H, 'apex H', C.potline);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);
    // |ψ|² as width, phase as hue, one strip per pixel row
    const g0 = $('global').checked ? q.Emean * q.t / q.hbar : 0, cg = Math.cos(g0), sg = Math.sin(g0);
    let rmax = 1e-12;
    for (let i = 0; i <= q.N; i++) rmax = Math.max(rmax, q.re[i] ** 2 + q.im[i] ** 2);
    ctx.save(); clip(ctx, F);
    const y0 = F.pad.t, y1 = F.pad.t + F.ih;
    for (let Y = Math.floor(y0); Y < y1; Y++) {
      const x = sim.yTop * (1 - (Y + 0.5 - y0) / F.ih);
      const s = x / q.dx, i = Math.floor(s);
      if (i < 0 || i >= q.N) continue;
      const u = s - i, re = q.re[i] * (1 - u) + q.re[i + 1] * u, im = q.im[i] * (1 - u) + q.im[i + 1] * u;
      const r = re * re + im * im;
      if (r < 1e-4 * rmax) continue;
      const half = 0.9 * (r / rmax) * (F.iw / 2);
      ctx.fillStyle = `hsl(${hue(Math.atan2(re * sg + im * cg, re * cg - im * sg))}, 75%, 52%)`;
      ctx.fillRect(F.X(0) - half, Y, 2 * half, 1.05);
    }
    ctx.restore();
    const R = 9, cx = F.X(0), cy = F.Y(B.exactAt(q.orbit, q.t).x) - R;
    ctx.save();
    ctx.strokeStyle = C.card; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.strokeStyle = C.fg; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    ctx.restore();
    Plot.wheelInMargin(ctx, F, [], 'phase of ψ');
    $('clock').textContent = `t = ${q.t.toFixed(2)}   (T_rev = ${q.Trev.toFixed(1)})`;
  }

  // Density drawn sideways so its height axis lines up with the quantum ball.
  function drawDensity() {
    const { ctx, w, h } = prep($('cvDensity'));
    const q = sim.q, rho = Array.from(q.re, (r, i) => r * r + q.im[i] ** 2);
    const cl = sim.cloud.histogram(sim.yTop, NB), bw = sim.yTop / NB;
    const cy = Array.from({ length: NB }, (_, j) => (j + 0.5) * bw);
    let rmax = 0;
    for (const v of rho) rmax = Math.max(rmax, v);
    for (const v of cl) rmax = Math.max(rmax, v);
    const [xr, yr] = zoom.view([0, ax.max(rmax * 1.08)], [0, sim.yTop]);
    const F = frameOf(w, h, xr, yr, { l: 40, b: 26, rot: rot.on });
    ctx.fillStyle = C.pot;     // above the apex H
    Plot.band(ctx, F, 'y', q.orbit.H, q.X);
    axes(ctx, F, 'ρ', 'height x', 5, 6);
    ctx.save();
    ctx.fillStyle = C.sch; ctx.globalAlpha = 0.22;
    Plot.poly(ctx, F, [[0, 0], ...Array.from(q.x, (x, i) => [rho[i], x]), [0, q.X]]);
    ctx.restore();
    curve(ctx, F, sim.single, q.x, C.muted, 1.3, [3, 4]);
    curve(ctx, F, cl, cy, C.ens, 1.8);
    curve(ctx, F, rho, q.x, C.sch, 2);
    zoom.finish(ctx, F);
  }

  function drawClocks() {
    const { ctx, w, h } = prep($('cvClocks'));
    const q = sim.q, L = sim.clockLevels, n = L.length;
    if (!n) return;
    const cols = Math.min(n, Math.max(4, Math.floor(w / 78))), rows = Math.ceil(n / cols);
    const cw = w / cols, ch = Math.min((h - 4) / rows, cw + 14), R = Math.min(cw, ch - 18) * 0.38;
    const wmax = Math.max(...L.map(k => q.w[k]));
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const arrow = (cx, cy, ang, len, color, lw) => {
      const x1 = cx + len * Math.cos(ang), y1 = cy - len * Math.sin(ang);
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x1, y1); ctx.stroke();
      const a = Math.atan2(y1 - cy, x1 - cx), hl = Math.min(7, len * 0.4);
      ctx.beginPath(); ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - hl * Math.cos(a - 0.45), y1 - hl * Math.sin(a - 0.45));
      ctx.lineTo(x1 - hl * Math.cos(a + 0.45), y1 - hl * Math.sin(a + 0.45));
      ctx.closePath(); ctx.fill();
    };
    L.forEach((k, j) => {
      const cx = cw * (j % cols + 0.5), cy = ch * Math.floor(j / cols) + R + 6;
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
      const len = R * Math.sqrt(q.w[k] / wmax);
      ctx.globalAlpha = 0.35; arrow(cx, cy, sim.phase0[j], len, C.muted, 1.5); ctx.globalAlpha = 1;
      arrow(cx, cy, q.clockPhase(k), len, C.sch, 2.2);
      ctx.fillStyle = C.muted;
      ctx.fillText(`n=${k + 1}`, cx, cy + R + 3);
    });
  }

  function drawMean() {
    const { ctx, w, h } = prep($('cvMean'));
    const q = sim.q, recent = $('meanMode').value === 'recent';
    let rows = sim.hist;
    const t1 = recent ? Math.max(q.t, 6 * q.orbit.T) : Math.max(q.t, 1.05 * q.Trev);
    const t0 = recent ? t1 - 6 * q.orbit.T : 0;
    if (recent) rows = rows.filter(r => !(r.t < t0));
    const F = frameOf(w, h, [t0, t1], [0, sim.yTop]);
    axes(ctx, F, 't', 'height', 6, 6);
    ctx.save(); clip(ctx, F);
    ctx.setLineDash([2, 4]); ctx.strokeStyle = C.muted; ctx.lineWidth = 1;
    ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = C.muted; ctx.textAlign = 'left';
    for (const [t, lab] of [[q.Trev / 2, 'T_rev/2'], [q.Trev, 'T_rev']]) {
      if (t < t0 || t > t1) continue;
      ctx.beginPath(); ctx.moveTo(F.X(t), F.pad.t); ctx.lineTo(F.X(t), F.pad.t + F.ih); ctx.stroke();
      const nearRight = F.X(t) > F.pad.l + F.iw - 60;
      ctx.textAlign = nearRight ? 'right' : 'left';
      ctx.fillText(lab, F.X(t) + (nearRight ? -4 : 4), F.pad.t + 12);
    }
    ctx.restore();
    const ts = rows.map(r => r.t);
    if (recent) curve(ctx, F, ts, rows.map(r => r.b), C.fg, 1, [4, 4]);   // a solid comb over a whole run
    curve(ctx, F, ts, rows.map(r => r.c), C.ens, 1.6);
    curve(ctx, F, ts, rows.map(r => r.q), C.sch, 2);
  }

  function levelTable() {
    const q = sim.q, show = [];
    for (let n = 0; n < q.M; n++) if (n < 3 || q.w[n] > 5e-3) show.push(n);
    $('levelBody').innerHTML = show.slice(0, 16).map(n => {
      const wk = B.Bouncer.wkb(n + 1, q.eps);
      return `<tr><td>${n + 1}</td><td>${q.E[n].toFixed(4)}</td><td>${wk.toFixed(4)}</td>` +
        `<td>${(100 * (wk - q.E[n]) / q.E[n]).toFixed(3)} %</td><td>${q.w[n].toFixed(4)}</td></tr>`;
    }).join('');
  }

  function updateTable() {
    const q = sim.q, o = sim.obs, c = sim.cobs, ex = B.exactAt(q.orbit, q.t), E1 = S.g * q.orbit.H;
    const rows = [
      ['⟨x⟩', o.x, c.x, ex.x], ['Δx', o.dx, c.dx, 0],
      ['⟨p⟩', o.p, c.p, ex.v], ['Δp', o.dp, c.dp, 0],
      ['⟨E⟩', o.E, c.E, E1], ['ΔE', o.dE, c.dE, 0],
    ];
    $('obsBody').innerHTML = rows.map(([lab, ...v]) =>
      `<tr><td>${lab}</td>${v.map(x => `<td>${fmt(x)}</td>`).join('')}</tr>`).join('');
    $('obsNote').textContent =
      `Norm ${o.norm.toFixed(6)}. Bounce period from the level spacing T_cl = 2πħ/(dE/dn) = ${q.Tcl.toFixed(3)} ` +
      `(ball: ${q.orbit.T.toFixed(3)}); revival T_rev = 4πħ/|d²E/dn²| = ${q.Trev.toFixed(1)}. ` +
      `⟨E⟩ is the ball's energy plus the zero-point term ħ²/8σ² = ${(S.hbar ** 2 / (8 * S.sigma ** 2)).toFixed(3)}.`;
  }

  // Wigner function on the (x, p) plane of the stage-3 phase-space plot, diverging colour:
  // W > 0 toward the quantum colour, W < 0 toward orange, 0 = the card colour.
  const rgb = h => {
    h = h.trim();
    if (h.startsWith('#')) return [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    return (h.match(/\d+/g) || [128, 128, 128]).slice(0, 3).map(Number);
  };
  function drawWigner() {
    const cv = $('cvWigner');
    if (!cv.clientWidth) return;                       // folded: skip the transform
    const { ctx, w, h } = prep(cv);
    const q = sim.q, top = sim.yTop, pm = 1.1 * Math.sqrt(2 * S.g * top);
    // W is computed on the visible ranges, so zooming in gives real detail, not bigger pixels
    const F = frameOf(w, h, [0, top], [-pm, pm]), [x0, x1] = F.xr, [p0, p1] = F.yr;
    const xs = Float64Array.from({ length: WX }, (_, i) => x0 + (i + 0.5) * (x1 - x0) / WX);
    const ps = Float64Array.from({ length: WP }, (_, k) => p1 - (k + 0.5) * (p1 - p0) / WP);   // top row = largest p
    const W = B.wigner(q.re, q.im, q.dx, q.N, S.hbar, xs, ps, 0.25 * Math.PI * S.hbar / Math.max(Math.abs(p0), Math.abs(p1)));
    let wmax = 1e-300, neg = 0, abs = 0;
    for (const v of W) { const a = Math.abs(v); wmax = Math.max(wmax, a); abs += a; if (v < 0) neg += a; }
    const c0 = rgb(C.card), cp = rgb(C.sch), cn = rgb(C.wave), img = new ImageData(WX, WP);
    for (let k = 0; k < WP; k++) for (let i = 0; i < WX; i++) {
      const v = W[k * WX + i], f = Math.pow(Math.abs(v) / wmax, 0.6), c1 = v >= 0 ? cp : cn, o = 4 * (k * WX + i);
      for (let m = 0; m < 3; m++) img.data[o + m] = c0[m] + (c1[m] - c0[m]) * f;
      img.data[o + 3] = 255;
    }
    const off = document.createElement('canvas');
    off.width = WX; off.height = WP;
    off.getContext('2d').putImageData(img, 0, 0);
    ctx.save(); ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, F.pad.l, F.pad.t, F.iw, F.ih);
    ctx.restore();
    axes(ctx, F, 'height x', 'momentum p', 6, 6);
    if ($('showCloud').checked) {
      const cl = sim.cloud, step = Math.max(1, Math.floor(cl.n / NDOTS));
      ctx.save(); clip(ctx, F); ctx.fillStyle = C.ens; ctx.globalAlpha = 0.55;
      ctx.beginPath();
      for (let i = 0; i < cl.n; i += step) {
        const X = F.X(cl.x[i]), Y = F.Y(cl.v[i]);
        ctx.moveTo(X + 1.3, Y); ctx.arc(X, Y, 1.3, 0, 2 * Math.PI);
      }
      ctx.fill(); ctx.restore();
    }
    const H = q.orbit.H, ox = [], op = [];
    for (let i = 0; i <= 300; i++) { const x = H * i / 300; ox.push(x); op.push(Math.sqrt(2 * S.g * (H - x))); }
    curve(ctx, F, ox, op, C.fg, 1.2, [5, 4]);
    curve(ctx, F, ox, op.map(p => -p), C.fg, 1.2, [5, 4]);
    $('wignerNote').textContent =
      `Negative part now: ${(100 * neg / abs).toFixed(1)} % of ∫|W| dx dp${F.zoomed ? ' in the zoomed region' : ''}. Colour strength grows with |W| ` +
      `(scaled to this frame's largest value). Smoothed over a patch of area about ħ = ${S.hbar.toFixed(2)}, W is never negative: ` +
      `the stripes are detail finer than ħ, where the classical spiral just keeps winding tighter.`;
  }

  function render() { drawScene(); drawDensity(); drawWigner(); drawClocks(); drawMean(); updateTable(); }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    ax = Plot.axisControl('ax', () => { dirty = true; });
    zoom = Plot.zoomable($('cvDensity'), () => { dirty = true; }, 'zoom-reset');
    rot = Plot.rotateButton($('cvDensity'), () => { dirty = true; }, zoom);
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
    $('btnHalf').addEventListener('click', () => jumpTo(sim.q.Trev / 2));
    $('btnRev').addEventListener('click', () => jumpTo(sim.q.Trev));
    $('global').addEventListener('change', () => { dirty = true; });
    $('meanMode').addEventListener('change', () => { dirty = true; });
    $('showCloud').addEventListener('change', () => { dirty = true; });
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
