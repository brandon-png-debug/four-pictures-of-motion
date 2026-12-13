'use strict';
/* plot.js — canvas plotting helpers shared by every stage (global `Plot`) */
const Plot = (() => {
  // Colour tokens read from the --c-* CSS variables; refreshed by readColors().
  const C = {};
  const KEYS = ['fg', 'muted', 'grid', 'border', 'card', 'bg', 'exact', 'verlet', 'euler', 'floor', 'pot', 'potline', 'wave', 'sch', 'ens', 'pi'];
  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    for (const k of KEYS) C[k] = cs.getPropertyValue('--c-' + k).trim();
    const th = document.documentElement.dataset.theme;
    C.dark = th ? th === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  }

  // A canvas in a folded card has no size. Its draw code still runs (the page redraws
  // everything each frame), so it gets a throwaway off-screen canvas of a normal size.
  let scratch = null, pending = null;   // pending: the canvas whose frame comes next
  let curCard = null;                    // the card being drawn: its legend says which traces are off
  function prep(cv) {
    pending = null;
    curCard = cv.closest('.card');
    if (!cv.clientWidth || !cv.clientHeight) {
      scratch = scratch || document.createElement('canvas');
      scratch.width = 600; scratch.height = 300;
      return { ctx: scratch.getContext('2d'), w: 600, h: 300 };
    }
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    while (ctx._zclip > 0) { ctx.restore(); ctx._zclip--; }   // the zoom clip left open by axes()
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!cv._zoom) cv._zoom = autoZoom(cv);
    pending = cv;
    return { ctx, w, h };
  }

  // Plot frame. xr, yr are the data ranges. With pad.rot the axes are swapped on screen:
  // data x runs up the vertical axis and data y along the horizontal one. F.X / F.Y map
  // the horizontal / vertical screen axes (F.xr / F.yr are their ranges); F.P(x, y) maps a
  // data point to [px, py] in either orientation, and curve(), axes(), rect(), band() and
  // poly() go through it, so draw code written with them works both ways round.
  // A canvas's zoom (drag a box) applies to the first frame drawn after prep(), so every
  // plot zooms without its draw code knowing; F.dxr / F.dyr are then the zoomed data ranges.
  function frameOf(w, h, xr, yr, pad) {
    pad = Object.assign({ l: 48, r: 12, t: 10, b: 30 }, pad);
    const z = pending && pending._zoom; pending = null;
    const rot = !!pad.rot;
    let hr = rot ? yr : xr, vr = rot ? xr : yr;
    if (z && z.auto && z.box) { hr = z.box.xr || hr; vr = z.box.yr || vr; }
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const X = x => pad.l + (x - hr[0]) / (hr[1] - hr[0]) * iw;
    const Y = y => pad.t + ih - (y - vr[0]) / (vr[1] - vr[0]) * ih;
    const F = {
      X, Y, P: rot ? (x, y) => [X(y), Y(x)] : (x, y) => [X(x), Y(y)],
      pad, iw, ih, xr: hr, yr: vr, rot, dxr: rot ? vr : hr, dyr: rot ? hr : vr,
      zoomed: !!(z && z.box),
    };
    if (z) z.frame(F);
    return F;
  }

  // Filled rectangle between data x0..x1 and y0..y1 (either orientation).
  function rect(ctx, F, x0, x1, y0, y1) {
    if (isOff(ctx.fillStyle)) return;
    const [a, b] = F.P(x0, y0), [c, d] = F.P(x1, y1);
    ctx.fillRect(Math.min(a, c), Math.min(b, d), Math.abs(c - a) + 0.5, Math.abs(d - b) + 0.5);
  }
  // Shade the band a..b of data x (axis 'x') or data y (axis 'y') across the whole plot.
  function band(ctx, F, axis, a, b) {
    ctx.save(); clip(ctx, F);
    if (axis === 'x') rect(ctx, F, a, b, F.dyr[0], F.dyr[1]); else rect(ctx, F, F.dxr[0], F.dxr[1], a, b);
    ctx.restore();
  }
  // Closed polygon through data points [[x, y], …], filled with the current fillStyle.
  function poly(ctx, F, pts) {
    if (isOff(ctx.fillStyle)) return;
    ctx.save(); clip(ctx, F);
    ctx.beginPath();
    pts.forEach(([x, y], i) => { const [px, py] = F.P(x, y); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); });
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function ticks(a, b, n = 6) {
    const raw = (b - a) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    const st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, out = [];
    for (let v = Math.ceil(a / st) * st; v <= b + 1e-9 * st; v += st) out.push(+v.toFixed(10));
    return out;
  }

  function axes(ctx, F, xlabel, ylabel, nx = 8, ny = 5, showX = true) {
    if (F.rot) [xlabel, ylabel, nx, ny] = [ylabel, xlabel, ny, nx];   // labels follow their data
    ctx.save();
    ctx.font = '11px system-ui, sans-serif';
    ctx.strokeStyle = C.grid; ctx.fillStyle = C.muted; ctx.lineWidth = 1;
    const { pad, iw, ih } = F;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    if (showX) for (const t of ticks(F.xr[0], F.xr[1], nx)) {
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
    // Zoomed: everything drawn after the axes stays inside the plot. prep() lifts the clip.
    if (F.zoomed) { ctx.save(); clip(ctx, F); ctx._zclip = (ctx._zclip || 0) + 1; }
  }

  function clip(ctx, F) { ctx.beginPath(); ctx.rect(F.pad.l, F.pad.t, F.iw, F.ih); ctx.clip(); }

  function curve(ctx, F, xs, ys, color, lw = 2, dash = null) {
    if (isOff(color)) return;
    ctx.save();
    clip(ctx, F);
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i];
      if (!Number.isFinite(y) || !Number.isFinite(xs[i])) { pen = false; continue; }
      const [X, Y] = F.P(xs[i], y);
      if (pen) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); pen = true; }
    }
    ctx.stroke();
    ctx.restore();
  }

  // Horizontal reference line across the plot with a right-aligned label.
  function hline(ctx, F, y, label, color, dash = [5, 4]) {
    if (isOff(color)) return;
    ctx.save();
    ctx.setLineDash(dash); ctx.strokeStyle = color; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(F.pad.l, F.Y(y)); ctx.lineTo(F.pad.l + F.iw, F.Y(y)); ctx.stroke();
    if (label) {
      ctx.setLineDash([]); ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
      ctx.fillText(label, F.pad.l + F.iw - 4, F.Y(y) - 5);
    }
    ctx.restore();
  }

  // A shaded ball with a highlight, sitting with its bottom at (cx, yBottom).
  function ball(ctx, cx, cy, R, color) {
    const grad = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.35, R * 0.15, cx, cy, R);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.35, color); grad.addColorStop(1, color);
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.fill();
  }

  const fmt = (v, d = 3) => Number.isFinite(v) ? v.toFixed(d) : '—';

  // Slider ↔ state binding: <input type=range id="in-KEY" data-key="KEY"> with <output id="out-KEY">
  function setSlider(S, key, value) {
    const el = document.getElementById('in-' + key);
    if (value !== undefined) el.value = value;
    S[key] = parseFloat(el.value);
    const step = parseFloat(el.step) || 1, dec = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
    document.getElementById('out-' + key).textContent = S[key].toFixed(dec);
  }

  // Axis-range control for a density plot whose peak changes from frame to frame.
  // Markup: <select id="P-mode"> (hold | auto | fixed), <input type=range id="P-zoom">
  // (log₂ of the max relative to the first frame after reset), <output id="P-out">.
  //   hold  – the largest value seen since the last reset; never shrinks (default)
  //   auto  – rescale to every frame (the old behaviour)
  //   fixed – set by the slider; anything larger is clipped
  function axisControl(prefix, onChange) {
    const sel = document.getElementById(prefix + '-mode'), zoom = document.getElementById(prefix + '-zoom'),
      out = document.getElementById(prefix + '-out');
    const st = { peak: 0, ref: 0, last: 0 };
    const showZoom = () => { zoom.disabled = sel.value !== 'fixed'; };
    sel.addEventListener('change', () => {
      // switching to fixed freezes the axis where it is now
      if (sel.value === 'fixed' && st.ref > 0 && st.last > 0) zoom.value = Math.log2(st.last / st.ref);
      showZoom(); onChange();
    });
    zoom.addEventListener('input', onChange);
    showZoom();
    return {
      reset() { st.peak = 0; st.ref = 0; },
      max(current) {
        if (!(current > 0)) current = 1e-12;
        if (!st.ref) st.ref = current;
        st.peak = Math.max(st.peak, current);
        const m = sel.value === 'auto' ? current : sel.value === 'hold' ? st.peak : st.ref * 2 ** parseFloat(zoom.value);
        st.last = m;
        out.textContent = m.toPrecision(3);
        return m;
      },
    };
  }

  // Drag-to-zoom on a plot canvas. Drag a box to zoom into it (again to zoom further);
  // a thin drag (under 6 px across one way) zooms only the other axis. Double-click, or
  // the optional reset button, returns to the full view. In the draw code:
  //   const [xr, yr] = z.view(xr0, yr0); const F = frameOf(w, h, xr, yr, …); …draw…; z.finish(ctx, F);
  // The zoom box is in data units, so it holds still while the simulation runs.
  // Automatic zoom for every canvas without its own: a floating outline shows the drag,
  // a "Reset zoom" button appears in the card header while zoomed, and the page is asked
  // to redraw through a resize event (every page redraws on resize).
  function autoZoom(cv) {
    const redraw = () => window.dispatchEvent(new Event('resize'));
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'zoombtn'; btn.textContent = 'Reset zoom'; btn.hidden = true;
    const card = cv.closest('.card'), head = card && card.querySelector('.card-head');
    if (head) (head.querySelector('.axisctl') || head).appendChild(btn);
    const z = zoomCore(cv, redraw, btn, true);
    return z;
  }

  function zoomable(cv, onChange, resetId) {
    const z = zoomCore(cv, onChange, resetId ? document.getElementById(resetId) : null, false);
    cv._zoom = z;
    return z;
  }

  function zoomCore(cv, onChange, btn, auto) {
    let box = null, F = null, drag = null, outline = null;
    const MIN = 6;
    const toData = (px, py) => [
      F.xr[0] + (px - F.pad.l) / F.iw * (F.xr[1] - F.xr[0]),
      F.yr[0] + (F.pad.t + F.ih - py) / F.ih * (F.yr[1] - F.yr[0]),
    ];
    const cx = px => Math.min(F.pad.l + F.iw, Math.max(F.pad.l, px));
    const cy = py => Math.min(F.pad.t + F.ih, Math.max(F.pad.t, py));
    const showBtn = on => { if (!btn) return; if (auto) btn.hidden = !on; else btn.disabled = !on; };
    const reset = () => { box = null; drag = null; showBtn(false); onChange(); };
    // the dragged box, drawn as a page overlay so no plot has to draw it
    const drawOutline = () => {
      if (!auto) { onChange(); return; }
      if (!drag) { if (outline) outline.hidden = true; return; }
      if (!outline) { outline = document.createElement('div'); outline.className = 'zoombox'; document.body.appendChild(outline); }
      const r = cv.getBoundingClientRect();
      Object.assign(outline.style, {
        left: r.left + Math.min(drag.x0, drag.x1) + 'px', top: r.top + Math.min(drag.y0, drag.y1) + 'px',
        width: Math.abs(drag.x1 - drag.x0) + 'px', height: Math.abs(drag.y1 - drag.y0) + 'px',
      });
      outline.hidden = false;
    };
    if (!auto) { cv.style.cursor = 'crosshair'; cv.title = 'Drag a box to zoom in; double-click to zoom out'; }
    cv.addEventListener('pointerdown', e => {
      if (!F || e.button !== 0) return;
      const x = e.offsetX, y = e.offsetY;
      if (x < F.pad.l || x > F.pad.l + F.iw || y < F.pad.t || y > F.pad.t + F.ih) return;
      drag = { x0: x, y0: y, x1: x, y1: y };
      try { cv.setPointerCapture(e.pointerId); } catch (_) { /* keep the drag without capture */ }
    });
    cv.addEventListener('pointermove', e => {
      if (!drag) return;
      drag.x1 = cx(e.offsetX); drag.y1 = cy(e.offsetY);
      drawOutline();
    });
    cv.addEventListener('pointerup', () => {
      if (!drag) return;
      const d = drag; drag = null; drawOutline();
      const wide = Math.abs(d.x1 - d.x0) >= MIN, tall = Math.abs(d.y1 - d.y0) >= MIN;
      if (wide || tall) {
        const a = toData(Math.min(d.x0, d.x1), Math.max(d.y0, d.y1)), b = toData(Math.max(d.x0, d.x1), Math.min(d.y0, d.y1));
        box = {
          xr: wide ? [a[0], b[0]] : (box && box.xr) || null,
          yr: tall ? [a[1], b[1]] : (box && box.yr) || null,
        };
        showBtn(true);
      }
      onChange();
    });
    cv.addEventListener('pointercancel', () => { drag = null; drawOutline(); });
    cv.addEventListener('dblclick', reset);
    if (btn) { showBtn(false); btn.addEventListener('click', reset); }
    return {
      auto,
      reset,
      get box() { return box; },
      get F() { return F; },
      set(b) { box = b; showBtn(!!b); onChange(); },      // for tests: a box in screen-axis ranges
      // called by frameOf with every new frame of this canvas
      frame(f) {
        if (!F && auto) { cv.style.cursor = 'crosshair'; cv.title = 'Drag a box to zoom in; double-click to zoom out'; }
        if (auto) F = f;
      },
      zoomed: () => !!box,
      // xr, yr are data ranges; the box is in screen axes, which are swapped when rotated
      view(xr, yr) {
        if (!box) return [xr, yr];
        return F && F.rot ? [box.yr || xr, box.xr || yr] : [box.xr || xr, box.yr || yr];
      },
      finish(ctx, frame) {
        F = frame;
        if (!drag) return;
        ctx.save();
        ctx.fillStyle = C.grid; ctx.strokeStyle = C.fg; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
        const x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1);
        const w = Math.abs(drag.x1 - drag.x0), h = Math.abs(drag.y1 - drag.y0);
        ctx.fillRect(x, y, w, h); ctx.strokeRect(x + 0.5, y + 0.5, w, h);
        ctx.restore();
      },
    };
  }

  // Phase colour key as a wheel, in the same convention as every arrow and clock hand
  // in the app: phase 0 points right and phase increases anticlockwise. The ring uses
  // the same colours as the plots (hsl(phase·360/2π, 75 %, 52 %)). Optional markers
  // [{ ph, color }] draw a hand from the centre to the ring at each phase, so the wheel
  // also shows where each ball's phase is right now. WHEEL_W is the margin to reserve.
  const WHEEL_W = 92;
  function phaseWheel(ctx, cx, cy, R, markers = [], title = 'phase') {
    const r0 = 0.58 * R, N = 72;
    ctx.save();
    for (let k = 0; k < N; k++) {                       // ring, drawn as N wedges
      const a0 = k / N * 2 * Math.PI, a1 = (k + 1.05) / N * 2 * Math.PI;
      ctx.fillStyle = `hsl(${(k + 0.5) / N * 360}, 75%, 52%)`;
      ctx.beginPath();
      ctx.arc(cx, cy, R, -a0, -a1, true); ctx.arc(cx, cy, r0, -a1, -a0, false);
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = C.border; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 2 * Math.PI); ctx.stroke();
    // labels at the quarter turns
    ctx.fillStyle = C.muted; ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillText('0', cx + R + 4, cy);
    ctx.textAlign = 'right'; ctx.fillText('π', cx - R - 4, cy);
    ctx.textAlign = 'center';
    ctx.fillText('π/2', cx, cy - R - 8); ctx.fillText('3π/2', cx, cy + R + 9);
    ctx.fillText(title, cx, cy - R - 22);
    // direction of increasing phase: a small anticlockwise arrow inside the hole
    if (!markers.length) {
      ctx.strokeStyle = C.muted; ctx.fillStyle = C.muted; ctx.lineWidth = 1.3;
      const ra = 0.32 * R, a = -0.25 * Math.PI, b = -1.25 * Math.PI;
      ctx.beginPath(); ctx.arc(cx, cy, ra, a, b, true); ctx.stroke();
      const ex = cx + ra * Math.cos(b), ey = cy + ra * Math.sin(b);
      ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex + 4.5, ey + 1.5); ctx.lineTo(ex + 1, ey - 4); ctx.closePath(); ctx.fill();
    }
    // hands: where each marked phase is now
    for (const m of markers) {
      const x = cx + R * Math.cos(m.ph), y = cy - R * Math.sin(m.ph);
      ctx.strokeStyle = m.color || C.fg; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke();
      ctx.fillStyle = m.color || C.fg; ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 2 * Math.PI); ctx.fill();
      ctx.strokeStyle = C.card; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.restore();
  }
  // Draw the wheel in the right-hand margin of frame F (reserve pad.r = WHEEL_W).
  function wheelInMargin(ctx, F, markers, title) {
    const R = 28, cx = F.pad.l + F.iw + WHEEL_W / 2 + 2, cy = F.pad.t + R + 30;
    const open = ctx._zclip > 0;                      // the wheel lives in the margin: lift a zoom clip
    if (open) { ctx.restore(); ctx._zclip--; }
    phaseWheel(ctx, cx, cy, R, markers, title);
    if (open) { ctx.save(); clip(ctx, F); ctx._zclip++; }
  }

  // "Rotate axes" button in the head of the card holding canvas cv. Pass the frame
  // option { rot: r.on } to frameOf. A zoom (from zoomable) is reset on every turn,
  // because its box belongs to the old orientation.
  function rotateButton(cv, onChange, zoom) {
    const st = { on: false };
    const head = cv.closest('.card').querySelector('.card-head');
    const btn = document.createElement('button');
    btn.className = 'rotbtn'; btn.type = 'button';
    btn.textContent = '⤾ Rotate axes';
    btn.title = 'Swap the axes: height along the bottom or up the side';
    btn.setAttribute('aria-pressed', 'false');
    btn.addEventListener('click', () => {
      st.on = !st.on; btn.setAttribute('aria-pressed', String(st.on));
      const z = zoom || cv._zoom;
      if (z) z.reset();
      onChange();
    });
    (head.querySelector('.axisctl') || head).appendChild(btn);
    return st;
  }

  // Every graph below the top two (the .scene-grid) sits behind one button per page,
  // closed by default: it shows or hides all of those graphs together. Cards without a
  // canvas (tables, theory) stay where they are. Opening fires a resize so the page redraws.
  function collapsibles() {
    const content = document.querySelector('.content');
    if (!content) return;
    const blocks = [...content.children].filter(el => !el.classList.contains('scene-grid') &&
      [...el.querySelectorAll('canvas'), ...(el.matches('canvas') ? [el] : [])].length &&
      !el.closest('.scene-grid'));
    if (!blocks.length) return;
    const n = blocks.reduce((k, el) => k + (el.matches('.card') ? 1 : el.querySelectorAll(':scope > .card').length), 0);
    const bar = document.createElement('button');
    bar.type = 'button'; bar.className = 'morebtn'; bar.setAttribute('aria-expanded', 'false');
    const label = open => { bar.innerHTML = `<span class="chev"></span>${open ? 'Hide' : 'Show'} the other graphs <span class="count">(${n})</span>`; };
    const set = open => {
      blocks.forEach(el => { el.hidden = !open; });
      bar.setAttribute('aria-expanded', String(open)); label(open);
      if (open) window.dispatchEvent(new Event('resize'));
    };
    bar.addEventListener('click', () => set(bar.getAttribute('aria-expanded') !== 'true'));
    content.insertBefore(bar, blocks[0]);
    set(false);
  }
  // ---- turning traces on and off from the legend ----
  // Each legend entry with a line swatch is a switch. Its key is the swatch's colour token
  // (sw ens → C.ens; ref → fg, ref2 → muted), or data-trace="name" for traces the page
  // checks itself with Plot.off(name). Lines (curve) and fills (rect, poly) drawn in an
  // "off" colour are skipped for that card only. A legend marked data-static is just a key.
  const normCtx = document.createElement('canvas').getContext('2d'), normMemo = new Map();
  function norm(c) {
    if (!normMemo.has(c)) { normCtx.fillStyle = '#000'; normCtx.fillStyle = c; normMemo.set(c, normCtx.fillStyle); }
    return normMemo.get(c);
  }
  function isOff(color) {
    const off = curCard && curCard._off;
    if (!off || !off.size || typeof color !== 'string') return false;
    const n = norm(color);
    for (const k of off) if (C[k] && norm(C[k]) === n) return true;
    return false;
  }
  const off = key => !!(curCard && curCard._off && curCard._off.has(key));
  const TOKEN = { ref: 'fg', ref2: 'muted' };
  function legendToggles() {
    document.querySelectorAll('.card .legend:not([data-static])').forEach(lg => {
      const card = lg.closest('.card');
      lg.querySelectorAll(':scope > span').forEach(sp => {
        const sw = sp.querySelector('i.sw, i.sw2');
        if (!sw || sp.hasAttribute('data-notoggle') || sw.classList.contains('pot')) return;
        let key = sp.dataset.trace;
        if (!key) for (const c of sw.classList) if (c !== 'sw' && c !== 'dashed' && (TOKEN[c] || KEYS.includes(c))) { key = TOKEN[c] || c; break; }
        if (!key) return;
        sp.classList.add('tog'); sp.tabIndex = 0; sp.setAttribute('role', 'button');
        sp.setAttribute('aria-pressed', 'true'); sp.title = 'Click to hide or show this line';
        const flip = () => {
          card._off = card._off || new Set();
          const hide = !card._off.has(key);
          hide ? card._off.add(key) : card._off.delete(key);
          // every entry with this key in the card follows
          card.querySelectorAll('.legend span.tog').forEach(o => {
            if ((o._key) === key) { o.classList.toggle('off', hide); o.setAttribute('aria-pressed', String(!hide)); }
          });
          window.dispatchEvent(new Event('resize'));
        };
        sp._key = key;
        sp.addEventListener('click', flip);
        sp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
      });
    });
  }
  legendToggles();

  collapsibles();   // plot.js loads at the end of <body>, so the cards already exist

  // Cards that share one slot (<div class="swap"> holding cards marked data-swap="Label"):
  // each card head gets the same switch, only the chosen card shows, and the choice is
  // remembered for this page. The hidden card's canvas draws off-screen (see prep).
  function swapCards() {
    document.querySelectorAll('.swap').forEach((box, n) => {
      const cards = [...box.querySelectorAll(':scope > .card[data-swap]')];
      if (cards.length < 2) return;
      const key = 'swap:' + location.pathname.split('/').pop() + ':' + n;
      const show = label => {
        cards.forEach(c => { c.hidden = c.dataset.swap !== label; });
        box.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent === label)));
        try { localStorage.setItem(key, label); } catch (e) { /* storage blocked: fine */ }
        window.dispatchEvent(new Event('resize'));
      };
      cards.forEach(card => {
        const seg = document.createElement('div');
        seg.className = 'seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Show');
        for (const c of cards) {
          const b = document.createElement('button');
          b.type = 'button'; b.textContent = c.dataset.swap;
          b.addEventListener('click', () => show(c.dataset.swap));
          seg.appendChild(b);
        }
        const head = card.querySelector('.card-head');
        head.insertBefore(seg, head.querySelector('h2').nextSibling);
      });
      let saved = null;
      try { saved = localStorage.getItem(key); } catch (e) { /* ignore */ }
      const first = cards.find(c => !c.hidden) || cards[0];
      show(cards.some(c => c.dataset.swap === saved) ? saved : first.dataset.swap);
    });
  }
  swapCards();

  return { C, readColors, prep, frameOf, ticks, axes, clip, curve, hline, rect, band, poly, ball, fmt, setSlider, off,
    axisControl, zoomable, rotateButton, WHEEL_W, phaseWheel, wheelInMargin };
})();
