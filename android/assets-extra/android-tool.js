(function () {
  'use strict';

  const CHEVRON_SVG =
    '<svg class="tmg-sec-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>';

  function initCollapsibleSections() {
    const sections = document.querySelectorAll('section.panel-section');
    sections.forEach((sec) => {
      const title = sec.querySelector(':scope > .panel-title');
      if (!title || title.dataset.tmgCollapsible === '1') return;
      title.dataset.tmgCollapsible = '1';
      title.classList.add('tmg-collapsible-title');

      const iconWrap = document.createElement('span');
      iconWrap.className = 'tmg-sec-chevron-wrap';
      iconWrap.innerHTML = CHEVRON_SVG;
      title.appendChild(iconWrap);

      title.addEventListener('click', (e) => {
        e.preventDefault();
        sec.classList.toggle('tmg-sec-collapsed');
      });
    });
  }

  function initCollapsiblePixelSize() {
    const sizeLabel = document.getElementById('size-label');
    if (!sizeLabel || sizeLabel.dataset.tmgCollapsible === '1') return;
    const group = sizeLabel.closest('.rail-group') || sizeLabel.parentElement;
    if (!group) return;

    sizeLabel.dataset.tmgCollapsible = '1';
    sizeLabel.classList.add('tmg-size-toggle');
    group.classList.add('tmg-size-group');

    const iconWrap = document.createElement('span');
    iconWrap.className = 'tmg-sec-chevron-wrap';
    iconWrap.innerHTML = CHEVRON_SVG;
    sizeLabel.appendChild(iconWrap);

    sizeLabel.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      group.classList.toggle('tmg-size-collapsed');
    });
  }

  function initPanelHeightResize() {
    const panel = document.getElementById('panel');
    if (!panel || !panel.parentElement || document.getElementById('tmg-panel-resize')) return;

    const handle = document.createElement('div');
    handle.id = 'tmg-panel-resize';
    handle.className = 'tmg-tool-resize-handle';
    panel.parentElement.insertBefore(handle, panel);

    let dragging = false;
    let startY = 0;
    let startH = 0;

    handle.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      dragging = true;
      handle.classList.add('resizing');
      startY = e.touches[0].clientY;
      startH = panel.getBoundingClientRect().height;
      e.preventDefault();
    }, { passive: false });

    window.addEventListener('touchmove', (e) => {
      if (!dragging || e.touches.length !== 1) return;
      const dy = startY - e.touches[0].clientY;
      const maxH = Math.max(80, window.innerHeight - 140);
      const newH = Math.max(80, Math.min(maxH, startH + dy));
      panel.style.setProperty('max-height', 'none', 'important');
      panel.style.setProperty('height', newH + 'px', 'important');
      panel.style.setProperty('flex', '0 0 ' + newH + 'px', 'important');
      e.preventDefault();
    }, { passive: false });

    const stop = () => {
      dragging = false;
      handle.classList.remove('resizing');
    };
    window.addEventListener('touchend', stop);
    window.addEventListener('touchcancel', stop);
  }

  function initToolStartScreen() {
    const screen = document.getElementById('tmg-tool-start-screen');
    if (!screen) return;
    const openBtn = document.getElementById('tmg-tool-start-open');
    const newBtn = document.getElementById('tmg-tool-start-new');

    const watchDialogConfirm = () => {
      const onDocClick = (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('button, .open-item, .file-item, li') : null;
        if (!btn || screen.contains(btn)) return;
        const txt = (btn.textContent || '').trim().toLowerCase();
        if (txt === 'cancel' || txt === 'close' || txt === '×' || btn.classList.contains('modal-close')) {
          screen.style.display = 'flex';
          document.removeEventListener('click', onDocClick, true);
          return;
        }
        if (btn.classList.contains('primary') || /create|open|ok|load|new|confirm/.test(txt) || btn.classList.contains('open-item')) {
          screen.style.display = 'none';
          document.removeEventListener('click', onDocClick, true);
        }
      };
      document.addEventListener('click', onDocClick, true);
    };

    if (openBtn) {
      openBtn.addEventListener('click', () => {
        watchDialogConfirm();
        const target = document.getElementById('btnOpenMap') || document.getElementById('openSheet');
        if (target) target.click();
      });
    }
    if (newBtn) {
      newBtn.addEventListener('click', () => {
        watchDialogConfirm();
        const target = document.getElementById('btnNewMap') || document.getElementById('newSheet');
        if (target) target.click();
      });
    }
  }

  function movePixelSizeToBottom() {
    const slider = document.getElementById('brush-size-slider');
    const panel = document.getElementById('panel');
    if (!slider || !panel) return;
    const sizeGroup = slider.closest('.rail-group');
    if (!sizeGroup || sizeGroup.dataset.tmgMoved === '1') return;
    sizeGroup.dataset.tmgMoved = '1';
    sizeGroup.classList.add('tmg-bottom-size-bar');
    panel.insertBefore(sizeGroup, panel.firstChild);
  }

  function initClearSelectButton() {
    const subBtn = document.getElementById('btn-select-subtract');
    const selBtn = document.getElementById('btn-select');
    const pselBtn = document.getElementById('btn-select-pixel');
    if (!subBtn || !subBtn.parentElement || document.getElementById('tmg-btn-deselect')) return;

    const btn = document.createElement('button');
    btn.id = 'tmg-btn-deselect';
    btn.type = 'button';
    btn.className = 'tool-btn icon-btn hidden';
    btn.title = 'Clear selection (Esc)';
    btn.setAttribute('aria-label', 'Clear selection');
    btn.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2.5"/><path d="M9 9l6 6M15 9l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

    btn.addEventListener('click', () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    subBtn.parentElement.insertBefore(btn, subBtn.nextSibling);

    const syncVis = () => {
      const isSel = (selBtn && selBtn.classList.contains('active')) || (pselBtn && pselBtn.classList.contains('active'));
      btn.classList.toggle('hidden', !isSel);
    };
    const obs = new MutationObserver(syncVis);
    if (selBtn) obs.observe(selBtn, { attributes: true, attributeFilter: ['class'] });
    if (pselBtn) obs.observe(pselBtn, { attributes: true, attributeFilter: ['class'] });
    syncVis();
  }

  function boot() {
    initToolStartScreen();
    initCollapsibleSections();
    movePixelSizeToBottom();
    initPanelHeightResize();
    initClearSelectButton();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
