'use strict';
/* theme.js: the Day/Night button. Loaded in <head>, so a saved choice applies before the
   page paints. With no saved choice the page follows the system setting. The choice is
   kept in localStorage; the page redraws its canvases through its own resize handler. */
(() => {
  const root = document.documentElement, KEY = 'theme';
  const sys = matchMedia('(prefers-color-scheme: dark)');
  try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') root.dataset.theme = t; } catch (e) { /* no storage: follow the system */ }
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : sys.matches;

  function label(btn) {
    const dark = isDark();
    btn.textContent = dark ? '\u2600 Day' : '\u263E Night';
    btn.title = dark ? 'Switch to the light color scheme' : 'Switch to the dark color scheme';
    btn.setAttribute('aria-pressed', String(dark));
  }
  function addButton() {
    const top = document.querySelector('header.top');
    if (!top || top.querySelector('.theme-btn')) return;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'theme-btn';
    label(btn);
    btn.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem(KEY, next); } catch (e) { /* not saved: fine */ }
      label(btn);
      window.dispatchEvent(new Event('resize'));          // every page redraws (and re-reads its colors) on resize
    });
    sys.addEventListener('change', () => label(btn));
    top.appendChild(btn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
  else addButton();
})();
