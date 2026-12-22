// Wide workbench: the board and its side panel fill the whole screen.
// On a phone it also asks to turn sideways, so the breadboard runs along the long edge.
import { el } from './site.js';
import { icon } from './icons.js';

const touch = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export function wideButton(host, refit) {
  const view = () => host.closest('[data-full]') || host.closest('.lab-view') || host.closest('.pane');
  const label = (on) => `${icon(on ? 'fullExit' : 'full')}<span>${on ? 'Exit' : touch() ? 'Landscape' : 'Full screen'}</span>`;
  const btn = el('button', { title: 'Fill the screen with the board (turns a phone sideways)', 'aria-pressed': 'false', class: 'tb-wide', html: label(false) });

  const apply = (on) => {
    const v = view();
    if (!v) return;
    v.classList.toggle('is-full', on);
    document.body.classList.toggle('has-full', on);
    // toasts live in <body>; in real full screen only the full-screen element is drawn
    const toasts = document.querySelector('.toast-host');
    if (toasts) (on ? v : document.body).append(toasts);
    btn.setAttribute('aria-pressed', String(on));
    btn.innerHTML = label(on);
    requestAnimationFrame(() => requestAnimationFrame(refit));
  };

  btn.addEventListener('click', async () => {
    const v = view();
    if (!v) return;
    const on = !v.classList.contains('is-full');
    apply(on);
    try {
      if (on) {
        if (v.requestFullscreen && !document.fullscreenElement) await v.requestFullscreen({ navigationUI: 'hide' });
        await screen.orientation?.lock?.('landscape');
      } else {
        screen.orientation?.unlock?.();
        if (document.fullscreenElement) await document.exitFullscreen();
      }
    } catch { /* iPhone and desktop browsers may refuse; the in-page layout still works */ }
  });

  // leaving full screen with Esc or the phone's back gesture also leaves the wide layout
  document.addEventListener('fullscreenchange', () => {
    const v = view();
    if (!document.fullscreenElement && v?.classList.contains('is-full')) apply(false);
  });
  addEventListener('orientationchange', () => { if (view()?.classList.contains('is-full')) setTimeout(refit, 250); });
  addEventListener('resize', () => { if (view()?.classList.contains('is-full')) requestAnimationFrame(refit); });
  return btn;
}
