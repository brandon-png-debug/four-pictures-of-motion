'use strict';
/* presentation.js — the story as slides, built from the stages' own pieces */
(() => {
  const B = Bounce;
  const { C, readColors, prep, frameOf, axes, curve, ball } = Plot;
  const $ = id => document.getElementById(id);
  const G = 1;

  // ------------------------------------------------------------ systems --
  // One ball, a few balls, many balls. Every ball follows its exact orbit (B.orbit /
  // B.exactAt), so any time can be drawn directly. Each system keeps its own clock, which
  // restarts when you move into its slides from another system's.
  const RAMP_LIGHT = ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#104281'];
  const RAMP_DARK = ['#184f95', '#256abf', '#3987e5', '#6da7ec', '#b7d3f6'];
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  function rampColor(f) {            // stage 3's sequential blue ramp: light = low, dark = high
    const r = C.dark ? RAMP_DARK : RAMP_LIGHT, s = Math.min(0.9999, Math.max(0, f)) * (r.length - 1);
    const i = Math.floor(s), u = s - i, a = hex(r[i]), b = hex(r[i + 1]);
    return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * u)).join(',')})`;
  }
  // a fixed random sequence, so the cloud is the same every time the page loads
  let seed = 12345;
  const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let z = seed; z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61); return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());

  function makeSystem(key, starts, opts) {
    const orbits = starts.map(([x, v]) => B.orbit(x, v, G));
    const apex = orbits.map(o => o.H).sort((a, b) => a - b);
    const top = apex[Math.min(apex.length - 1, Math.floor(0.995 * apex.length))];   // ignore the rare outlier
    // colour by energy rank, so the ramp is used evenly
    const rank = new Float64Array(orbits.length);
    orbits.map((o, i) => [o.H, i]).sort((a, b) => a[0] - b[0]).forEach(([, i], r) => { rank[i] = orbits.length > 1 ? r / (orbits.length - 1) : 0.5; });
    return Object.assign({
      key, orbits, rank, t: 0, yTop: 1.15 * top, binTop: Math.max(...orbits.map(o => o.H)),
      Tref: B.orbit(8, 0, G).T, mean: [],
      hist: null, histTime: 0, rmax: 0,
      lane: orbits.map((_, i) => orbits.length === 1 ? 0.5 : opts.lanes ? (i + 0.5) / orbits.length : 0.04 + 0.92 * rand()),
    }, opts);
  }
  const SYS = {
    one: makeSystem('one', [[8, 0]], { speed: 3, lanes: true, names: { ball: 'The ball', density: 'Where the ball spends its time' } }),
    // stage 2's defaults: 5 balls from rest, evenly spaced from 7 to 9
    few: makeSystem('few', [7, 7.5, 8, 8.5, 9].map(h => [h, 0]), { speed: 5, lanes: true,
      names: { ball: 'The balls', density: 'Where the balls spend their time' } }),
    // stage 3's defaults: a cloud around h = 8 with σx = 0.5, σp = 1
    many: makeSystem('many', Array.from({ length: 3000 }, () => {
      let x = 8 + 0.5 * gauss(), v = 1 * gauss();
      if (x < 0) { x = -x; v = -v; }
      return [x, v];
    }), { speed: 5, lanes: false, names: { ball: 'The balls (colour = energy)', density: 'Where the balls are now' } }),
  };
  // Two paths (stage 4's defaults): leave height XA, arrive at XB a time TT later. The ball
  // clock tau runs 0 → TT, holds for a moment at the end, and starts again.
  const XA = 4, XB = 3, TT = 2.5, HBAR = 1, HOLD = 1.2;
  SYS.two = (() => {
    const tp = B.twoPaths(XA, XB, TT, G), paths = [tp.direct, tp.bounce];
    const vAt = (p, tau) => p.n === 0 || tau <= p.t1 ? p.v0 - G * tau : p.u - G * (tau - p.t1);
    // the energy zero is chosen so both hands only ever turn forwards (anticlockwise): only the
    // angle between them matters, and the reversing direct-arc hand would only distract
    let Lmin = Infinity, Lmax = -Infinity, top = Math.max(XA, XB);
    for (const p of paths) for (let j = 0; j <= 400; j++) {
      const tau = TT * j / 400, r = B.twoPathAt(XA, p, tau, G), v = vAt(p, tau), L = 0.5 * v * v - G * r.x;
      Lmin = Math.min(Lmin, L); Lmax = Math.max(Lmax, L); top = Math.max(top, r.x);
    }
    const Eref = -Lmin + 0.1 * Math.max(1, Lmax - Lmin);
    // chance of arriving at each end height b: |K_direct + K_bounce|², and each alone. (With
    // these settings no third, two-bounce path reaches any of these heights in time TT.)
    const NF = 300, ftop = Math.max(top * 1.15, XA + 4), fx = [], fK = [], fD = [], fB = [];
    let ampMax = 0;
    for (let i = 0; i < NF; i++) {
      const b = (i + 0.5) * ftop / NF, q = B.twoPaths(XA, b, TT, G), d = B.pathTerm(q.direct, HBAR), bb = B.pathTerm(q.bounce, HBAR);
      fx.push(b); fD.push(d.amp * d.amp); fB.push(bb.amp * bb.amp); fK.push((d.re + bb.re) ** 2 + (d.im + bb.im) ** 2);
      ampMax = Math.max(ampMax, d.amp + bb.amp);
    }
    // one bright band and one dark band to label: the peak nearest 70 % of the way up, and the
    // valley just below it
    const peaks = [], dips = [];
    for (let i = 1; i < NF - 1; i++) {
      if (fK[i] > fK[i - 1] && fK[i] >= fK[i + 1]) peaks.push(i);
      if (fK[i] < fK[i - 1] && fK[i] <= fK[i + 1]) dips.push(i);
    }
    const near = (list, b) => list.reduce((a, i) => Math.abs(fx[i] - b) < Math.abs(fx[a] - b) ? i : a, list[0]);
    const iPeak = near(peaks, 0.7 * ftop), iDip = near(dips.filter(i => i < iPeak), fx[iPeak]);
    return {
      key: 'two', speed: 1, t: 0, names: {}, paths, terms: paths.map(p => B.pathTerm(p, HBAR)), Eref, vAt,
      yTop: 1.15 * top, ftop, fx, fK, fD, fB, ampMax, iPeak, iDip,
      // both path terms for any end height b
      termsAt(b) { const q = B.twoPaths(XA, b, TT, G); return [B.pathTerm(q.direct, HBAR), B.pathTerm(q.bounce, HBAR)]; },
      tau() { return Math.min(TT, this.t % (TT + HOLD)); },
      at(k, tau) { const r = B.twoPathAt(XA, this.paths[k], tau, G); return { x: r.x, ph: (r.S + this.Eref * tau) / HBAR + Math.PI * r.bounces }; },
    };
  })();
  // Many paths between the same two points (stage 5's PathSum). One fixed set of random
  // wiggles (built once with size 1) is scaled by `amp`, so the picture changes smoothly as
  // the wiggles grow. Phases are measured from the classical straight-there path, as on stage 5.
  SYS.sum = (() => {
    const NS = 96, eps = TT / NS;
    const ps = new B.PathSum({ xa: XA, xb: XB, T: TT, g: G, hbar: HBAR, M: 400, amp: 1, ns: NS, nMax: 2 });
    const base = ps.paths.map(p => {
      const f = ps.families[p.fam];
      return { fam: p.fam, classical: p.classical, y0: f.y, d: Float64Array.from(p.y, (v, j) => v - f.y[j]) };
    });
    const action = y => { let S = 0; for (let j = 0; j < NS; j++) { const d = y[j + 1] - y[j]; S += d * d / (2 * eps) - 0.5 * eps * G * (Math.abs(y[j]) + Math.abs(y[j + 1])); } return S; };
    const ref = action(ps.families[0].y);
    const s = {
      key: 'sum', speed: 1, t: 0, names: {}, NS, M: base.length, amp: -1, lane: base.map(() => 0.12 + 0.76 * rand()),
      tau() { return Math.min(TT, this.t % (TT + HOLD)); },
      // paths (heights, unfolded: below 0 = past a bounce) and final phases for wiggle size a
      build(a) {
        if (Math.abs(a - this.amp) < 1e-9) return;
        this.amp = a;
        this.ys = base.map(b => Float64Array.from(b.y0, (v, j) => v + a * b.d[j]));
        this.phi = this.ys.map(y => {
          let cr = 0; for (let j = 0; j < NS; j++) if (y[j] * y[j + 1] < 0) cr++;
          return (action(y) - ref) / HBAR + Math.PI * cr;
        });
        this.sum = [0, 0];
        for (const p of this.phi) { this.sum[0] += Math.cos(p) / this.M; this.sum[1] += Math.sin(p) / this.M; }
      },
      base, yTop: SYS.two.yTop,
    };
    s.build(0.6);
    return s;
  })();

  // The quantum packet from the same start as the cloud of slides 9–12 (h = 8, Δx = 0.5,
  // Δp = 1, ħ = 1): stage 5's time-sliced path integral, and stage 6's exact Schrödinger
  // answer for comparison. The path integral sets the clock; built when first needed.
  SYS.pi = {
    key: 'pi', speed: 2, t: 0, names: {}, eps: 0.05,
    ensure() {
      if (this.q) return;
      this.q = new B.Bouncer(8, 0, G, HBAR, 0.5);
      this.yTop = SYS.many.yTop;
    },
    reset() { this.ensure(); this.sb = new B.SlicedBouncer(8, 0, G, HBAR, 0.5, this.eps, this.q.X); this.t = 0; },
    step() {                                    // slices until the path integral reaches the clock (a few per frame at most)
      for (let k = 0; k < 8 && this.sb.t < this.t - 0.5 * this.eps; k++) this.sb.slice();
      this.t = Math.min(this.t, this.sb.t + this.eps);
    },
    // ⟨x⟩(t) over a long run, for the classical cloud and the exact quantum packet (computed once)
    longRun() {
      if (this.lr) return this.lr;
      const q = this.q, t1 = 1.12 * q.Trev, n = 900, ts = [], xq = [], xc = [], orb = SYS.many.orbits;
      for (let i = 0; i <= n; i++) {
        const t = t1 * i / n; ts.push(t);
        q.setTime(t); xq.push(q.observables().x);
        let m = 0; for (const o of orb) m += B.exactAt(o, t).x; xc.push(m / orb.length);
      }
      return (this.lr = { ts, xq, xc, t1 });
    },
  };

  // Inside Schrödinger's answer: the same packet (SYS.pi.q), taken apart into its energy
  // levels. Each level's energy is shown as the height a ball with that energy reaches.
  SYS.sch = {
    key: 'sch', speed: 1, t: 0, names: {},
    reset() {
      SYS.pi.ensure();
      const q = this.q = SYS.pi.q, wmax = Math.max(...q.w);
      this.levels = [];
      for (let n = 0; n < q.M; n++) if (q.w[n] > 2e-3 * wmax) this.levels.push(n);
      this.levels = this.levels.slice(0, 24);
      this.wmax = wmax; this.yTop = SYS.many.yTop; this.t = 0;
    },
    // a level's clock, watched from a frame that turns with the average level
    meanPhase(n, t) { const q = this.q; return Math.atan2(q.ci[n], q.cr[n]) - (q.E[n] - q.E[q.nBar]) * t / q.hbar; },
    // the same with the steady bounce taken out too: only the uneven spacing is left (stage 6's clocks)
    fanPhase(n, t) {
      const q = this.q, lin = q.E[q.nBar] + (n - q.nBar) * q.dE1;
      return Math.atan2(q.ci[n], q.cr[n]) - (q.E[n] - lin) * t / q.hbar;
    },
  };

  const PCOL = () => [C.wave, C.ens];          // direct arc, one bounce (as on stage 4)
  const PLABEL = ['straight there', 'via the floor'];
  const colourOf = (s, i) => s.key === 'one' ? C.exact : rampColor(s.rank[i]);

  // ------------------------------------------------------------- slides --
  // Each slide names its system and the panels it shows, in order.
  const SLIDES = [
    { sys: 'one', panels: ['ball'], title: 'A bouncing ball',
      text: 'A perfectly elastic ball, dropped from rest. Gravity pulls it down, the floor sends it straight back up ' +
        'with the same speed, and nothing is lost, so it climbs back to the same height every time.' },
    { sys: 'one', panels: ['ball', 'height'], title: 'Its height over time',
      text: 'The same ball, with its height recorded as time goes on. Each flight is a parabola: fast near the floor, ' +
        'slow near the top. The bounce reverses the velocity at once, so every flight starts with a sharp corner.' },
    { sys: 'one', panels: ['ball', 'phase'], title: 'Phase space',
      text: 'The same motion drawn another way: height up the side and momentum p = mv across (negative while falling, ' +
        'positive while rising). Each bounce the point goes once round the same loop, p = ±m√(2g(H − x)), ' +
        'jumping straight across at the floor as p flips sign.' },
    { sys: 'one', panels: ['ball', 'density'], title: 'Where the ball spends its time',
      text: 'Add up the time the ball spends at each height. Most piles up near the top, where it is slow; least ' +
        'near the floor, where it is fast. The pile settles onto ρ(x) = 1/(2√(H(H − x))), the classical curve the ' +
        'quantum |ψ|² is compared with later.' },

    { sys: 'few', panels: ['ball'], title: 'A few balls',
      text: 'Now five balls, dropped together from heights between 7 and 9. Each one bounces exactly like the first ' +
        'ball, but a higher drop takes longer per bounce, so they slowly drift out of step.' },
    { sys: 'few', panels: ['ball', 'height'], title: 'Their heights over time',
      text: 'Each ball draws its own train of parabolas, the higher drops a little wider. The trains start together and ' +
        'slide apart. Because the heights are evenly spaced, they come back almost into step much later, near t ≈ 250.' },
    { sys: 'few', panels: ['ball', 'phase'], title: 'Phase space',
      text: 'Every ball goes round its own loop, a wider one for a higher drop. The points start lined up and spread ' +
        'around their loops, because the wider loops take longer to go round.' },
    { sys: 'few', panels: ['ball', 'density'], title: 'Where the balls spend their time',
      text: 'Add up the time all five balls spend at each height. The pile settles onto the average of their five ρ ' +
        'curves (dashed): each ball fills in its own curve, whether the balls are in step or not.' },

    { sys: 'many', panels: ['ball'], title: 'Many balls',
      text: 'Now 3000 balls, starting from a small spread of heights and speeds around h = 8 (colour = energy). They ' +
        'start as a tight clump, which smears out over a dozen or so bounces and never gathers again.' },
    { sys: 'many', panels: ['ball', 'height'], title: 'Heights over time',
      text: 'Thin lines: the heights of a few of the balls. Thick line: the average height of all of them. The average ' +
        'bounces at first, then dies down to a steady level as the balls fall out of step.' },
    { sys: 'many', panels: ['ball', 'phase'], title: 'Phase space',
      text: 'One dot per ball. The clump is sheared around the loops, the higher-energy balls lagging, into a long thin ' +
        'spiral. Its area never changes (Liouville’s theorem); it only gets stretched.' },
    { sys: 'many', panels: ['ball', 'density'], title: 'Where the balls are now',
      text: 'A histogram of where the balls are at this moment, not a time average. It starts as a narrow peak that ' +
        'moves with the clump; once the balls have spread round their orbits it stops changing and sits on the dashed ' +
        'curve, the average of every ball’s own ρ.' },

    { sys: 'two', panels: ['pballs', 'pheight'], title: 'Two ways to get there',
      text: 'A new question: a ball has to leave height 4 and be at height 3 exactly a time 2.5 later. There are just two ' +
        'ways to do it: one arc straight there, or down to the floor, bounce, and up. A classical ball takes one of them. ' +
        'Quantum mechanics says: take both.' },
    { sys: 'two', panels: ['pballs', 'pclock'], title: 'Each path carries a clock',
      text: 'Give each path a clock hand that turns as its ball moves: faster when the ball is fast and low, slower when it ' +
        'is slow and high, and half a turn extra at the bounce. The two hands finish pointing different ways. Only the ' +
        'angle between them matters.' },
    { sys: 'two', panels: ['arrows', 'fringe'], title: 'Adding the arrows',
      text: 'Lay the final hands head to tail: the total arrow sets the chance of arriving. Height 3 was just our question; ' +
        'move the end height (drag it, or let it sweep) and the angle changes. Lined-up arrows make a bright band, opposite ' +
        'ones cancel. Either path alone gives no bands (dashed).' },

    { sys: 'sum', panels: ['pballsall', 'allpaths'], title: 'Every path, not just two',
      text: 'Quantum mechanics does not stop at the two sensible routes: it adds up every way of getting from start to ' +
        'end in the time allowed. Here are 400 of them, random wiggles around the two classical paths (bold). Each one ' +
        'carries its own clock hand, exactly as on slide 14.' },
    { sys: 'sum', panels: ['allpaths', 'chain'], title: 'Most paths cancel',
      text: 'Lay all 400 final arrows head to tail. Paths close to a classical one finish at nearly the same angle, so ' +
        'their arrows run straight; wilder ones point every which way and curl up. Watch the wiggles grow: only the ' +
        'paths near the two classical ones keep counting, which is why slide 15 already gave a good answer.' },
    { sys: 'pi', panels: ['pcloud', 'pidens'], title: 'From paths to a wave',
      text: 'Now start from the same cloud as slides 9–12 and add up paths from every height, one small time step at a ' +
        'time. The result is the quantum wave: its |ψ|² (pink) is the chance of finding the ball at each height. While ' +
        'the ball falls it matches the classical balls (green); at the floor it grows fringes the balls cannot make.' },
    { sys: 'pi', panels: ['qwave', 'pischr'], title: 'The same answer as Schrödinger\u2019s equation',
      text: 'Adding up paths gives the same wave as solving Schrödinger\u2019s equation directly (blue): the two agree ' +
        'to well under a percent. On the left, that wave drawn as a ball, wide where the ball is likely to be. Next: ' +
        'what Schrödinger\u2019s answer is made of.' },

    { sys: 'sch', panels: ['levels'], wide: true, title: 'Only certain energies fit',
      text: 'Schrödinger’s answer is built from standing waves, like a guitar string’s harmonics. Each is zero at ' +
        'the floor and fades out above the height its energy reaches (dashed), so only certain energies fit. The waves ' +
        'are short near the floor, where a ball is fast, and long near the top, where it is slow.' },
    { sys: 'sch', panels: ['leveln', 'levelnsq'], title: 'High levels look classical',
      text: 'One standing wave at a time, from the lowest level up to the 30th. Its |ψ|² is where it puts the ball. The ' +
        'lowest levels look nothing like a bouncing ball; by the 30th the wiggles average onto the classical curve from ' +
        'slide 4 (dashed). Quantum turns into classical as the energy grows.' },
    { sys: 'sch', panels: ['weights', 'lclocks'], title: 'The packet is a mix of levels, each with a clock',
      text: 'The packet from slide 18 is just a handful of levels added together: five make up 95 % of it (left). Each level ' +
        'carries a clock hand, like the paths on slide 14. Seen from a clock turning with the average level, each hand ' +
        'turns once more per bounce than the one below: that beat is the bounce.' },
    { sys: 'sch', panels: ['lclocks', 'longrun'], speed: 30, restart: true, title: 'Why it falls apart, and comes back',
      text: 'Take out the steady bounce too (faint hands: the start). The levels are not evenly spaced, so the hands fan out ' +
        'and the packet smears. At T_rev/2 the three biggest line up again, the outer two flipped: the packet re-forms ' +
        'half a bounce late. At T_rev they line up fully, but the others lag, so only about 87 % comes back.' },
  ];

  let slide = 0, last = null;
  const sysNow = () => SYS[SLIDES[slide].sys];
  const positions = s => s.orbits.map(o => B.exactAt(o, s.t));

  // histogram of the balls' heights over time (one / few), started afresh when its slide opens
  const NB = 40;
  function resetHist(s) { s.hist = new Float64Array(NB); s.histTime = 0; s.rmax = 0; }
  function sampleHeights(s, t0, t1) {
    const n = 12, bw = s.binTop / NB;
    for (let i = 0; i < n; i++) {
      const tt = t0 + (t1 - t0) * (i + 0.5) / n;
      for (const o of s.orbits) { const j = Math.min(NB - 1, Math.floor(B.exactAt(o, tt).x / bw)); s.hist[j] += (t1 - t0) / n / s.orbits.length; }
    }
    s.histTime += t1 - t0;
  }

  // --------------------------------------------------------------- panels --
  // All panels share the vertical frame, so the balls line up with their points on the graphs.
  const PAD = { l: 44, r: 16, t: 14, b: 34 };

  function drawBall() {
    const s = sysNow(), { ctx, w, h } = prep($('cvBall'));
    const F = frameOf(w, h, [0, 1], [0, s.yTop], PAD);
    axes(ctx, F, '', 'height', 1, 4, false);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 5);
    const pos = positions(s), n = s.orbits.length;
    if (s.key === 'many') {
      // dots; each ball keeps its own sideways place
      ctx.save(); Plot.clip(ctx, F);
      pos.forEach((e, i) => {
        ctx.fillStyle = colourOf(s, i);
        ctx.beginPath(); ctx.arc(F.X(s.lane[i]), F.Y(e.x) - 2.5, 2.5, 0, 2 * Math.PI); ctx.fill();
      });
      ctx.restore();
      return;
    }
    const R = Math.max(8, Math.min(22, F.iw / (n === 1 ? 10 : 3 * n)));
    if (n === 1) Plot.hline(ctx, F, s.orbits[0].H, 'top of every bounce', C.potline);
    pos.forEach((e, i) => {
      const cx = F.X(s.lane[i]);
      if (n > 1) {                     // each ball's own top, as a short dashed mark over its lane
        ctx.save(); ctx.strokeStyle = C.potline; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx - 1.8 * R, F.Y(s.orbits[i].H)); ctx.lineTo(cx + 1.8 * R, F.Y(s.orbits[i].H)); ctx.stroke(); ctx.restore();
      }
      if (n === 1 && SLIDES[slide].panels.length > 1) {
        // a guide at the ball's height, level with its point on the graph next to it
        ctx.save(); ctx.strokeStyle = C.exact; ctx.globalAlpha = 0.5; ctx.setLineDash([2, 4]); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(F.pad.l, F.Y(e.x)); ctx.lineTo(F.pad.l + F.iw, F.Y(e.x)); ctx.stroke(); ctx.restore();
      }
      ball(ctx, cx, F.Y(e.x) - R, R, colourOf(s, i));   // resting on its height: the bottom of the ball is at x
    });
  }

  function drawHeight() {
    const s = sysNow(), { ctx, w, h } = prep($('cvHeight'));
    const win = 3 * s.Tref, t0 = Math.max(0, s.t - win), t1 = t0 + win;
    const F = frameOf(w, h, [t0, t1], [0, s.yTop], PAD);
    axes(ctx, F, 'time', 'height', 6, 4);
    const trace = (o, col, lw) => {
      const n = 300, ts = [], xs = [];
      for (let i = 0; i <= n; i++) { const u = t0 + (s.t - t0) * i / n; ts.push(u); xs.push(B.exactAt(o, u).x); }
      curve(ctx, F, ts, xs, col, lw);
    };
    const dot = (x, col, r) => {
      ctx.fillStyle = col; ctx.strokeStyle = C.card; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(F.X(s.t), F.Y(x), r, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    };
    if (s.key === 'many') {
      // a few balls, thin, and the mean height of all of them, thick
      const step = Math.floor(s.orbits.length / 24);
      ctx.save(); ctx.globalAlpha = 0.45;
      for (let i = 0; i < s.orbits.length; i += step) trace(s.orbits[i], colourOf(s, i), 1);
      ctx.restore();
      const m = s.mean.filter(r => r.t >= t0);
      curve(ctx, F, m.map(r => r.t), m.map(r => r.x), C.fg, 3);
      if (m.length) dot(m[m.length - 1].x, C.fg, 6);
      return;
    }
    if (s.key === 'one') Plot.hline(ctx, F, s.orbits[0].H, '', C.potline);
    s.orbits.forEach((o, i) => trace(o, colourOf(s, i), s.key === 'one' ? 2.6 : 2));
    positions(s).forEach((e, i) => dot(e.x, colourOf(s, i), s.key === 'one' ? 6 : 5));
  }

  // Phase space with height up the side (the balls' scale) and momentum across. m = 1, so
  // p = v. Each loop runs anticlockwise: down the left, across the bottom, up the right.
  function drawPhase() {
    const s = sysNow(), { ctx, w, h } = prep($('cvPhase'));
    const vmax = Math.sqrt(2 * G * s.yTop / 1.15), pm = 1.2 * vmax;
    const F = frameOf(w, h, [-pm, pm], [0, s.yTop], PAD);
    axes(ctx, F, 'momentum p', 'height', 6, 4);
    ctx.save(); ctx.strokeStyle = C.potline; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(F.X(0), F.Y(0.12 * s.yTop)); ctx.lineTo(F.X(0), F.pad.t); ctx.stroke(); ctx.restore();
    const loop = (H, col, lw, dash) => {
      const n = 200, xs = [], ps = [];
      for (let i = 0; i <= n; i++) { const x = H * (1 - Math.pow(i / n, 2)); xs.push(x); ps.push(-Math.sqrt(2 * G * (H - x))); }
      curve(ctx, F, ps, xs, col, lw, dash);
      curve(ctx, F, ps.map(p => -p), xs, col, lw, dash);
      curve(ctx, F, [-Math.sqrt(2 * G * H), Math.sqrt(2 * G * H)], [0, 0], col, lw * 0.7, [4, 4]);
    };
    const pos = positions(s);
    if (s.key === 'many') {
      loop(8, C.fg, 1.2, [5, 4]);                     // the single ball's loop, for reference
      ctx.save(); Plot.clip(ctx, F);
      pos.forEach((e, i) => { ctx.fillStyle = colourOf(s, i); ctx.fillRect(F.X(e.v) - 1.5, F.Y(e.x) - 1.5, 3, 3); });
      ctx.restore();
    } else {
      s.orbits.forEach((o, i) => loop(o.H, colourOf(s, i), s.key === 'one' ? 2.2 : 1.6));
      if (s.key === 'one') {
        const H = s.orbits[0].H;
        const arrowAt = (x, up) => {
          const p = (up ? 1 : -1) * Math.sqrt(2 * G * (H - x)), dir = up ? -1 : 1, X = F.X(p), Y = F.Y(x), a = 7;
          ctx.fillStyle = C.exact; ctx.beginPath();
          ctx.moveTo(X, Y + dir * a); ctx.lineTo(X - a * 0.8, Y - dir * a * 0.6); ctx.lineTo(X + a * 0.8, Y - dir * a * 0.6); ctx.closePath(); ctx.fill();
        };
        arrowAt(0.45 * H, false); arrowAt(0.45 * H, true);
      }
      pos.forEach((e, i) => {
        ctx.fillStyle = colourOf(s, i); ctx.strokeStyle = C.card; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(F.X(e.v), F.Y(e.x), s.key === 'one' ? 7 : 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      });
    }
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('falling', F.X(-0.4 * vmax), F.Y(0.35 * s.yTop / 1.15));
    ctx.fillText('rising', F.X(0.4 * vmax), F.Y(0.35 * s.yTop / 1.15));
    ctx.fillText('bounce: p → −p', F.X(0), F.Y(0) - 10);
  }

  // Density sideways: height up the side, ρ across.
  function drawDensity() {
    const s = sysNow(), { ctx, w, h } = prep($('cvDensity'));
    let bars, bw, top;
    if (s.key === 'many') {          // where the balls are right now
      top = s.yTop; bw = top / NB; bars = new Float64Array(NB);
      for (const e of positions(s)) { const j = Math.floor(e.x / bw); if (j >= 0 && j < NB) bars[j] += 1 / (s.orbits.length * bw); }
    } else {                         // time average since the slide opened
      top = s.binTop; bw = top / NB;
      bars = s.hist.map(v => s.histTime > 0 ? v / (s.histTime * bw) : 0);
    }
    // the curve the bars settle onto: the average of every ball's own ρ (exact for one ball)
    const xs = [], rs = [];
    if (s.key === 'one') {
      const H = s.orbits[0].H;
      for (let i = 0; i < 400; i++) { const x = H * (1 - Math.pow(1 - i / 400, 2)); xs.push(x); rs.push(B.classicalDensity(x, H)); }
    } else {
      const nb = s.key === 'many' ? NB : 160, b2 = top / nb;
      for (let j = 0; j < nb; j++) {
        let m = 0;
        for (const o of s.orbits) m += B.classicalBinMass(j * b2, (j + 1) * b2, o.H);
        xs.push((j + 0.5) * b2); rs.push(m / (s.orbits.length * b2));
      }
    }
    // a steady axis: it only ever grows while the slide is open
    let want = s.key === 'one' ? 4.5 / s.orbits[0].H : 0;
    if (s.key !== 'one') { for (const v of rs) want = Math.max(want, v); for (const v of bars) want = Math.max(want, v); want *= 1.1; }
    s.rmax = Math.max(s.rmax, want);
    const F = frameOf(w, h, [0, s.rmax], [0, s.yTop], PAD);
    axes(ctx, F, s.key === 'many' ? 'ρ(x)  (fraction of balls per unit height)' : 'ρ(x)  (time spent per unit height)', 'height', 5, 4);
    ctx.save(); Plot.clip(ctx, F); ctx.fillStyle = C.exact; ctx.globalAlpha = 0.3;
    for (let j = 0; j < NB; j++) Plot.rect(ctx, F, 0, bars[j], j * bw, (j + 1) * bw);
    ctx.restore();
    curve(ctx, F, rs, xs, C.fg, 1.8, [6, 4]);
    if (s.key === 'one') {           // the ball now, riding on the curve at its height
      const H = s.orbits[0].H, x = B.exactAt(s.orbits[0], s.t).x, r = Math.min(B.classicalDensity(Math.min(x, 0.999 * H), H), 0.97 * s.rmax);
      ctx.save(); Plot.clip(ctx, F);
      ctx.fillStyle = C.exact; ctx.strokeStyle = C.card; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(F.X(r), F.Y(x), 7, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(s.key === 'many' ? `t = ${s.t.toFixed(0)}` : `${(s.histTime / s.Tref).toFixed(1)} bounces recorded`,
      F.pad.l + F.iw - 4, F.pad.t + F.ih - 8);
  }

  // ---- two paths ----
  function startEnd(ctx, F, t0, t1) {           // dashed marks at the start and end heights
    Plot.hline(ctx, F, XA, 'start', C.potline, [2, 4]);
    Plot.hline(ctx, F, XB, 'end', C.potline, [2, 4]);
  }

  function drawPBalls() {
    const s = SYS.two, { ctx, w, h } = prep($('cvPBalls'));
    const F = frameOf(w, h, [0, 2], [0, s.yTop], PAD), tau = s.tau(), R = 15, cols = PCOL();
    axes(ctx, F, '', 'height', 2, 4, false);
    startEnd(ctx, F);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 5);
    const withClock = SLIDES[slide].panels.includes('pclock');
    for (let k = 0; k < 2; k++) {
      const e = s.at(k, tau), cx = F.X(k + 0.5), cy = F.Y(e.x) - R;
      ball(ctx, cx, cy, R, cols[k]);
      if (withClock) {                          // the clock hand on the ball itself
        ctx.strokeStyle = C.card; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 0.85 * R * Math.cos(e.ph), cy - 0.85 * R * Math.sin(e.ph)); ctx.stroke();
      }
      ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(PLABEL[k], cx, F.Y(0) + 20);
    }
  }

  function drawPHeight() {
    const s = SYS.two, { ctx, w, h } = prep($('cvPHeight'));
    const F = frameOf(w, h, [0, TT], [0, s.yTop], PAD), tau = s.tau(), cols = PCOL();
    axes(ctx, F, 'time', 'height', 5, 4);
    startEnd(ctx, F);
    for (let k = 0; k < 2; k++) {
      const n = 300, ts = [], xs = [];
      for (let i = 0; i <= n; i++) { const u = TT * i / n; ts.push(u); xs.push(s.at(k, u).x); }
      ctx.save(); ctx.globalAlpha = 0.3; curve(ctx, F, ts, xs, cols[k], 2); ctx.restore();   // the whole path, faint
      const m = Math.round(n * tau / TT);
      curve(ctx, F, ts.slice(0, m + 1), xs.slice(0, m + 1), cols[k], 3);                     // travelled so far
      const e = s.at(k, tau);
      ctx.fillStyle = cols[k]; ctx.strokeStyle = C.card; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(F.X(tau), F.Y(e.x), 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    for (const [t, x] of [[0, XA], [TT, XB]]) {       // the fixed start and end points
      ctx.fillStyle = C.card; ctx.strokeStyle = C.fg; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(F.X(t), F.Y(x), 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
  }

  function drawPClock() {
    const s = SYS.two, { ctx, w, h } = prep($('cvPClock')), tau = s.tau(), cols = PCOL();
    const cx = w / 2, cy = h / 2, Rad = Math.min(w, h) * 0.38;
    ctx.save();
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, Rad, 0, 2 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - Rad, cy); ctx.lineTo(cx + Rad, cy); ctx.moveTo(cx, cy - Rad); ctx.lineTo(cx, cy + Rad); ctx.stroke();
    for (let k = 0; k < 2; k++) {
      const a = s.at(k, tau).ph, x = cx + Rad * Math.cos(a), y = cy - Rad * Math.sin(a);
      ctx.strokeStyle = cols[k]; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = cols[k]; ctx.beginPath(); ctx.arc(x, y, 6, 0, 2 * Math.PI); ctx.fill();
    }
    const d = Math.atan2(Math.sin(s.at(1, tau).ph - s.at(0, tau).ph), Math.cos(s.at(1, tau).ph - s.at(0, tau).ph));
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    PLABEL.forEach((l, k) => { ctx.fillStyle = cols[k]; ctx.fillText('● ' + l, 10, 10 + 18 * k); });
    ctx.fillStyle = C.muted;
    ctx.fillText(`time ${tau.toFixed(2)} of ${TT}`, 10, 50);
    ctx.fillText(`angle between the hands: ${Math.round(Math.abs(d) * 180 / Math.PI)}°`, 10, 68);
    ctx.restore();
  }

  // The end height on slide 15: it starts at XB, then sweeps slowly up and down the graph.
  // Dragging on the graph picks a height; the sweep carries on from there a few seconds later.
  const SWEEP = 0.6, WAIT = 2.5;               // height units per second; pause in seconds
  function endHeight() {
    const s = SYS.two, lo = 0.3, hi = s.ftop - 0.3;
    if (local.b === undefined) Object.assign(local, { b: XB, dir: 1, wait: WAIT, lastT: slideT });
    let dt = slideT - local.lastT; local.lastT = slideT;
    if (local.drag) return local.b;
    if (local.wait > 0) { local.wait -= dt; if (local.wait >= 0) return local.b; dt = -local.wait; local.wait = 0; }
    local.b += local.dir * SWEEP * dt;
    for (let k = 0; k < 20 && (local.b > hi || local.b < lo); k++) {
      if (local.b > hi) { local.b = 2 * hi - local.b; local.dir = -1; }
      if (local.b < lo) { local.b = 2 * lo - local.b; local.dir = 1; }
    }
    return local.b;
  }
  const angleOf = (D, Bt) => Math.atan2(Math.sin(Bt.ph - D.ph), Math.cos(Bt.ph - D.ph));
  // two arrows head to tail (the first pointing right), plus the total; P maps arrow units to px
  function arrowPair(ctx, P, D, Bt, lw, head, sep = 0) {   // sep: drop the second arrow by sep px
    const rel = angleOf(D, Bt), cols = PCOL();
    const d = [D.amp, 0], sum = [D.amp + Bt.amp * Math.cos(rel), Bt.amp * Math.sin(rel)];
    const arrow = (p, q, col, w) => {
      const [x0, y0] = P(p), [x1, y1] = P(q), ang = Math.atan2(y1 - y0, x1 - x0);
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      if (Math.hypot(x1 - x0, y1 - y0) < head) return;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - head * Math.cos(ang - 0.4), y1 - head * Math.sin(ang - 0.4));
      ctx.lineTo(x1 - head * Math.cos(ang + 0.4), y1 - head * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
    };
    const P0 = P;
    arrow([0, 0], d, cols[0], lw);
    P = q => { const [x, y] = P0(q); return [x, y + sep]; };
    arrow(d, sum, cols[1], lw);
    P = P0; if (!sep) arrow([0, 0], sum, C.fg, lw * 0.6);
    return { rel, sum };
  }

  function drawArrows() {
    const s = SYS.two, { ctx, w, h } = prep($('cvArrows')), cols = PCOL(), b = endHeight();
    const [D, Bt] = s.termsAt(b);
    // a fixed scale, so the arrows visibly grow and shrink as the end height moves
    const R = s.ampMax, cx = w / 2 - 0.22 * Math.min(w, h), cy = h / 2 + 6, sc = Math.min(w, h) / (2.3 * R);
    const P = ([x, y]) => [cx + x * sc, cy - y * sc];
    ctx.save();
    ctx.strokeStyle = C.grid; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.5;   // every sum the bounce arrow could make
    const [ex, ey] = P([D.amp, 0]); ctx.beginPath(); ctx.arc(ex, ey, Bt.amp * sc, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([]);
    const { rel, sum } = arrowPair(ctx, P, D, Bt, 4, 12);
    const deg = Math.round(Math.abs(rel) * 180 / Math.PI), K = sum[0] ** 2 + sum[1] ** 2;
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = cols[0]; ctx.fillText('● straight there', 10, 10);
    ctx.fillStyle = cols[1]; ctx.fillText('● via the floor', 10, 28);
    ctx.fillStyle = C.fg; ctx.fillText('→ total', 10, 46);
    ctx.textAlign = 'right'; ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(`end height ${b.toFixed(2)}`, w - 10, 10);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(deg < 50 ? 'nearly lined up: they add' : deg > 130 ? 'nearly opposite: they cancel' : 'in between', w - 10, 30);
    ctx.textAlign = 'left'; ctx.fillStyle = C.muted;
    ctx.fillText(`angle between them ${deg}°, chance ∝ total² = ${K.toFixed(3)}`, 10, h - 24);
    ctx.restore();
  }

  // chance of arriving at each end height, with height up the side like the density slides
  function drawFringe() {
    const s = SYS.two, cv = $('cvFringe'), { ctx, w, h } = prep(cv), cols = PCOL(), b = endHeight();
    let kmax = 0;
    for (let i = 0; i < s.fx.length; i++) kmax = Math.max(kmax, s.fK[i]);
    const F = frameOf(w, h, [0, kmax * 1.1], [0, s.ftop], PAD);
    if (!local.drag) local.F = F;              // the frame a drag maps through
    axes(ctx, F, 'chance (|K|²)', 'end height', 5, 4);
    curve(ctx, F, s.fD, s.fx, cols[0], 1.6, [6, 4]);
    curve(ctx, F, s.fB, s.fx, cols[1], 1.6, [6, 4]);
    curve(ctx, F, s.fK, s.fx, C.pi, 2.6);
    ctx.save();
    const patch = (lab, x, y, align, col, font) => {   // text on a patch of background, so it reads over curves
      ctx.font = font || '12px system-ui, sans-serif'; ctx.textAlign = align; ctx.textBaseline = 'alphabetic';
      const tw = ctx.measureText(lab).width, x0 = align === 'right' ? x - tw : x;
      ctx.fillStyle = C.card; ctx.globalAlpha = 0.9; ctx.fillRect(x0 - 4, y - 12, tw + 8, 16); ctx.globalAlpha = 1;
      ctx.fillStyle = col; ctx.fillText(lab, x, y);
    };
    // the height slide 13 asked about
    Plot.hline(ctx, F, XB, '', C.muted, [2, 4]);
    patch('height 3: the question we asked', F.pad.l + 6, F.Y(XB) + 14, 'left', C.muted);
    // a bright band and a dark band, each with its own two arrows
    const glyph = (i, side, lab) => {
      const [D, Bt] = s.termsAt(s.fx[i]), r = 44 / s.ampMax, dip = side > 0;
      const px = F.X(s.fK[i]), py = F.Y(s.fx[i]), gw = dip ? D.amp * r : (D.amp + Bt.amp) * r;
      const gx = F.X(0.47 * kmax) - gw / 2;           // in the open middle of the band, clear of the tips
      ctx.strokeStyle = C.muted; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);   // a leader to the point it explains
      ctx.beginPath(); ctx.moveTo(dip ? gx - 8 : gx + gw + 8, py); ctx.lineTo(px, py); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = C.card; ctx.globalAlpha = 0.9; ctx.fillRect(gx - 6, py - 11, gw + 12, 24); ctx.globalAlpha = 1;
      // the second arrow is drawn just below the first, so both show even when they overlap
      arrowPair(ctx, ([x, y]) => [gx + x * r, py - 3 - y * r], D, Bt, 2.6, 9, 6);
      ctx.fillStyle = C.fg; ctx.beginPath(); ctx.arc(px, py, 3.5, 0, 2 * Math.PI); ctx.fill();
      if (dip) patch(lab, gx + gw + 14, py + 5, 'left', C.fg);
      else patch(lab, gx - 12, py + 5, 'right', C.fg);
    };
    glyph(s.iPeak, -1, 'arrows line up: bright');
    glyph(s.iDip, 1, 'arrows opposite: dark');
    // the moving end height, with the chance there
    const [D, Bt] = s.termsAt(b), K = (D.re + Bt.re) ** 2 + (D.im + Bt.im) ** 2;
    Plot.hline(ctx, F, b, '', C.fg, [5, 3]);
    ctx.fillStyle = C.pi; ctx.strokeStyle = C.card; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(F.X(K), F.Y(b), 7, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    patch(`end height ${b.toFixed(2)}${local.drag ? '' : '  (drag to move)'}`, F.pad.l + F.iw - 4, F.Y(b) - 6, 'right', C.fg, '600 12px system-ui, sans-serif');
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('solid: both paths   dashed: one path alone', F.pad.l + F.iw - 4, F.pad.t + F.ih - 8);
    ctx.restore();
  }
  // drag on the chance graph to pick the end height (capture phase, so it is not a zoom drag)
  function fringeDrag() {
    const cv = $('cvFringe');
    const heightAt = e => { const F = local.F; return F.yr[0] + (F.pad.t + F.ih - e.offsetY) / F.ih * (F.yr[1] - F.yr[0]); };
    const inside = e => { const F = local.F; return F && e.offsetX >= F.pad.l && e.offsetX <= F.pad.l + F.iw && e.offsetY >= F.pad.t && e.offsetY <= F.pad.t + F.ih; };
    const set = e => { local.b = Math.min(SYS.two.ftop - 0.3, Math.max(0.3, heightAt(e))); };
    cv.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !inside(e)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      local.drag = true; set(e);
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* fine without */ }
    }, true);
    cv.addEventListener('pointermove', e => {
      if (!local.drag) { cv.style.cursor = inside(e) ? 'ns-resize' : ''; return; }
      e.stopImmediatePropagation(); set(e);
    }, true);
    const end = e => { if (!local.drag) return; e.stopImmediatePropagation(); local.drag = false; local.wait = 4; };
    cv.addEventListener('pointerup', end, true);
    cv.addEventListener('pointercancel', end, true);
  }

  // ---- the path integral ----
  let slideT = 0, local = {};                  // time since this slide opened, and per-slide state
  const AMP = () => SLIDES[slide].panels.includes('chain')
    ? 0.05 + 1.45 * Math.min(1, (slideT % 13) / 10)          // the wiggles grow for 10 s, hold, and start again
    : 0.6;

  function drawPBallsAll() {
    const s = SYS.sum, { ctx, w, h } = prep($('cvPBallsAll'));
    s.build(AMP());
    const F = frameOf(w, h, [0, 2], [0, s.yTop], PAD), tau = s.tau(), cols = PCOL();
    const j = Math.min(s.NS - 1, Math.floor(tau / TT * s.NS)), u = tau / TT * s.NS - j;
    axes(ctx, F, '', 'height', 2, 4, false);
    startEnd(ctx, F);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 5);
    ctx.save(); Plot.clip(ctx, F);
    s.base.forEach((b, i) => {
      if (b.classical) return;
      const x = Math.abs(s.ys[i][j] * (1 - u) + s.ys[i][j + 1] * u);
      ctx.fillStyle = cols[b.fam]; ctx.globalAlpha = 0.55;
      ctx.beginPath(); ctx.arc(F.X(b.fam + s.lane[i]), F.Y(x) - 3, 3, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.globalAlpha = 1;
    s.base.forEach((b, i) => {
      if (!b.classical) return;
      const x = Math.abs(s.ys[i][j] * (1 - u) + s.ys[i][j + 1] * u);
      ball(ctx, F.X(b.fam + 0.5), F.Y(x) - 11, 11, cols[b.fam]);
    });
    ctx.restore();
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
    PLABEL.forEach((l, k) => ctx.fillText(l + ' + wiggles', F.X(k + 0.5), F.Y(0) + 20));
  }

  function drawAllPaths() {
    const s = SYS.sum, { ctx, w, h } = prep($('cvAllPaths'));
    s.build(AMP());
    const F = frameOf(w, h, [0, TT], [0, s.yTop], PAD), cols = PCOL();
    const ts = Array.from({ length: s.NS + 1 }, (_, j) => j * TT / s.NS);
    axes(ctx, F, 'time', 'height', 5, 4);
    ctx.save(); ctx.globalAlpha = 0.22;
    s.base.forEach((b, i) => { if (!b.classical) curve(ctx, F, ts, Array.from(s.ys[i], Math.abs), cols[b.fam], 1); });
    ctx.restore();
    s.base.forEach((b, i) => { if (b.classical) curve(ctx, F, ts, Array.from(s.ys[i], Math.abs), cols[b.fam], 3.2); });
    for (const [t, x] of [[0, XA], [TT, XB]]) {
      ctx.fillStyle = C.card; ctx.strokeStyle = C.fg; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(F.X(t), F.Y(x), 6, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
    if (SLIDES[slide].panels.includes('chain')) {
      ctx.fillStyle = C.fg; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(`wiggle size ${s.amp.toFixed(2)}`, F.pad.l + 8, F.pad.t + 16);
    }
  }

  function drawChain() {
    const s = SYS.sum, { ctx, w, h } = prep($('cvChain'));
    s.build(AMP());
    const cols = PCOL(), pts = [[0, 0]];
    let zr = 0, zi = 0;
    for (const p of s.phi) { zr += Math.cos(p) / s.M; zi += Math.sin(p) / s.M; pts.push([zr, zi]); }
    // a steady frame: it only grows while the slide is open, and keeps equal scales
    const bb = local.bb = local.bb || [0, 0, 0, 0];
    for (const [a, b] of pts) { bb[0] = Math.min(bb[0], a); bb[1] = Math.max(bb[1], a); bb[2] = Math.min(bb[2], b); bb[3] = Math.max(bb[3], b); }
    const iw = w - 40, ih = h - 90, sc = 0.95 * Math.min(iw / Math.max(bb[1] - bb[0], 1e-3), ih / Math.max(bb[3] - bb[2], 1e-3));
    const cx = w / 2 - sc * (bb[0] + bb[1]) / 2, cy = 72 + ih / 2 + sc * (bb[2] + bb[3]) / 2;   // below the key
    const P = ([a, b]) => [cx + a * sc, cy - b * sc];
    ctx.save(); ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < s.M; i++) {
      const [x0, y0] = P(pts[i]), [x1, y1] = P(pts[i + 1]);
      ctx.strokeStyle = cols[s.base[i].fam];
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    // the total
    const [x0, y0] = P([0, 0]), [x1, y1] = P([zr, zi]), ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.strokeStyle = C.fg; ctx.fillStyle = C.fg; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 12 * Math.cos(ang - 0.4), y1 - 12 * Math.sin(ang - 0.4));
    ctx.lineTo(x1 - 12 * Math.cos(ang + 0.4), y1 - 12 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill();
    // once the chain has curled up small, a magnified copy in the corner
    let cb = [0, 0, 0, 0];
    for (const [a, b] of pts) { cb[0] = Math.min(cb[0], a); cb[1] = Math.max(cb[1], a); cb[2] = Math.min(cb[2], b); cb[3] = Math.max(cb[3], b); }
    const ext = Math.max(cb[1] - cb[0], cb[3] - cb[2]), full = Math.max(bb[1] - bb[0], bb[3] - bb[2]);
    if (ext < 0.3 * full) {
      const box = Math.min(200, 0.4 * Math.min(w, h)), bx = w - box - 12, by = h - box - 12, s2 = 0.85 * box / Math.max(ext, 1e-4);
      const Q = ([a, b]) => [bx + box / 2 + (a - (cb[0] + cb[1]) / 2) * s2, by + box / 2 - (b - (cb[2] + cb[3]) / 2) * s2];
      ctx.fillStyle = C.card; ctx.strokeStyle = C.border; ctx.lineWidth = 1;
      ctx.fillRect(bx, by, box, box); ctx.strokeRect(bx, by, box, box);
      ctx.lineWidth = 1.5;
      for (let i = 0; i < s.M; i++) {
        const [p0, q0] = Q(pts[i]), [p1, q1] = Q(pts[i + 1]);
        ctx.strokeStyle = cols[s.base[i].fam]; ctx.beginPath(); ctx.moveTo(p0, q0); ctx.lineTo(p1, q1); ctx.stroke();
      }
      const [o0, o1] = Q([0, 0]), [e0, e1] = Q([zr, zi]);
      ctx.strokeStyle = C.fg; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(o0, o1); ctx.lineTo(e0, e1); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(`magnified ×${(s2 / sc).toFixed(0)}`, bx + 6, by + 5);
    }
    ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = cols[0]; ctx.fillText('● wiggles on the straight path', 10, 6);
    ctx.fillStyle = cols[1]; ctx.fillText('● wiggles on the bounce path', 10, 24);
    ctx.fillStyle = C.fg; ctx.fillText(`→ total (length ${Math.hypot(zr, zi).toFixed(2)})`, 10, 42);
    ctx.restore();
  }

  function cloudAt(t) { return SYS.many.orbits.map(o => B.exactAt(o, t)); }

  function drawPCloud() {
    const s = SYS.pi, m = SYS.many, { ctx, w, h } = prep($('cvPCloud'));
    const F = frameOf(w, h, [0, 1], [0, s.yTop], PAD);
    axes(ctx, F, '', 'height', 1, 4, false);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 5);
    ctx.save(); Plot.clip(ctx, F);
    cloudAt(s.sb.t).forEach((e, i) => {
      ctx.fillStyle = colourOf(m, i);
      ctx.beginPath(); ctx.arc(F.X(m.lane[i]), F.Y(e.x) - 2.5, 2.5, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.restore();
  }

  function drawPIDens() {
    const s = SYS.pi, { ctx, w, h } = prep($('cvPIDens')), NBq = 60, bw = s.yTop / NBq;
    const bars = new Float64Array(NBq);
    for (const e of cloudAt(s.sb.t)) { const j = Math.floor(e.x / bw); if (j >= 0 && j < NBq) bars[j] += 1 / (SYS.many.orbits.length * bw); }
    const rho = s.sb.density();
    let want = 0; for (const v of rho) want = Math.max(want, v); for (const v of bars) want = Math.max(want, v);
    local.rmax = Math.max(local.rmax || 0, 1.1 * want);
    const F = frameOf(w, h, [0, local.rmax], [0, s.yTop], PAD);
    axes(ctx, F, 'chance per unit height', 'height', 5, 4);
    ctx.save(); Plot.clip(ctx, F); ctx.fillStyle = C.ens; ctx.globalAlpha = 0.3;
    for (let j = 0; j < NBq; j++) Plot.rect(ctx, F, 0, bars[j], j * bw, (j + 1) * bw);
    ctx.restore();
    curve(ctx, F, rho, s.sb.x, C.pi, 2.4);
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('green: the balls   pink: the quantum wave |ψ|²', F.pad.l + F.iw - 4, F.pad.t + 14);
    ctx.fillText(`t = ${s.sb.t.toFixed(1)}`, F.pad.l + F.iw - 4, F.pad.t + 30);
  }

  function drawPISchr() {
    const s = SYS.pi, q = s.q, { ctx, w, h } = prep($('cvPISchr'));
    q.setTime(s.sb.t);
    const rq = Array.from(q.re, (r, i) => r * r + q.im[i] ** 2), rp = s.sb.density();
    let mx = 0, md = 0;
    for (let i = 0; i <= s.sb.N; i++) {
      const u = s.sb.x[i] / q.dx, k = Math.min(q.N - 1, Math.floor(u)), f = u - k, r = rq[k] * (1 - f) + rq[k + 1] * f;
      md = Math.max(md, Math.abs(rp[i] - r)); mx = Math.max(mx, r);
    }
    local.rmax = Math.max(local.rmax || 0, 1.1 * mx);
    const F = frameOf(w, h, [0, local.rmax], [0, s.yTop], PAD);
    axes(ctx, F, '|ψ|²', 'height', 4, 4);
    curve(ctx, F, rq, q.x, C.sch, 3);
    curve(ctx, F, rp, s.sb.x, C.pi, 2, [6, 5]);
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('blue: Schrödinger   pink dashed: adding paths', F.pad.l + F.iw - 4, F.pad.t + 14);
    ctx.fillText(`t = ${s.sb.t.toFixed(1)}   largest gap ${(100 * md / (mx || 1)).toFixed(2)} % of the peak`, F.pad.l + F.iw - 4, F.pad.t + 30);
  }

  function drawQWave() {
    const s = SYS.pi, q = s.q, { ctx, w, h } = prep($('cvQWave'));
    q.setTime(s.sb.t);
    const F = frameOf(w, h, [-1, 1], [0, s.yTop], PAD);
    axes(ctx, F, '', 'height', 1, 4, false);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 5);
    let mx = 1e-12; const r = Array.from(q.re, (v, i) => v * v + q.im[i] ** 2);
    for (const v of r) mx = Math.max(mx, v);
    const pts = [];
    for (let i = 0; i <= q.N && q.x[i] <= s.yTop; i++) pts.push([0.9 * r[i] / mx, q.x[i]]);
    ctx.save(); Plot.clip(ctx, F);
    ctx.fillStyle = C.sch; ctx.globalAlpha = 0.55; ctx.beginPath();
    pts.forEach(([a, x], i) => { i ? ctx.lineTo(F.X(a), F.Y(x)) : ctx.moveTo(F.X(a), F.Y(x)); });
    for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(F.X(-pts[i][0]), F.Y(pts[i][1]));
    ctx.closePath(); ctx.fill(); ctx.restore();
  }

  function drawLevels() {
    const s = SYS.sch, q = s.q, { ctx, w, h } = prep($('cvLevels')), K = 6, ell = q.ell;
    const H = k => q.E[k] / G;                 // height a ball with this energy reaches (m = 1)
    const top = 1.15 * (H(K - 1) + 2 * ell);
    const F = frameOf(w, h, [0, K], [0, top], PAD);
    axes(ctx, F, '', 'height', K, 4, false);
    ctx.fillStyle = C.floor; ctx.fillRect(F.pad.l, F.Y(0), F.iw, 5);
    for (let k = 0; k < K; k++) {
      const f = q.phi[k], cx = k + 0.5;
      let mx = 1e-12; for (let i = 0; i <= q.N && q.x[i] <= top; i++) mx = Math.max(mx, Math.abs(f[i]));
      // the height this level's energy reaches
      const [a0, y0] = F.P(k + 0.08, H(k)), [a1] = F.P(k + 0.92, H(k));
      ctx.save(); ctx.strokeStyle = C.potline; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(a0, y0); ctx.lineTo(a1, y0); ctx.stroke(); ctx.restore();
      const xs = [], ys = [];
      for (let i = 0; i <= q.N && q.x[i] <= top; i++) { xs.push(cx + 0.4 * f[i] / mx); ys.push(q.x[i]); }
      curve(ctx, F, [cx, cx], [0, top], C.grid, 1);
      curve(ctx, F, xs, ys, C.sch, 2.2);
      ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(`level ${k + 1}`, F.X(cx), F.Y(0) + 20);
    }
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('Real neutrons bouncing on a mirror show these levels, at heights of tens of micrometres.', F.pad.l + F.iw - 4, F.pad.t + 12);
  }

  // level n for slide 21: steps from 1 to 30, one every 0.7 s, then holds
  const levelNow = () => Math.min(30, 1 + Math.floor(slideT / 0.7)) - 1;

  function drawLevelN() {
    const s = SYS.sch, q = s.q, n = levelNow(), { ctx, w, h } = prep($('cvLevelN'));
    const H = q.E[n] / G, top = 1.2 * H + 3 * q.ell, f = q.phi[n];
    let mx = 1e-12; for (let i = 0; i <= q.N && q.x[i] <= top; i++) mx = Math.max(mx, Math.abs(f[i]));
    const F = frameOf(w, h, [-1.1, 1.1], [0, top], PAD);
    axes(ctx, F, 'ψ', 'height', 2, 4);
    Plot.hline(ctx, F, H, `level ${n + 1}`, C.potline, [4, 4]);
    const xs = [], ys = [];
    for (let i = 0; i <= q.N && q.x[i] <= top; i++) { xs.push(f[i] / mx); ys.push(q.x[i]); }
    curve(ctx, F, xs, ys, C.sch, 1.8);
  }

  function drawLevelNSq() {
    const s = SYS.sch, q = s.q, n = levelNow(), { ctx, w, h } = prep($('cvLevelNSq'));
    const H = q.E[n] / G, top = 1.2 * H + 3 * q.ell, f = q.phi[n];
    const xs = [], rs = [];
    let mx = 1e-12;
    for (let i = 0; i <= q.N && q.x[i] <= top; i++) { xs.push(q.x[i]); rs.push(f[i] * f[i]); mx = Math.max(mx, f[i] * f[i]); }
    const F = frameOf(w, h, [0, 1.1 * mx], [0, top], PAD);
    axes(ctx, F, 'chance per unit height', 'height', 4, 4);
    ctx.save(); Plot.clip(ctx, F); ctx.fillStyle = C.sch; ctx.globalAlpha = 0.18;
    Plot.poly(ctx, F, [[0, 0], ...xs.map((x, i) => [rs[i], x]), [0, xs[xs.length - 1]]]);
    ctx.restore();
    curve(ctx, F, rs, xs, C.sch, 1.8);
    const cx = [], cr = [];
    for (let i = 0; i < 400; i++) { const x = H * (1 - Math.pow(1 - i / 400, 2)); cx.push(x); cr.push(B.classicalDensity(x, H)); }
    curve(ctx, F, cr, cx, C.fg, 2, [6, 4]);
    ctx.fillStyle = C.fg; ctx.font = '16px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(`level ${n + 1}`, F.pad.l + F.iw - 6, F.pad.t + 20);
  }

  function drawWeights() {
    const s = SYS.sch, q = s.q, { ctx, w, h } = prep($('cvWeights'));
    const F = frameOf(w, h, [0, 1.1 * s.wmax], [0, s.yTop], PAD);
    axes(ctx, F, 'share of the packet', 'height its energy reaches', 3, 4);
    ctx.save(); Plot.clip(ctx, F); ctx.strokeStyle = C.sch; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let n = 0; n < q.M; n++) {
      if (q.w[n] < 1e-4 * s.wmax) continue;
      const y = F.Y(q.E[n] / G);
      ctx.beginPath(); ctx.moveTo(F.X(0), y); ctx.lineTo(F.X(q.w[n]), y); ctx.stroke();
    }
    ctx.restore();
    Plot.hline(ctx, F, q.Emean / G, 'average energy', C.fg, [4, 4]);
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    const ws = Array.from(q.w).sort((a, b) => b - a), tot = ws.reduce((a, b) => a + b, 0);
    let acc = 0, k95 = 0; for (const v of ws) { acc += v; k95++; if (acc >= 0.95 * tot) break; }
    ctx.fillText(`${k95} levels hold 95 % of the packet`, F.pad.l + F.iw - 4, F.pad.t + F.ih - 8);
  }

  function drawLClocks() {
    const s = SYS.sch, q = s.q, { ctx, w, h } = prep($('cvLClocks')), fan = SLIDES[slide].panels.includes('longrun');
    const t = fan ? s.t % SYS.pi.longRun().t1 : s.t, L = s.levels, n = L.length;
    const cols = Math.min(n, Math.max(4, Math.floor(w / 80))), rows = Math.ceil(n / cols);
    const cw = w / cols, ch = Math.min((h - 30) / rows, cw + 16), R = Math.min(cw, ch - 18) * 0.38;
    const wmax = Math.max(...L.map(k => q.w[k]));
    const hand = (cx, cy, a, len, col, lw) => {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + len * Math.cos(a), cy - len * Math.sin(a)); ctx.stroke();
    };
    ctx.save(); ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    L.forEach((k, j) => {
      const cx = cw * (j % cols + 0.5), cy = 24 + ch * Math.floor(j / cols) + R + 4, len = R * Math.sqrt(q.w[k] / wmax);
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
      if (fan) { ctx.globalAlpha = 0.3; hand(cx, cy, s.fanPhase(k, 0), len, C.muted, 1.6); ctx.globalAlpha = 1; }
      hand(cx, cy, fan ? s.fanPhase(k, t) : s.meanPhase(k, t), len, C.sch, 2.4);
      ctx.fillStyle = C.muted; ctx.fillText(`level ${k + 1}`, cx, cy + R + 3);
    });
    ctx.textAlign = 'left'; ctx.fillStyle = C.fg; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`t = ${t.toFixed(fan ? 0 : 1)}` + (fan ? `   (T_rev = ${q.Trev.toFixed(0)})` : ''), 6, 4);
    ctx.restore();
  }

  function drawLongRun() {
    const s = SYS.pi, { ctx, w, h } = prep($('cvLongRun')), lr = s.longRun();
    const F = frameOf(w, h, [0, lr.t1], [0, 10], PAD);
    axes(ctx, F, 'time', 'average height', 6, 5);
    for (const [tt, lab] of [[s.q.Trev / 2, 'T_rev/2'], [s.q.Trev, 'T_rev']]) {
      ctx.save(); ctx.strokeStyle = C.muted; ctx.setLineDash([2, 4]);
      ctx.beginPath(); ctx.moveTo(F.X(tt), F.pad.t); ctx.lineTo(F.X(tt), F.pad.t + F.ih); ctx.stroke();
      ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(lab, F.X(tt) + 4, F.pad.t + 12);
      ctx.restore();
    }
    // drawn up to the clock of the clock slide next to it, which runs round and round
    const tt = SYS.sch.t % lr.t1, n = Math.max(2, Math.round((lr.ts.length - 1) * tt / lr.t1) + 1);
    curve(ctx, F, lr.ts.slice(0, n), lr.xc.slice(0, n), C.ens, 1.8);
    curve(ctx, F, lr.ts.slice(0, n), lr.xq.slice(0, n), C.sch, 1.8);
    ctx.save(); ctx.strokeStyle = C.fg; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(F.X(tt), F.pad.t); ctx.lineTo(F.X(tt), F.pad.t + F.ih); ctx.stroke(); ctx.restore();
    ctx.fillStyle = C.muted; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('green: classical cloud   blue: quantum packet', F.pad.l + F.iw - 4, F.pad.t + F.ih - 8);
  }

  const DRAW = { ball: drawBall, height: drawHeight, phase: drawPhase, density: drawDensity,
    pballs: drawPBalls, pheight: drawPHeight, pclock: drawPClock, arrows: drawArrows, fringe: drawFringe,
    pballsall: drawPBallsAll, allpaths: drawAllPaths, chain: drawChain, pcloud: drawPCloud, pidens: drawPIDens,
    pischr: drawPISchr, longrun: drawLongRun, qwave: drawQWave, levels: drawLevels, leveln: drawLevelN,
    levelnsq: drawLevelNSq, weights: drawWeights, lclocks: drawLClocks };

  // ------------------------------------------------------------ navigation --
  function show(k) {
    const was = slide;
    slide = Math.max(0, Math.min(SLIDES.length - 1, k));
    const sl = SLIDES[slide], s = sysNow();
    if (SLIDES[was].sys !== sl.sys || !s.started) { s.t = 0; s.mean = []; s.started = true; if (s.reset) s.reset(); }
    if (slide !== was || !local.opened) { slideT = 0; local = { opened: true }; if (sl.restart) s.t = 0; }
    if (sl.panels.includes('density') && (slide !== was || !s.hist)) resetHist(s);
    $('slideTitle').textContent = sl.title;
    $('slideText').textContent = sl.text;
    $('slideNum').textContent = `${slide + 1} / ${SLIDES.length}`;
    const box = $('panels');
    box.dataset.count = sl.wide ? 'wide' : sl.panels.length;
    box.querySelectorAll('.deck-panel').forEach(p => {
      const i = sl.panels.indexOf(p.dataset.panel);
      p.hidden = i < 0; p.style.order = i;
      const name = s.names[p.dataset.panel];
      if (name) p.querySelector('.deck-panel-title').textContent = name;
    });
    $('btnPrev').disabled = slide === 0;
    $('btnNext').disabled = slide === SLIDES.length - 1;
    $('dots').querySelectorAll('button').forEach((d, i) => d.setAttribute('aria-current', String(i === slide)));
    try { history.replaceState(null, '', '#' + (slide + 1)); } catch (e) { /* file:// may refuse: fine */ }
    render();
  }

  function render() { readColors(); for (const k of SLIDES[slide].panels) DRAW[k](); }

  function advance(dt) {
    const s = sysNow(), t0 = s.t;
    s.t += dt * (SLIDES[slide].speed || s.speed); slideT += dt;
    if (s.step) s.step();
    if (SLIDES[slide].panels.includes('density') && s.key !== 'many') sampleHeights(s, t0, s.t);
    if (s.key === 'many') {          // mean height of the cloud, kept as a history for the graph
      let m = 0;
      for (const o of s.orbits) m += B.exactAt(o, s.t).x;
      s.mean.push({ t: s.t, x: m / s.orbits.length });
      if (s.mean.length > 4000) s.mean.splice(0, s.mean.length - 4000);
    }
  }

  function loop(now) {
    if (last !== null) advance(Math.min(0.1, (now - last) / 1000));
    last = now;
    render();
    requestAnimationFrame(loop);
  }

  function init() {
    SLIDES.forEach((s, i) => {
      const d = document.createElement('button');
      d.type = 'button'; d.title = s.title; d.setAttribute('aria-label', `Slide ${i + 1}: ${s.title}`);
      d.addEventListener('click', () => show(i));
      $('dots').appendChild(d);
    });
    fringeDrag();
    $('btnPrev').addEventListener('click', () => show(slide - 1));
    $('btnNext').addEventListener('click', () => show(slide + 1));
    document.addEventListener('keydown', e => {
      const el = e.target;
      if (el && el.closest && el.closest('input, select, textarea')) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); show(slide + 1); }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); show(slide - 1); }
    });
    window.addEventListener('resize', render);
    const k = parseInt(location.hash.slice(1), 10);
    slide = Number.isFinite(k) ? Math.max(0, Math.min(SLIDES.length - 1, k - 1)) : 0;
    show(slide);
    requestAnimationFrame(loop);
  }

  // test hook: jump to a slide, run the clock without animation frames
  window.__deck = { show, get slide() { return slide; }, get count() { return SLIDES.length; },
    run(seconds, fps = 30) { for (let i = 0; i < seconds * fps; i++) advance(1 / fps); render(); }, get sys() { return sysNow(); } };

  init();
})();
