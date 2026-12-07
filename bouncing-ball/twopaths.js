'use strict';
/* twopaths.js — stage 4: the path integral with only the two simplest paths.
   The paths in time are coloured by phase, φ(τ) is plotted, and #relPhase picks the
   phase reference (from the direct arc's ramp, or the raw S/ħ). */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, hline, clip, fmt } = Plot;
  const $ = id => document.getElementById(id);
  const NS = 240;          // samples along each path
  const NB = 260;          // heights in the packet comparison
  const NF = 400;          // end heights in the fringe plot

  const S = { g: 1, hbar: 1, xa: 4, xb: 3, T: 2.5, h0: 8, v0: 0, sigma: 0.5, dt: 0.04, Eref: 0 };
  const sim = {};
  let ballsRunning = true, packetRunning = true, dirty = true, ax = null, rotF = null, rotP = null;   // rot*: axes swapped
  const setSlider = (key, value) => Plot.setSlider(S, key, value);
  const hue = ph => ((ph % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) / (2 * Math.PI) * 360;
  const wrap = ph => Math.atan2(Math.sin(ph), Math.cos(ph));
  const LABEL = ['direct arc', 'one bounce'];
  const relative = () => !$('relPhase') || $('relPhase').checked;   // measure from the direct arc's ramp

  // ------------------------------------------------------------- paths --
  function computePaths() {
    const { xa, xb, T, g, hbar } = S;
    const tp = sim.tp = B.twoPaths(xa, xb, T, g);
    const list = sim.list = [tp.direct, tp.bounce];
    sim.terms = list.map(p => B.pathTerm(p, hbar));
    sim.Tx = B.extraPathTime(xa, xb, g);
    sim.count = B.classicalPaths(xa, xb, T, g, 4).length;
    // sampled heights and phases. By default the phase is measured from the direct arc's
    // action ramp S_direct·τ/T (the same for both paths, so no interference changes);
    // #relPhase can switch that off to show the raw S(τ)/ħ.
    // With the box unticked, E_ref adds the same E_ref·τ to every path (a global phase
    // growing in time), so each hand turns at (L + E_ref)/ħ.
    const rel = relative(), E = rel ? 0 : S.Eref, Sref = rel ? tp.direct.S : 0;
    let Lmin = Infinity, Lmax = -Infinity;
    sim.samples = list.map(p => {
      const x = new Float64Array(NS + 1), ph = new Float64Array(NS + 1);
      let jump = -1;
      for (let j = 0; j <= NS; j++) {
        const tau = T * j / NS, r = B.twoPathAt(xa, p, tau, g);
        const v = p.n === 0 || tau <= p.t1 ? p.v0 - g * tau : p.u - g * (tau - p.t1);
        const L = 0.5 * v * v - g * r.x;
        Lmin = Math.min(Lmin, L); Lmax = Math.max(Lmax, L);
        x[j] = r.x; ph[j] = (r.S + E * tau - Sref * j / NS) / hbar + Math.PI * r.bounces;
        if (r.bounces && jump < 0) jump = j;       // first sample after the bounce
      }
      return { x, ph, jump };
    });
    erefControls(Lmin, Lmax);
    let top = Math.max(xa, xb);
    for (const s of sim.samples) for (const v of s.x) top = Math.max(top, v);
    sim.yTopP = 1.12 * top + 0.3;
    sim.tauF = 0; sim.hold = 0;
    computeFringe();
    $('pathInfo').textContent = sim.count === 2
      ? `Only these two classical paths exist for this x_a, x_b and T. A third appears at T = ${sim.Tx.toFixed(2)}.`
      : `${sim.count} classical paths exist here (a third appeared at T = ${sim.Tx.toFixed(2)}). This page keeps only the two simplest; stage 5 shows them all.`;
    pathTable();
    dirty = true;
  }

  function computeFringe() {
    const { xa, T, g, hbar } = S, top = sim.yTopF = Math.max(sim.yTopP, xa + 4);
    const xs = sim.fx = Float64Array.from({ length: NF }, (_, i) => (i + 0.5) * top / NF);
    sim.fK = new Float64Array(NF); sim.fD = new Float64Array(NF); sim.fB = new Float64Array(NF);
    sim.fExtra = new Uint8Array(NF);
    for (let i = 0; i < NF; i++) {
      const p = B.twoPaths(xa, xs[i], T, g), d = B.pathTerm(p.direct, hbar), b = B.pathTerm(p.bounce, hbar);
      sim.fD[i] = d.amp * d.amp; sim.fB[i] = b.amp * b.amp;
      sim.fK[i] = (d.re + b.re) ** 2 + (d.im + b.im) ** 2;
      sim.fExtra[i] = T > B.extraPathTime(xa, xs[i], g) ? 1 : 0;
    }
  }

  // E_ref slider: only meaningful for the raw phase. Its range covers both thresholds:
  // both hands anticlockwise for E_ref > −L_min, both clockwise for E_ref < −L_max.
  function erefControls(Lmin, Lmax) {
    const el = $('in-Eref'), rel = relative();
    sim.Eccw = -Lmin; sim.Ecw = -Lmax;
    const span = Math.max(1, 0.25 * (Lmax - Lmin));
    el.min = (Math.floor((sim.Ecw - span) * 2) / 2).toFixed(2);
    el.max = (Math.ceil((sim.Eccw + span) * 2) / 2).toFixed(2);
    setSlider('Eref', Math.min(+el.max, Math.max(+el.min, S.Eref)));
    for (const id of ['in-Eref', 'btnCCW', 'btnCW', 'btnE0']) $(id).disabled = rel;
    $('erefRow').style.opacity = $('erefBtns').style.opacity = rel ? 0.5 : '';
    const E = S.Eref, dir = E > sim.Eccw ? 'both hands turn anticlockwise the whole way'
      : E < sim.Ecw ? 'both hands turn clockwise the whole way'
      : 'at least one hand changes direction on the way';
    $('erefInfo').textContent = rel
      ? 'Untick the box above to use E_ref: measuring from the direct arc cancels any energy reference.'
      : `Along both paths L = ½v² − gx runs from ${Lmin.toFixed(2)} to ${Lmax.toFixed(2)}. Both hands turn anticlockwise ` +
        `for E_ref > ${sim.Eccw.toFixed(2)} and clockwise for E_ref < ${sim.Ecw.toFixed(2)}. Now (E_ref = ${E.toFixed(2)}): ${dir}.`;
  }

  function pathTable() {
    const [D, Bt] = sim.terms, ref = D.ph;
    $('pathBody').innerHTML = sim.list.map((p, k) => {
      const t = sim.terms[k];
      return `<tr><td>${LABEL[k]}${p.J < 0 ? ' (past a caustic)' : ''}</td><td>${p.n}</td><td>${p.v0.toFixed(3)}</td><td>${p.S.toFixed(3)}</td>` +
        `<td>${p.J.toFixed(3)}</td><td>${t.amp.toFixed(3)}</td><td>${wrap(t.ph - ref).toFixed(2)} rad</td></tr>`;
    }).join('');
    const K2 = (D.re + Bt.re) ** 2 + (D.im + Bt.im) ** 2, lo = (D.amp - Bt.amp) ** 2, hi = (D.amp + Bt.amp) ** 2;
    const dphi = wrap(Bt.ph - D.ph);
    $('pathNote').textContent =
      `Phase difference Δφ = (S_bounce − S_direct)/ħ + π = ${dphi.toFixed(2)} rad, so |K|² = ${K2.toFixed(4)}, between ` +
      `${lo.toFixed(4)} (arrows opposed) and ${hi.toFixed(4)} (arrows aligned). ` +
      `Direct arc: ${D.amp.toFixed(3)} = 1/√(2πħT) exactly. Bounce: ${sim.list[1].sa < 0 ? 'thrown down first' : 'thrown up first'}, ` +
      `${sim.list[1].sb > 0 ? 'still rising' : 'already falling'} at x_b, bounce at τ = ${sim.list[1].t1.toFixed(3)}.`;
  }

  function drawBalls() {
    const { ctx, w, h } = prep($('cvBalls'));
    const F = frameOf(w, h, [0, 2], [0, sim.yTopP], { l: 40, b: 26, r: Plot.WHEEL_W });
    axes(ctx, F, '', 'height x', 2, 6, false);
    hline(ctx, F, S.xa, 'x_a', C.potline, [2, 4]);
    if (Math.abs(S.xb - S.xa) > 0.05 * sim.yTopP) hline(ctx, F, S.xb, 'x_b', C.potline, [2, 4]);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);
    const s = sim.tauF * NS, j = Math.min(NS - 1, Math.floor(s)), u = s - j, R = 13;
    ctx.save(); clip(ctx, F);
    sim.samples.forEach((p, k) => {
      const x = p.x[j] * (1 - u) + p.x[j + 1] * u, ph = p.ph[j] * (1 - u) + p.ph[j + 1] * u;
      const cx = F.X(k + 0.5), cy = F.Y(x) - R;
      // faint trail of where this ball has been
      ctx.strokeStyle = C.grid; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= j; i++) { const Y = F.Y(p.x[i]) - R; if (i) ctx.lineTo(cx, Y); else ctx.moveTo(cx, Y); }
      ctx.stroke();
      ctx.fillStyle = `hsl(${hue(ph)}, 75%, 52%)`;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = C.fg; ctx.lineWidth = 2; ctx.stroke();
      // clock hand: the phase as an angle (counter-clockwise from the right)
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 0.8 * R * Math.cos(ph), cy - 0.8 * R * Math.sin(ph)); ctx.stroke();
    });
    ctx.restore();
    Plot.wheelInMargin(ctx, F, nowMarkers());
    ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center';
    LABEL.forEach((l, k) => ctx.fillText(l, F.X(k + 0.5), F.Y(0) + 17));
    $('clockPaths').textContent = `τ = ${(sim.tauF * S.T).toFixed(2)} of T = ${S.T.toFixed(2)}`;
  }

  // the two balls' phases now, as hands on the phase wheel (orange = direct, green = bounce)
  function nowMarkers() {
    const s = sim.tauF * NS, j = Math.min(NS - 1, Math.floor(s)), u = s - j;
    return sim.samples.map((p, k) => ({ ph: p.ph[j] * (1 - u) + p.ph[j + 1] * u, color: [C.wave, C.ens][k] }));
  }

  function drawPaths() {
    const { ctx, w, h } = prep($('cvPaths'));
    const ts = Array.from({ length: NS + 1 }, (_, j) => j * S.T / NS);
    const F = frameOf(w, h, [0, S.T], [0, sim.yTopP], { r: Plot.WHEEL_W });
    axes(ctx, F, 'time τ', 'height x', 5, 6);
    Plot.wheelInMargin(ctx, F, nowMarkers());
    {
      // each short segment coloured by the phase the ball has at that moment
      ctx.save(); clip(ctx, F); ctx.lineWidth = 5; ctx.lineCap = 'round';
      sim.samples.forEach(p => {
        for (let j = 0; j < NS; j++) {
          ctx.strokeStyle = `hsl(${hue(0.5 * (p.ph[j] + p.ph[j + 1]))}, 75%, 52%)`;
          ctx.beginPath(); ctx.moveTo(F.X(ts[j]), F.Y(p.x[j])); ctx.lineTo(F.X(ts[j + 1]), F.Y(p.x[j + 1])); ctx.stroke();
        }
      });
      // where the balls are now
      const s = sim.tauF * NS, j = Math.min(NS - 1, Math.floor(s)), u = s - j;
      sim.samples.forEach(p => {
        const x = p.x[j] * (1 - u) + p.x[j + 1] * u, ph = p.ph[j] * (1 - u) + p.ph[j + 1] * u;
        ctx.fillStyle = `hsl(${hue(ph)}, 75%, 52%)`; ctx.strokeStyle = C.fg; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(F.X(sim.tauF * S.T), F.Y(x), 7, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      });
      ctx.restore();
    }
    const X = F.X(sim.tauF * S.T);
    ctx.save(); ctx.strokeStyle = C.muted; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(X, F.pad.t); ctx.lineTo(X, F.pad.t + F.ih); ctx.stroke(); ctx.restore();
    ctx.fillStyle = C.fg;
    for (const [t, x] of [[0, S.xa], [S.T, S.xb]]) { ctx.beginPath(); ctx.arc(F.X(t), F.Y(x), 4.5, 0, 2 * Math.PI); ctx.fill(); }
    ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
    sim.samples.forEach((p, k) => {
      const jm = Math.round(NS * (k ? 0.75 : 0.35));
      ctx.fillStyle = C.fg; ctx.fillText(LABEL[k], F.X(ts[jm]) + 8, F.Y(p.x[jm]) - 8);
    });
  }

  // The phase of each path vs. time, in units of π. The slope is
  // dφ/dτ = (L − S_ref/T)/ħ with L = ½v² − gx, and the bounce adds a jump of π.
  function drawPhaseT() {
    const { ctx, w, h } = prep($('cvPhaseT'));
    const ts = Array.from({ length: NS + 1 }, (_, j) => j * S.T / NS);
    const ys = sim.samples.map(p => {
      const y = Array.from(p.ph, v => v / Math.PI);
      if (p.jump > 0) y.splice(p.jump, 0, NaN);          // break the line at the bounce
      return y;
    });
    const tt = sim.samples.map(p => { const t = ts.slice(); if (p.jump > 0) t.splice(p.jump, 0, NaN); return t; });
    let lo = Infinity, hi = -Infinity;
    for (const y of ys) for (const v of y) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const padY = 0.08 * Math.max(hi - lo, 1);
    const F = frameOf(w, h, [0, S.T], [lo - padY, hi + padY]);
    axes(ctx, F, 'time τ', 'phase φ / π', 5, 6);
    const cols = [C.wave, C.ens];
    // the π jump at the bounce, drawn dotted
    sim.samples.forEach((p, k) => {
      if (p.jump <= 0) return;
      ctx.save(); ctx.strokeStyle = cols[k]; ctx.setLineDash([2, 3]); ctx.lineWidth = 1.5;
      const X = F.X(ts[p.jump]);
      ctx.beginPath(); ctx.moveTo(X, F.Y(p.ph[p.jump - 1] / Math.PI)); ctx.lineTo(X, F.Y(p.ph[p.jump] / Math.PI)); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('bounce: +π', X + 5, F.Y(0.5 * (p.ph[p.jump - 1] + p.ph[p.jump]) / Math.PI));
      ctx.restore();
    });
    ys.forEach((y, k) => curve(ctx, F, tt[k], y, cols[k], 2.4));
    // the two phases now
    const s = sim.tauF * NS, j = Math.min(NS - 1, Math.floor(s)), u = s - j, X = F.X(sim.tauF * S.T);
    ctx.save(); ctx.strokeStyle = C.muted; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(X, F.pad.t); ctx.lineTo(X, F.pad.t + F.ih); ctx.stroke(); ctx.restore();
    const now = sim.samples.map(p => p.ph[j] * (1 - u) + p.ph[j + 1] * u);
    now.forEach((ph, k) => {
      ctx.fillStyle = `hsl(${hue(ph)}, 75%, 52%)`; ctx.strokeStyle = cols[k]; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(X, F.Y(ph / Math.PI), 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    });
    const d = wrap(now[1] - now[0]);
    $('phaseNote').textContent =
      `At τ = ${(sim.tauF * S.T).toFixed(2)}: direct ${(now[0] / Math.PI).toFixed(2)}π, bounce ${(now[1] / Math.PI).toFixed(2)}π, ` +
      `difference ${(d / Math.PI).toFixed(2)}π (wrapped). ` +
      (relative() ? "Phases are measured from the direct arc's average rate S_direct/T, so the direct arc starts and ends at 0."
        : S.Eref === 0 ? 'Raw phase S(τ)/ħ (+π at the bounce): it runs backwards wherever the potential energy beats the kinetic energy.'
        : `Phase (S + E_ref·τ)/ħ (+π at the bounce), E_ref = ${S.Eref.toFixed(2)}: each line's slope is (L + E_ref)/ħ.`);
  }

  function arrow(ctx, x0, y0, x1, y1, color, lw) {
    const ang = Math.atan2(y1 - y0, x1 - x0), L = Math.min(11, 0.4 * Math.hypot(x1 - x0, y1 - y0));
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - L * Math.cos(ang - 0.4), y1 - L * Math.sin(ang - 0.4));
    ctx.lineTo(x1 - L * Math.cos(ang + 0.4), y1 - L * Math.sin(ang + 0.4));
    ctx.closePath(); ctx.fill();
  }

  function drawPhasor() {
    const { ctx, w, h } = prep($('cvPhasor'));
    const [D, Bt] = sim.terms, ref = D.ph;
    // rotate so the direct arrow points right
    const d = [D.amp, 0], b = [Bt.amp * Math.cos(Bt.ph - ref), Bt.amp * Math.sin(Bt.ph - ref)];
    const pts = [[0, 0], d, [d[0] + b[0], d[1] + b[1]]];
    const R = D.amp + Bt.amp;
    const pad = { l: 44, r: 12, t: 10, b: 30 }, iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const sc = Math.min(iw, ih) / (2.3 * R);
    const F = frameOf(w, h, [-iw / 2 / sc, iw / 2 / sc], [-ih / 2 / sc, ih / 2 / sc], pad);
    axes(ctx, F, 'Re', 'Im', 5, 5);
    // circle of all possible sums: |K| between |A_d − A_b| and A_d + A_b
    ctx.save(); ctx.strokeStyle = C.grid; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(F.X(d[0]), F.Y(0), Bt.amp * sc, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    arrow(ctx, F.X(0), F.Y(0), F.X(pts[1][0]), F.Y(pts[1][1]), C.wave, 3);
    arrow(ctx, F.X(pts[1][0]), F.Y(pts[1][1]), F.X(pts[2][0]), F.Y(pts[2][1]), C.ens, 3);
    arrow(ctx, F.X(0), F.Y(0), F.X(pts[2][0]), F.Y(pts[2][1]), C.fg, 2);
    // label each arrow beside its midpoint, pushed out perpendicular to it (away from the triangle's centre)
    const cxm = (pts[1][0] + pts[2][0]) / 3, cym = (pts[1][1] + pts[2][1]) / 3;
    ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    [[pts[0], pts[1], 'direct', C.wave], [pts[1], pts[2], 'bounce', C.ens], [pts[0], pts[2], 'sum', C.fg]].forEach(([p, q, l, col]) => {
      const mx = F.X((p[0] + q[0]) / 2), my = F.Y((p[1] + q[1]) / 2);
      let nx = -(F.Y(q[1]) - F.Y(p[1])), ny = F.X(q[0]) - F.X(p[0]);
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      if ((mx - F.X(cxm)) * nx + (my - F.Y(cym)) * ny < 0) { nx = -nx; ny = -ny; }
      ctx.fillStyle = col; ctx.fillText(l, mx + 16 * nx, my + 16 * ny);
    });
    ctx.textBaseline = 'alphabetic';
  }

  function drawFringe() {
    const { ctx, w, h } = prep($('cvFringe'));
    let ymax = 0;
    for (let i = 0; i < NF; i++) ymax = Math.max(ymax, sim.fK[i], sim.fD[i], sim.fB[i]);
    ymax = Math.min(ymax, 4 * (sim.terms[0].amp + sim.terms[1].amp) ** 2) * 1.08;
    const F = frameOf(w, h, [0, sim.yTopF], [0, ymax], { rot: rotF.on });
    // shade heights where more than two classical paths exist
    ctx.fillStyle = C.pot;
    const dx = sim.yTopF / NF;
    for (let i = 0; i < NF; i++) if (sim.fExtra[i]) Plot.band(ctx, F, 'x', sim.fx[i] - dx / 2, sim.fx[i] + dx / 2);
    axes(ctx, F, 'end height x_b', '|K|²', 8, 5);
    curve(ctx, F, sim.fx, sim.fD, C.wave, 1.5, [5, 4]);
    curve(ctx, F, sim.fx, sim.fB, C.ens, 1.5, [5, 4]);
    curve(ctx, F, sim.fx, sim.fK, C.pi, 2);
    // marker at the chosen end height x_b, across the plot
    const [p0x, p0y] = F.P(S.xb, 0), [p1x, p1y] = F.P(S.xb, ymax);
    ctx.save(); ctx.strokeStyle = C.fg; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(p0x, p0y); ctx.lineTo(p1x, p1y); ctx.stroke(); ctx.restore();
    ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif';
    if (F.rot) { ctx.textAlign = 'right'; ctx.fillText('x_b', p1x - 4, p1y - 4); }
    else { ctx.textAlign = 'left'; ctx.fillText('x_b', p1x + 4, p1y + 12); }
  }

  // ------------------------------------------------------- the packet --
  function resetPacket() {
    ax.reset();
    const q = sim.q = new B.Bouncer(S.h0, S.v0, S.g, S.hbar, S.sigma);
    sim.yTopQ = Math.min(q.X, Math.max(q.orbit.H, q.Emean / S.g) + Math.max(4 * q.dE / S.g, 3 * q.ell) + 1);
    sim.xs = Float64Array.from({ length: NB }, (_, i) => (i + 0.5) * sim.yTopQ / NB);
    sim.Txq = sim.xs.map(b => B.extraPathTime(S.h0, b, S.g));
    sim.tFirst = Math.min(...sim.Txq);
    sim.tEnd = 1.25 * Math.max(sim.tFirst, q.orbit.T);
    sim.t = 0; sim.gaps = [];
    evalPacket();
    $('packetInfo').textContent =
      `From h₀ a third classical path first exists at t = ${sim.tFirst.toFixed(2)} ` +
      `(the ball's bounce period is ${q.orbit.T.toFixed(2)}). The run stops at t = ${sim.tEnd.toFixed(2)}.`;
    dirty = true;
  }

  function evalPacket() {
    const q = sim.q, xs = sim.xs;
    q.setTime(sim.t);
    sim.exact = new Float64Array(NB);
    for (let i = 0; i < NB; i++) {
      const s = xs[i] / q.dx, k = Math.min(q.N - 1, Math.floor(s)), u = s - k;
      sim.exact[i] = (q.re[k] * (1 - u) + q.re[k + 1] * u) ** 2 + (q.im[k] * (1 - u) + q.im[k + 1] * u) ** 2;
    }
    if (sim.t <= 0) {                       // t = 0: the packet itself, all "direct"
      sim.two = sim.exact; sim.dOnly = sim.exact; sim.bOnly = new Float64Array(NB);
    } else {
      const r = B.twoPathPacket(S.h0, S.v0, S.sigma, S.g, S.hbar, sim.t, xs);
      sim.two = new Float64Array(NB); sim.dOnly = new Float64Array(NB); sim.bOnly = new Float64Array(NB);
      for (let i = 0; i < NB; i++) {
        sim.two[i] = (r.dRe[i] + r.bRe[i]) ** 2 + (r.dIm[i] + r.bIm[i]) ** 2;
        sim.dOnly[i] = r.dRe[i] ** 2 + r.dIm[i] ** 2;
        sim.bOnly[i] = r.bRe[i] ** 2 + r.bIm[i] ** 2;
      }
    }
    let md = 0, mx = 0;
    for (let i = 0; i < NB; i++) { md = Math.max(md, Math.abs(sim.two[i] - sim.exact[i])); mx = Math.max(mx, sim.exact[i]); }
    sim.gap = 100 * md / (mx || 1);
    sim.gaps.push({ t: sim.t, gap: sim.gap });
  }

  function advancePacket() {
    if (sim.t >= sim.tEnd) { packetRunning = false; $('btnPlay').textContent = 'Play'; return; }
    // the first step skips the tiny-t frames, which need a very fine quadrature (the packet has barely moved by 0.3)
    sim.t = Math.min(sim.tEnd, sim.t > 0 ? sim.t + S.dt : Math.max(S.dt, Math.min(0.3, 0.05 * sim.tEnd)));
    evalPacket();
    dirty = true;
  }

  function drawPacket() {
    const { ctx, w, h } = prep($('cvPacket'));
    let ymax = 0;
    for (let i = 0; i < NB; i++) ymax = Math.max(ymax, sim.exact[i], Math.min(sim.two[i], 3 * sim.exact[i] + 1e-9));
    const F = frameOf(w, h, [0, sim.yTopQ], [0, ax.max(ymax * 1.1)], { rot: rotP.on });
    ctx.fillStyle = C.pot;
    const dx = sim.yTopQ / NB;
    for (let i = 0; i < NB; i++) if (sim.t > sim.Txq[i]) Plot.band(ctx, F, 'x', sim.xs[i] - dx / 2, sim.xs[i] + dx / 2);
    axes(ctx, F, 'height x', '|ψ|²', 8, 5);
    curve(ctx, F, sim.xs, sim.dOnly, C.wave, 1.3, [5, 4]);
    curve(ctx, F, sim.xs, sim.bOnly, C.ens, 1.3, [5, 4]);
    curve(ctx, F, sim.xs, sim.exact, C.sch, 2.6);
    curve(ctx, F, sim.xs, sim.two, C.pi, 2, [7, 5]);
    $('clockPacket').textContent = `t = ${sim.t.toFixed(2)}`;
  }

  function drawGap() {
    const { ctx, w, h } = prep($('cvGap'));
    const rows = sim.gaps, ts = rows.map(r => r.t), gs = rows.map(r => Math.max(1e-3, r.gap));
    // log scale: the gap runs from ~0.01 % to 100 %
    const lg = gs.map(Math.log10);
    const F = frameOf(w, h, [0, sim.tEnd], [-3, 2.2]);
    axes(ctx, F, 't', 'log₁₀ gap %', 6, 5);
    const X = F.X(sim.tFirst);
    ctx.save();
    ctx.strokeStyle = Plot.off('fg') ? 'transparent' : C.fg; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(X, F.pad.t); ctx.lineTo(X, F.pad.t + F.ih); ctx.stroke(); ctx.restore();
    hline(ctx, F, 0, '1 %', C.potline, [2, 4]);
    curve(ctx, F, ts, lg, C.pi, 2);
    $('gapNote').textContent =
      `Largest difference between the two |ψ|² now: ${sim.gap.toFixed(2)} % of the exact peak. Two paths stay within a percent ` +
      `while the packet falls, bounces and climbs; the error grows as it nears its apex again, where the new paths are about to be born.`;
  }

  function render() { drawBalls(); drawPaths(); drawPhaseT(); drawPhasor(); drawFringe(); drawPacket(); drawGap(); }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    ax = Plot.axisControl('ax', () => { dirty = true; });
    rotF = Plot.rotateButton($('cvFringe'), () => { dirty = true; });
    rotP = Plot.rotateButton($('cvPacket'), () => { dirty = true; });
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        const g = el.dataset.group;
        if (g === 'paths' || g === 'all') computePaths();
        if (g === 'packet' || g === 'all') resetPacket();
      });
    });
    if ($('relPhase')) $('relPhase').addEventListener('change', computePaths);
    // a small margin past each threshold, so the hands clearly never stop
    const pick = E => { S.Eref = E; computePaths(); };
    $('btnCCW').addEventListener('click', () => pick(sim.Eccw + 0.1 * Math.max(1, sim.Eccw - sim.Ecw)));
    $('btnCW').addEventListener('click', () => pick(sim.Ecw - 0.1 * Math.max(1, sim.Eccw - sim.Ecw)));
    $('btnE0').addEventListener('click', () => pick(0));
    $('btnRun').addEventListener('click', () => {
      ballsRunning = !ballsRunning;
      $('btnRun').textContent = ballsRunning ? 'Pause balls' : 'Play balls';
    });
    $('btnPlay').addEventListener('click', () => {
      if (!packetRunning && sim.t >= sim.tEnd) resetPacket();
      packetRunning = !packetRunning;
      $('btnPlay').textContent = packetRunning ? 'Pause' : 'Play';
    });
    $('btnReset').addEventListener('click', resetPacket);
    const redraw = () => { readColors(); dirty = true; };
    window.addEventListener('resize', redraw);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
    computePaths(); resetPacket();
    requestAnimationFrame(loop);
  }

  function loop() {
    if (ballsRunning) {
      if (sim.tauF < 1) sim.tauF = Math.min(1, sim.tauF + 1 / 180);
      else if (++sim.hold > 60) { sim.tauF = 0; sim.hold = 0; }      // pause at T, then go again
      dirty = true;
    }
    if (packetRunning) advancePacket();
    if (dirty) { render(); dirty = false; }
    requestAnimationFrame(loop);
  }

  // test hook: advance without animation frames
  window.__stage45 = {
    step(n) { for (let i = 0; i < n; i++) { sim.tauF = Math.min(1, sim.tauF + 1 / 180); advancePacket(); } render(); },
    state: () => ({ t: sim.t, gap: sim.gap, tFirst: sim.tFirst, count: sim.count }),
  };

  init();
})();
