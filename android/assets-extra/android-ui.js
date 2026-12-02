/* TMG Android — Mobile UI Controls (Rotate Screen Button) */
(function () {
  'use strict';

  function createRotateButton() {
    if (document.getElementById('tmg-rotate-btn')) return;

    const btn = document.createElement('button');
    btn.id = 'tmg-rotate-btn';
    btn.type = 'button';
    btn.title = 'Rotate Screen';
    btn.setAttribute('aria-label', 'Rotate Screen');
    btn.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M21 12a9 9 0 0 1-9 9c-2.5 0-4.8-1-6.4-2.6L3 16"/>'
      + '<path d="M3 21v-5h5"/>'
      + '<path d="M3 12a9 9 0 0 1 9-9c2.5 0 4.8 1 6.4 2.6L21 8"/>'
      + '<path d="M21 3v5h-5"/>'
      + '</svg>';

    btn.addEventListener('click', () => {
      if (window.AndroidHost && typeof window.AndroidHost.toggleOrientation === 'function') {
        window.AndroidHost.toggleOrientation();
      }
    });

    document.body.appendChild(btn);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', createRotateButton);
  } else {
    createRotateButton();
  }
})();
