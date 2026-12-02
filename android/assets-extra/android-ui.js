/* TMG Android — Mobile UI Controls (Rotate Button, External Tab Preview, Landscape Dock) */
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
    const previewTab = document.querySelector('[data-right-tab="preview"]');
    if (previewTab) previewTab.remove();
    const previewContent = document.getElementById('preview-tab-content');
    if (previewContent) previewContent.remove();
    const popoutBtn = document.getElementById('preview-popout');
    if (popoutBtn) popoutBtn.remove();

    const explorerTab = document.querySelector('[data-right-tab="explorer"]');
    const explorerContent = document.getElementById('explorer-tab-content');
    if (explorerTab) explorerTab.classList.add('active');
    if (explorerContent) explorerContent.classList.add('active');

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

  function syncLandscapeLayout() {
    const app = document.getElementById('app');
    const mainContent = document.querySelector('.main-content');
    const rightPanel = document.getElementById('right-panel');
    const bottomResize = document.getElementById('bottom-resize');
    const bottomPanel = document.getElementById('bottom-panel');
    const statusBar = document.getElementById('status-bar');
    if (!app || !mainContent || !rightPanel || !bottomPanel || !statusBar) return;

    const isLandscape = window.innerWidth > window.innerHeight && window.innerHeight <= 600;
    let sideCol = document.getElementById('android-landscape-side');

    if (isLandscape) {
      if (!sideCol) {
        sideCol = document.createElement('div');
        sideCol.id = 'android-landscape-side';
        sideCol.className = 'android-landscape-side';
        mainContent.appendChild(sideCol);
      }
      if (rightPanel.parentElement !== sideCol) sideCol.appendChild(rightPanel);
      if (bottomResize && bottomResize.parentElement !== sideCol) sideCol.appendChild(bottomResize);
      if (bottomPanel.parentElement !== sideCol) sideCol.appendChild(bottomPanel);
    } else {
      if (rightPanel.parentElement !== mainContent) mainContent.appendChild(rightPanel);
      if (bottomResize && bottomResize.parentElement !== app) app.insertBefore(bottomResize, statusBar);
      if (bottomPanel.parentElement !== app) app.insertBefore(bottomPanel, statusBar);
      if (sideCol) sideCol.remove();
    }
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

  function installExportZipMenu() {
    const fileMenu = document.getElementById('dropdown-file');
    if (!fileMenu || document.getElementById('tmg-export-zip-btn')) return;

    const item = document.createElement('div');
    item.id = 'tmg-export-zip-btn';
    item.className = 'dropdown-item';
    item.textContent = 'Export .zip';
    item.addEventListener('click', () => {
      fileMenu.style.display = 'none';
      const project = window.currentProjectPath;
      if (!project) {
        if (typeof window.showErrorOverlay === 'function') {
          window.showErrorOverlay('Export .zip', 'Open a project first.');
        }
        return;
      }
      const projName = (project.split(/[\\/]/).filter(Boolean).pop() || 'project') + '.zip';
      const url = new URL('/api/project/export-zip?project=' + encodeURIComponent(project), window.location.origin).href;
      if (window.AndroidHost && typeof window.AndroidHost.exportProjectZip === 'function') {
        window.AndroidHost.exportProjectZip(url, projName);
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = projName;
        a.click();
      }
    });

    const closeItem = fileMenu.querySelector('[data-action="close-project"]');
    if (closeItem) {
      fileMenu.insertBefore(item, closeItem);
    } else {
      fileMenu.appendChild(item);
    }
  }

  function init() {
    patchPreviewForAndroid();
    installExportZipMenu();
    createRotateButton();
    syncLandscapeLayout();
    window.addEventListener('resize', syncLandscapeLayout);
    window.addEventListener('orientationchange', syncLandscapeLayout);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
