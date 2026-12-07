'use strict';
/* tex.js — typeset the theory equations with KaTeX.
   Every <p class="eq" data-tex="…"> holds its formula twice: as plain text (what the page shows
   by default) and as LaTeX in data-tex. KaTeX is loaded from a CDN; if it loads, the LaTeX
   replaces the plain text. Offline (or if the CDN is blocked) the plain text simply stays.
   An equation too wide for its column is broken into stacked lines at its top-level
   ", \quad" separators (and before "\Rightarrow"), then shrunk a little if still too wide. */
(() => {
  const els = [...document.querySelectorAll('.eq[data-tex]')];
  if (!els.length) return;
  const BASE = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/';

  // the same formula as stacked lines, or null if it has nowhere to break
  function stacked(tex) {
    if (/^\\begin\{/.test(tex)) return null;
    const parts = tex.split(/,\s*\\quad\s*|\s*\\quad\s*(?=\\text\{vs)|\s*\\;\\Rightarrow\\;\s*/);
    if (parts.length < 2) return null;
    // put back what each split removed: a comma, or a leading ⇒
    const seps = tex.match(/,\s*\\quad\s*|\s*\\quad\s*(?=\\text\{vs)|\s*\\;\\Rightarrow\\;\s*/g);
    const rows = [parts[0]];
    seps.forEach((s, i) => {
      if (s.includes('Rightarrow')) rows.push('\\Rightarrow\\; ' + parts[i + 1]);
      else { if (s.includes(',')) rows[rows.length - 1] += ','; rows.push(parts[i + 1]); }
    });
    return '\\begin{gathered}' + rows.join(' \\\\ ') + '\\end{gathered}';
  }
  const draw = (el, tex) => katex.render(tex, el.firstChild, { displayMode: true, throwOnError: true, strict: false });
  const tooWide = el => el.scrollWidth > el.clientWidth + 1;

  function fit(el) {
    const w = el.clientWidth;
    if (!w || w === el._fitW) return;              // hidden, or already fitted at this width
    el._fitW = w;
    draw(el, el.dataset.tex); el.firstChild.style.fontSize = '';
    if (!tooWide(el)) return;
    const alt = stacked(el.dataset.tex);
    if (alt) draw(el, alt);
    for (let s = 0.95; tooWide(el) && s >= 0.75; s -= 0.05) el.firstChild.style.fontSize = s + 'em';
  }

  function typeset() {
    for (const el of els) {
      try {
        const out = document.createElement('div');
        katex.render(el.dataset.tex, out, { displayMode: true, throwOnError: true, strict: false });
        el.title = el.textContent.replace(/\s+/g, ' ').trim();   // the plain-text version, on hover
        el.replaceChildren(out);
        el.classList.add('tex');
      } catch (e) { /* a formula KaTeX can't parse keeps its plain-text form */ }
    }
    const refit = () => { for (const el of els) if (el.classList.contains('tex')) fit(el); };
    refit();
    // KaTeX's fonts load only once something uses them, which changes every width: fit again then
    const again = () => { els.forEach(el => { el._fitW = 0; }); refit(); };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again);
    setTimeout(again, 800);
    let queued = false;
    window.addEventListener('resize', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; refit(); }); } });
    // Equations inside closed folds are fitted the first time they become visible. Only then:
    // re-fitting on every width change could loop, since stacking an equation can add or remove
    // the page scrollbar, which changes the width again. Real window resizes are handled above.
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(entries => {
        for (const e of entries) if (!e.target._fitW && e.target.clientWidth) { fit(e.target); ro.unobserve(e.target); }
      });
      els.forEach(el => { if (!el._fitW) ro.observe(el); });
    }
  }

  // the stylesheet and the script load in parallel; typeset once both are in
  const load = (tag, attrs) => new Promise((ok, fail) => {
    const n = Object.assign(document.createElement(tag), attrs, { onload: ok, onerror: fail });
    document.head.appendChild(n);
  });
  Promise.all([load('link', { rel: 'stylesheet', href: BASE + 'katex.min.css' }), load('script', { src: BASE + 'katex.min.js' })])
    .then(typeset, () => { /* offline: the plain-text formulas stay */ });
})();
