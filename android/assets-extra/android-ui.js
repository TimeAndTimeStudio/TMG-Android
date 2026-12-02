/* TMG Android — Mobile UI Controls (Rotate Button + External Tab Preview) */
(function () {
  'use strict';

  function openExternalPreview(url) {
    if (!url || url === 'about:blank') return;
    const fullUrl = new URL(url, window.location.origin).href;
    if (window.AndroidHost && typeof window.AndroidHost.openPreviewTab === 'function') {
      window.AndroidHost.openPreviewTab(fullUrl);
    } else {
      window.open(fullUrl, '_blank', 'noopener');
    }
  }

  function patchPreviewForAndroid() {
    // Remove in-editor preview tab & content so only Explorer remains in right panel
    const previewTab = document.querySelector('[data-right-tab="preview"]');
    if (previewTab) previewTab.remove();
    const previewContent = document.getElementById('preview-tab-content');
    if (previewContent) previewContent.remove();
    const popoutBtn = document.getElementById('preview-popout');
    if (popoutBtn) popoutBtn.remove();

    // Ensure Explorer tab stays active
    const explorerTab = document.querySelector('[data-right-tab="explorer"]');
    const explorerContent = document.getElementById('explorer-tab-content');
    if (explorerTab) explorerTab.classList.add('active');
    if (explorerContent) explorerContent.classList.add('active');

    // Override window.preview so Run/Preview opens a new Android browser tab
    let lastPreviewUrl = '';
    window.preview = {
      loadPreview(url) {
        lastPreviewUrl = url || '';
        openExternalPreview(lastPreviewUrl);
      },
      clearPreview() {
        lastPreviewUrl = '';
      },
      reloadPreview() {
        if (lastPreviewUrl) openExternalPreview(lastPreviewUrl);
      },
      isRunning() {
        return !!lastPreviewUrl;
      },
      popOut() {
        if (!lastPreviewUrl) return 'not-running';
        openExternalPreview(lastPreviewUrl);
        return 'popped';
      }
    };
  }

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

  function init() {
    patchPreviewForAndroid();
    createRotateButton();
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
