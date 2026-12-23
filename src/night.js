// Red night mode, shared by both pages. The choice is kept in this browser, and each page's
// <head> switches it on before anything is drawn, so a page never opens with a bright flash.

const KEY = 'comet-tracker-night';
const root = document.documentElement;
const buttons = [...document.querySelectorAll('.night-btn')];
const stored = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return root.classList.contains('night'); } };

function show(on) {
  root.classList.toggle('night', on);
  for (const b of buttons) b.setAttribute('aria-pressed', String(on));
}
for (const b of buttons) {
  b.addEventListener('click', () => {
    const on = !root.classList.contains('night');
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* private browsing: this page only */ }
    show(on);
  });
}
// Changed on the other page: in another tab, or before coming here with the Back button.
window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) show(stored()); });
window.addEventListener('pageshow', (e) => { if (e.persisted) show(stored()); });
show(root.classList.contains('night'));
