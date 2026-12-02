/* TMG Android — Mobile UI Controls (Keyboard Toggle, Rotate, Touch Resize, Tool Fullscreen, Export .zip) */
(function () {
  'use strict';

  let keyboardEnabled = false;

  function isTextInput(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return ['text', 'search', 'url', 'email', 'password', 'number', 'tel'].includes(t);
    }
    return false;
  }

  function applyKeyboardLockToElement(el) {
    if (!isTextInput(el)) return;
    const mode = keyboardEnabled ? 'text' : 'none';
    el.setAttribute('inputmode', mode);
    el.inputMode = mode;
  }

  function applyKeyboardLock() {
    document.querySelectorAll('input, textarea').forEach(applyKeyboardLockToElement);
    const kbdBtn = document.getElementById('tmg-kbd-btn');
    if (kbdBtn) {
      kbdBtn.classList.toggle('active', keyboardEnabled);
    }
  }

  function setupGlobalKeyboardGuard() {
    // Apply inputMode="none" to dynamically added inputs (e.g. file rename, new file, modals)
    const obs = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (isTextInput(node)) applyKeyboardLockToElement(node);
          if (node.querySelectorAll) {
            node.querySelectorAll('input, textarea').forEach(applyKeyboardLockToElement);
          }
        }
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });

    // Prevent soft keyboard from popping up on focus unless keyboardEnabled is true
    document.addEventListener('focusin', (e) => {
      if (!isTextInput(e.target)) return;
      applyKeyboardLockToElement(e.target);
      if (!keyboardEnabled && window.AndroidHost && typeof window.AndroidHost.setKeyboardVisible === 'function') {
        window.AndroidHost.setKeyboardVisible(false);
      }
    }, true);
  }

  function toggleKeyboard() {
    keyboardEnabled = !keyboardEnabled;
    applyKeyboardLock();
    const target = isTextInput(document.activeElement)
      ? document.activeElement
      : document.getElementById('code-editor');

    if (keyboardEnabled) {
      if (target) {
        target.setAttribute('inputmode', 'text');
        target.inputMode = 'text';
        target.focus();
      }
      if (window.AndroidHost && typeof window.AndroidHost.setKeyboardVisible === 'function') {
        window.AndroidHost.setKeyboardVisible(true);
      }
    } else {
      if (window.AndroidHost && typeof window.AndroidHost.setKeyboardVisible === 'function') {
        window.AndroidHost.setKeyboardVisible(false);
      }
    }
  }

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

  function isLandscapePhone() {
    return window.innerWidth > window.innerHeight && window.innerHeight <= 600;
  }

  function syncLandscapeLayout() {
    const app = document.getElementById('app');
    const mainContent = document.querySelector('.main-content');
    const rightPanel = document.getElementById('right-panel');
    const bottomResize = document.getElementById('bottom-resize');
    const bottomPanel = document.getElementById('bottom-panel');
    const statusBar = document.getElementById('status-bar');
    if (!app || !mainContent || !rightPanel || !bottomPanel || !statusBar) return;

    const isLandscape = isLandscapePhone();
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

  function setupTouchResize() {
    const editorResize = document.getElementById('editor-resize');
    const bottomResize = document.getElementById('bottom-resize');
    const editorPanel = document.getElementById('editor-panel');
    const rightPanel = document.getElementById('right-panel');
    const bottomPanel = document.getElementById('bottom-panel');
    const mainContent = document.querySelector('.main-content');

    if (editorResize && editorPanel && rightPanel && mainContent) {
      let dragging = false;
      let startX = 0, startY = 0;
      let startRightH = 0, startSideW = 0;

      editorResize.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        dragging = true;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startRightH = rightPanel.getBoundingClientRect().height;
        const sideCol = document.getElementById('android-landscape-side');
        startSideW = sideCol ? sideCol.getBoundingClientRect().width : rightPanel.getBoundingClientRect().width;
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (!dragging || e.touches.length !== 1) return;
        const t = e.touches[0];
        if (isLandscapePhone()) {
          const sideCol = document.getElementById('android-landscape-side');
          if (sideCol) {
            const dx = startX - t.clientX;
            const newW = Math.max(80, Math.min(window.innerWidth - 120, startSideW + dx));
            sideCol.style.width = newW + 'px';
            sideCol.style.maxWidth = 'none';
          }
        } else {
          const dy = startY - t.clientY;
          const maxH = Math.max(40, mainContent.getBoundingClientRect().height - 40);
          const newH = Math.max(24, Math.min(maxH, startRightH + dy));
          rightPanel.style.flex = '0 0 ' + newH + 'px';
          rightPanel.style.height = newH + 'px';
        }
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchend', () => { dragging = false; });
      window.addEventListener('touchcancel', () => { dragging = false; });
    }

    if (bottomResize && bottomPanel) {
      let dragging = false;
      let startY = 0;
      let startBottomH = 0;

      bottomResize.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        dragging = true;
        startY = e.touches[0].clientY;
        startBottomH = bottomPanel.getBoundingClientRect().height;
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (!dragging || e.touches.length !== 1) return;
        const dy = startY - e.touches[0].clientY;
        const sideCol = document.getElementById('android-landscape-side');
        if (isLandscapePhone() && sideCol) {
          const maxH = Math.max(40, sideCol.getBoundingClientRect().height - 40);
          const newH = Math.max(24, Math.min(maxH, startBottomH + dy));
          bottomPanel.style.flex = '0 0 ' + newH + 'px';
          bottomPanel.style.height = newH + 'px';
        } else {
          const maxH = Math.max(40, window.innerHeight - 120);
          const newH = Math.max(24, Math.min(maxH, startBottomH + dy));
          bottomPanel.style.height = newH + 'px';
        }
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchend', () => { dragging = false; });
      window.addEventListener('touchcancel', () => { dragging = false; });
    }
  }

  function setupToolFullscreenObserver() {
    const docsView = document.getElementById('docs-view');
    if (!docsView) return;

    const update = () => {
      const isVisible = docsView.classList.contains('active') || docsView.style.display === 'block' || docsView.style.display === 'flex';
      const toolFrame = docsView.querySelector('iframe[src*="/tool/"]');
      const activeTool = !!(isVisible && toolFrame);
      document.body.classList.toggle('android-tool-fullscreen', activeTool);
    };

    const obs = new MutationObserver(update);
    obs.observe(docsView, { attributes: true, childList: true, subtree: true });
    update();
  }

  function insertEditorTab() {
    const editor = document.getElementById('code-editor');
    if (!editor) return;
    const start = editor.selectionStart != null ? editor.selectionStart : editor.value.length;
    const end = editor.selectionEnd != null ? editor.selectionEnd : start;
    const indent = '  ';
    editor.value = editor.value.slice(0, start) + indent + editor.value.slice(end);
    editor.selectionStart = editor.selectionEnd = start + indent.length;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.focus();
  }

  function createFloatingControls() {
    if (document.getElementById('tmg-fab-group')) return;

    const group = document.createElement('div');
    group.id = 'tmg-fab-group';

    const tabBtn = document.createElement('button');
    tabBtn.id = 'tmg-tab-btn';
    tabBtn.type = 'button';
    tabBtn.title = 'Insert Tab (2 spaces)';
    tabBtn.setAttribute('aria-label', 'Tab');
    tabBtn.textContent = 'TAB';
    tabBtn.addEventListener('mousedown', (e) => e.preventDefault());
    tabBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      insertEditorTab();
    }, { passive: false });
    tabBtn.addEventListener('click', (e) => {
      if (e.detail !== 0) insertEditorTab();
    });

    const kbdBtn = document.createElement('button');
    kbdBtn.id = 'tmg-kbd-btn';
    kbdBtn.type = 'button';
    kbdBtn.title = 'Toggle Keyboard';
    kbdBtn.setAttribute('aria-label', 'Toggle Keyboard');
    kbdBtn.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
      + '<rect x="2" y="4" width="20" height="16" rx="2"/>'
      + '<path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/>'
      + '</svg>';
    kbdBtn.addEventListener('click', toggleKeyboard);

    const rotBtn = document.createElement('button');
    rotBtn.id = 'tmg-rotate-btn';
    rotBtn.type = 'button';
    rotBtn.title = 'Rotate Screen';
    rotBtn.setAttribute('aria-label', 'Rotate Screen');
    rotBtn.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M21 12a9 9 0 0 1-9 9c-2.5 0-4.8-1-6.4-2.6L3 16"/>'
      + '<path d="M3 21v-5h5"/>'
      + '<path d="M3 12a9 9 0 0 1 9-9c2.5 0 4.8 1 6.4 2.6L21 8"/>'
      + '<path d="M21 3v5h-5"/>'
      + '</svg>';
    rotBtn.addEventListener('click', () => {
      if (window.AndroidHost && typeof window.AndroidHost.toggleOrientation === 'function') {
        window.AndroidHost.toggleOrientation();
      }
    });

    group.appendChild(tabBtn);
    group.appendChild(kbdBtn);
    group.appendChild(rotBtn);
    document.body.appendChild(group);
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

  function setupPopupDismissOnOutsideTap() {
    const dismiss = (e) => {
      const target = e.target;
      const ac = document.getElementById('autocomplete-widget');
      if (ac && ac.style.display !== 'none' && (!target || !ac.contains(target))) {
        if (window.autocomplete && typeof window.autocomplete.hide === 'function') {
          window.autocomplete.hide();
        }
        ac.style.display = 'none';
      }
      const sig = document.getElementById('signature-widget');
      if (sig && sig.style.display !== 'none' && (!target || !sig.contains(target))) {
        if (window.signatureHelp && typeof window.signatureHelp.hide === 'function') {
          window.signatureHelp.hide();
        }
        sig.style.display = 'none';
      }
    };
    document.addEventListener('touchstart', dismiss, true);
    document.addEventListener('mousedown', dismiss, true);
  }

  function setupAutocompleteCaretPositioner() {
    const ac = document.getElementById('autocomplete-widget');
    if (!ac) return;
    let adjusting = false;

    const reposition = () => {
      if (adjusting || ac.style.display === 'none') return;
      const editor = document.getElementById('code-editor');
      if (!editor) return;

      adjusting = true;
      try {
        const rect = editor.getBoundingClientRect();
        const cs = window.getComputedStyle(editor);
        const padLeft = parseFloat(cs.paddingLeft) || 0;
        const padTop = parseFloat(cs.paddingTop) || 0;
        const lineHeight = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) * 1.5) || 20;
        const charWidth = (parseFloat(cs.fontSize) || 13) * 0.6;

        const pos = editor.selectionStart || 0;
        const before = editor.value.slice(0, pos);
        const lines = before.split('\n');
        const lineIdx = lines.length - 1;
        const col = lines[lineIdx].length;

        const caretX = rect.left + padLeft + col * charWidth - editor.scrollLeft;
        const caretY = rect.top + padTop + lineIdx * lineHeight - editor.scrollTop;

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const acWidth = Math.min(ac.offsetWidth || 240, vw - 16);

        let left = caretX;
        if (left + acWidth > vw - 8) left = vw - acWidth - 8;
        if (left < 8) left = 8;

        const spaceBelow = vh - (caretY + lineHeight) - 8;
        const spaceAbove = caretY - 8;
        let top;
        let maxH;
        if (spaceBelow >= 110 || spaceBelow >= spaceAbove) {
          top = Math.max(4, caretY + lineHeight + 2);
          maxH = Math.max(72, Math.min(200, spaceBelow));
        } else {
          maxH = Math.max(72, Math.min(200, spaceAbove));
          const actualH = Math.min(ac.scrollHeight || maxH, maxH);
          top = Math.max(4, caretY - actualH - 2);
        }

        ac.style.left = Math.round(left) + 'px';
        ac.style.top = Math.round(top) + 'px';
        ac.style.maxHeight = Math.round(maxH) + 'px';
      } finally {
        adjusting = false;
      }
    };

    const obs = new MutationObserver(reposition);
    obs.observe(ac, { attributes: true, attributeFilter: ['style'], childList: true });
    window.addEventListener('resize', reposition);
  }

  function init() {
    patchPreviewForAndroid();
    installExportZipMenu();
    createFloatingControls();
    applyKeyboardLock();
    setupGlobalKeyboardGuard();
    setupPopupDismissOnOutsideTap();
    setupAutocompleteCaretPositioner();
    syncLandscapeLayout();
    setupTouchResize();
    setupToolFullscreenObserver();
    window.addEventListener('resize', syncLandscapeLayout);
    window.addEventListener('orientationchange', syncLandscapeLayout);
  }

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
