'use strict';
/* app.js — controls, animation loop and plots for the bouncing ball */
(() => {
  const B = Bounce;
  const $ = id => document.getElementById(id);
  const METHODS = ['exact', 'verlet', 'euler'];
  const LABEL = { exact: 'exact', verlet: 'Verlet', euler: 'Euler' };
  const NBINS = 120, MAXHIST = 6000;

  const S = { h0: 8, v0: 0, g: 1, dt: 0.05, speed: 3 };
  const show = { exact: true, verlet: false, euler: false };   // Verlet and Euler start hidden
  const sim = {};
  let running = true, dirty = true, rot = null;   // rot: density axes swapped

  const { C, readColors, prep, frameOf, axes, curve, ball, fmt } = Plot;
  const shown = () => METHODS.filter(m => show[m]);
  const setSlider = (key, value) => Plot.setSlider(S, key, value);

  // ---------------------------------------------------------- simulation --
  function reset() {
    sim.orbit = B.orbit(S.h0, S.v0, S.g);
    sim.histMax = 1.3 * sim.orbit.H;
    sim.balls = {};
    for (const m of METHODS) sim.balls[m] = new B.Ball(m, S.h0, S.v0, S.g, sim.histMax, NBINS);
    sim.t = 0;
    sim.hist = [];
    sim.yTop = 1.12 * sim.orbit.H;
    record();
    const o = sim.orbit;
    $('dtInfo').textContent =
      `One flight lasts T = ${o.T.toFixed(2)}, which is ${Math.round(o.T / S.dt)} steps of Δt. ` +
      `Impact speed v = ${o.vImp.toFixed(2)}, apex H = ${o.H.toFixed(2)}.`;
    dirty = true;
  }

  function record() {
    const r = { t: sim.t };
    for (const m of METHODS) { const b = sim.balls[m]; r[m] = { x: b.s.x, v: b.s.v, E: b.energy() }; }
    sim.hist.push(r);
    if (sim.hist.length > MAXHIST) sim.hist.shift();
  }

  function advance(n) {
    for (let i = 0; i < n; i++) {
      for (const m of METHODS) sim.balls[m].step(S.dt);
      sim.t += S.dt;
      record();
    }
    dirty = true;
  }

  // ------------------------------------------------------------- drawing --
  function drawScene() {
    const { ctx, w, h } = prep($('cvScene'));
    let top = sim.orbit.H;
    for (const m of METHODS) if (show[m]) top = Math.max(top, sim.balls[m].s.x);
    sim.yTop = Math.max(sim.yTop, 1.12 * top);
    const lanes = shown();   // one lane per ball on show
    const F = frameOf(w, h, [0, lanes.length], [0, sim.yTop], { l: 40, b: 26 });
    axes(ctx, F, '', 'height x', lanes.length, 6, false);

    // apex line
    ctx.save();
    ctx.setLineDash([5, 4]); ctx.strokeStyle = C.potline; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(F.pad.l, F.Y(sim.orbit.H)); ctx.lineTo(F.pad.l + F.iw, F.Y(sim.orbit.H)); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('apex H', F.pad.l + F.iw - 4, F.Y(sim.orbit.H) - 5);
    ctx.restore();

    // floor
    ctx.fillStyle = C.floor;
    ctx.fillRect(F.pad.l, F.Y(0), F.iw, 4);

    const R = Math.max(7, Math.min(16, F.iw / 14));
    const ex = B.exactAt(sim.orbit, sim.t);
    lanes.forEach((m, k) => {
      const cx = F.X(k + 0.5);
      ctx.save();
      ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(LABEL[m], cx, F.Y(0) + 18);
      // analytic ghost
      ctx.strokeStyle = C.fg; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, F.Y(ex.x) - R, R, 0, 2 * Math.PI); ctx.stroke();
      ctx.globalAlpha = 1;
      ball(ctx, cx, F.Y(sim.balls[m].s.x) - R, R, C[m]);
      ctx.restore();
    });
    $('clock').textContent = `t = ${sim.t.toFixed(2)}`;
  }

  function drawPhase() {
    const { ctx, w, h } = prep($('cvPhase'));
    const o = sim.orbit;
    let pm = o.vImp;
    for (const m of METHODS) if (show[m]) pm = Math.max(pm, Math.abs(sim.balls[m].s.v));
    pm *= 1.15;
    const F = frameOf(w, h, [0, sim.yTop], [-pm, pm]);
    axes(ctx, F, 'x', 'p', 6, 6);
    // reference: exact flight parabola and the bounce jump
    const xs = [], up = [];
    for (let i = 0; i <= 300; i++) { const x = o.H * i / 300; xs.push(x); up.push(Math.sqrt(Math.max(0, 2 * (o.g * o.H - o.g * x)))); }
    curve(ctx, F, xs, up, C.potline, 1.2, [5, 4]);
    curve(ctx, F, xs, up.map(p => -p), C.potline, 1.2, [5, 4]);
    curve(ctx, F, [0, 0], [-o.vImp, o.vImp], C.potline, 1.2, [2, 3]);
    // trajectories since the start (last MAXHIST samples)
    const rows = sim.hist;
    for (const m of METHODS) if (show[m]) {
      // break the line at bounces so the jump p → −p is not drawn as a stroke
      const X = [], P = [];
      for (let i = 0; i < rows.length; i++) {
        if (i && rows[i - 1][m].v < 0 && rows[i][m].v > 0) {   // only a bounce turns p from − to +
          X.push(NaN); P.push(NaN);
        }
        X.push(rows[i][m].x); P.push(rows[i][m].v);
      }
      curve(ctx, F, X, P, C[m], m === 'exact' ? 2.4 : 1.6);
      const s = sim.balls[m].s;
      ctx.fillStyle = C[m];
      ctx.beginPath(); ctx.arc(F.X(s.x), F.Y(s.v), 4.5, 0, 2 * Math.PI); ctx.fill();
    }
  }

  // Height vs. time over the last three bounces, with the analytic orbit dashed.
  function drawHeight() {
    const { ctx, w, h } = prep($('cvHeight'));
    const tw = Math.max(3 * sim.orbit.T, 10 * S.dt), t0 = Math.max(0, sim.t - tw), t1 = Math.max(sim.t, t0 + tw);
    const rows = sim.hist.filter(r => r.t >= t0), ts = rows.map(r => r.t);
    const F = frameOf(w, h, [t0, t1], [0, sim.yTop]);
    axes(ctx, F, 't', 'height x', 6, 6);
    Plot.hline(ctx, F, sim.orbit.H, 'apex H', C.potline, [2, 3]);
    for (const m of shown()) curve(ctx, F, ts, rows.map(r => r[m].x), C[m], m === 'exact' ? 2.6 : 1.8);
    const n = 600, at = [], ax = [];
    for (let i = 0; i <= n; i++) { const t = t0 + (sim.t - t0) * i / n; at.push(t); ax.push(B.exactAt(sim.orbit, t).x); }
    curve(ctx, F, at, ax, C.fg, 1.2, [5, 4]);
  }

  // Density drawn sideways (rho across, height up) so its height axis lines up with the
  // balls; the Rotate button puts height along the bottom instead.
  function drawDensity() {
    const { ctx, w, h } = prep($('cvDensity'));
    const H = sim.orbit.H, bw = sim.histMax / NBINS;
    const xs = Array.from({ length: NBINS }, (_, j) => (j + 0.5) * bw);
    const dens = {};
    let rmax = 2.5 / H;
    for (const m of shown()) { dens[m] = sim.balls[m].density(); for (const v of dens[m]) rmax = Math.max(rmax, v); }
    rmax = Math.min(rmax, 8 / H) * 1.1;
    const F = frameOf(w, h, [0, rmax], [0, sim.yTop], { l: 40, b: 26, rot: rot.on });
    ctx.fillStyle = C.pot;     // above the apex H
    Plot.band(ctx, F, 'y', H, sim.yTop);
    axes(ctx, F, 'ρ(x)', 'height x', 5, 6);
    ctx.save(); Plot.clip(ctx, F);
    ctx.fillStyle = C.exact; ctx.globalAlpha = 0.22;
    for (let j = 0; j < NBINS; j++) Plot.rect(ctx, F, 0, dens.exact[j], j * bw, (j + 1) * bw);
    ctx.restore();
    for (const m of shown()) curve(ctx, F, dens[m], xs, C[m], m === 'exact' ? 1.6 : 1.8);
    const ax = [], ay = [];
    for (let i = 0; i < 600; i++) { const x = H * (1 - Math.pow(1 - i / 600, 2)); ax.push(x); ay.push(B.classicalDensity(x, H)); }
    curve(ctx, F, ay, ax, C.fg, 1.4, [5, 4]);
    // where each ball is right now: a line across at its height, and the ball sitting on ρ(x)
    ctx.save(); Plot.clip(ctx, F);
    for (const m of shown()) {
      const x = sim.balls[m].s.x, r = Math.min(B.classicalDensity(Math.min(x, 0.999 * H), H), 0.97 * rmax);
      const [x0, y0] = F.P(0, x), [x1, y1] = F.P(rmax, x), [bx, by] = F.P(r, x);
      ctx.strokeStyle = C[m]; ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ball(ctx, bx, by, 6, C[m]);
    }
    ctx.restore();
  }

  function updateTable() {
    const o = sim.orbit, ex = B.exactAt(o, sim.t), E0 = o.g * o.H;
    const per = b => { const bt = b.s.bounceTimes; return bt.length >= 2 ? bt[bt.length - 1] - bt[bt.length - 2] : NaN; };
    const rows = [
      ['height x now', ex.x, m => sim.balls[m].s.x],
      ['velocity v now', ex.v, m => sim.balls[m].s.v],
      ['bounces so far', ex.bounces, m => sim.balls[m].s.bounces, 0],
      ['last bounce period', o.T, m => per(sim.balls[m])],
      ['apex of last flight', o.H, m => sim.balls[m].lastApex],
      ['energy E', E0, m => sim.balls[m].energy()],
      ['energy error (%)', 0, m => 100 * (sim.balls[m].energy() - E0) / E0, 4],
    ];
    $('obsBody').innerHTML = rows.map(([lab, a, f, d = 3]) =>
      `<tr><td>${lab}</td><td>${fmt(a, d)}</td>` +
      shown().map(m => `<td>${fmt(f(m), d)}</td>`).join('') + '</tr>').join('');
    const bt = sim.balls.exact.s.bounceTimes;
    const k = bt.length, tk = k ? o.t1 + (k - 1) * o.T : NaN;
    $('obsNote').textContent = k
      ? `Bounce #${k} of the event-driven ball happened at t = ${bt[k - 1].toFixed(6)}; the analytic time is ${tk.toFixed(6)}. ` +
        (show.verlet ? 'The stepping methods only notice a bounce at the end of a step, so their bounce times are uncertain by up to Δt.' : '')
      : 'No bounce yet.';
  }

  function render() { drawScene(); drawDensity(); drawPhase(); drawHeight(); updateTable(); }

  // ------------------------------------------------------------ controls --
  function init() {
    readColors();
    document.querySelectorAll('input[type=range][data-key]').forEach(el => {
      setSlider(el.dataset.key, S[el.dataset.key]);
      el.addEventListener('input', () => {
        setSlider(el.dataset.key);
        if (!el.hasAttribute('data-noreset')) reset();
      });
    });
    // one switch shows or hides both stepping methods (balls, curves, legend entries, table columns)
    const showNum = () => {
      show.verlet = show.euler = $('showNum').checked;
      document.querySelectorAll('[data-num]').forEach(el => { el.hidden = !show.verlet; });
      dirty = true;
    };
    $('showNum').addEventListener('change', showNum);
    showNum();
    rot = Plot.rotateButton($('cvDensity'), () => { dirty = true; });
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
