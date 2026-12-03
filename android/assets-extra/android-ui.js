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

  // Inputs in dialogs / Open-New start screens must always allow the keyboard;
  // only the code editor and editor-side fields stay behind the keyboard toggle.
  function isKeyboardExempt(el) {
    return !!(el && el.closest && el.closest(
      '.modal-overlay, .modal, #start-screen, .start-screen, #tmg-tool-start-screen, .tmg-tool-start-screen, [data-keyboard="allow"]'
    ));
  }

  function applyKeyboardLockToElement(el) {
    if (!isTextInput(el)) return;
    const mode = (keyboardEnabled || isKeyboardExempt(el)) ? 'text' : 'none';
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
      if (isKeyboardExempt(e.target)) {
        if (window.AndroidHost && typeof window.AndroidHost.setKeyboardVisible === 'function') {
          window.AndroidHost.setKeyboardVisible(true);
        }
        return;
      }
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

    syncSpotifyBar(app, statusBar);
    syncToolStatusBar(app, statusBar);
  }

  function syncToolStatusBar(app, statusBar) {
    if (!app || !statusBar) return;
    const ids = ['tool-pos', 'tool-size', 'tool-zoom', 'tool-rot'];
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length) return;

    let bar = document.getElementById('android-tool-status-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'android-tool-status-bar';
      bar.className = 'android-tool-status-bar';
      const anchor = document.getElementById('android-spotify-bar') || statusBar;
      app.insertBefore(bar, anchor);
    }
    els.forEach((el) => {
      if (el.parentElement !== bar) bar.appendChild(el);
    });
  }

  function syncSpotifyBar(app, statusBar) {
    if (!app || !statusBar) return;
    const ids = ['spotify-controls', 'status-spotify', 'spotify-fav', 'spotify-music', 'spotify-logout'];
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length) return;

    const useSeparateBar = !isLandscapePhone() || window.innerWidth < 680;
    let spBar = document.getElementById('android-spotify-bar');

    if (useSeparateBar) {
      if (!spBar) {
        spBar = document.createElement('div');
        spBar.id = 'android-spotify-bar';
        spBar.className = 'android-spotify-bar';
        app.insertBefore(spBar, statusBar);
      }
      spBar.style.display = 'flex';
      els.forEach((el) => {
        if (el.parentElement !== spBar) spBar.appendChild(el);
      });
    } else {
      const clock = document.getElementById('status-clock');
      els.forEach((el) => {
        if (el.parentElement !== statusBar) {
          if (clock && clock.parentElement === statusBar) {
            statusBar.insertBefore(el, clock);
          } else {
            statusBar.appendChild(el);
          }
        }
      });
      if (spBar) spBar.style.display = 'none';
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
        editorResize.classList.add('resizing');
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
            const newW = Math.max(140, Math.min(window.innerWidth - 160, startSideW + dx));
            sideCol.style.width = newW + 'px';
            sideCol.style.maxWidth = 'none';
          }
        } else {
          const dy = startY - t.clientY;
          const maxH = Math.max(60, mainContent.getBoundingClientRect().height - 64);
          const newH = Math.max(60, Math.min(maxH, startRightH + dy));
          rightPanel.style.flex = '0 0 ' + newH + 'px';
          rightPanel.style.height = newH + 'px';
        }
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchend', () => { dragging = false; editorResize.classList.remove('resizing'); });
      window.addEventListener('touchcancel', () => { dragging = false; editorResize.classList.remove('resizing'); });
    }

    if (bottomResize && bottomPanel) {
      let dragging = false;
      let startY = 0;
      let startBottomH = 0;

      bottomResize.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        dragging = true;
        bottomResize.classList.add('resizing');
        startY = e.touches[0].clientY;
        startBottomH = bottomPanel.getBoundingClientRect().height;
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchmove', (e) => {
        if (!dragging || e.touches.length !== 1) return;
        const dy = startY - e.touches[0].clientY;
        const sideCol = document.getElementById('android-landscape-side');
        if (isLandscapePhone() && sideCol) {
          const maxH = Math.max(56, sideCol.getBoundingClientRect().height - 56);
          const newH = Math.max(56, Math.min(maxH, startBottomH + dy));
          bottomPanel.style.flex = '0 0 ' + newH + 'px';
          bottomPanel.style.height = newH + 'px';
        } else {
          const maxH = Math.max(60, window.innerHeight - 180);
          const newH = Math.max(60, Math.min(maxH, startBottomH + dy));
          bottomPanel.style.height = newH + 'px';
        }
        e.preventDefault();
      }, { passive: false });

      window.addEventListener('touchend', () => { dragging = false; bottomResize.classList.remove('resizing'); });
      window.addEventListener('touchcancel', () => { dragging = false; bottomResize.classList.remove('resizing'); });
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

  function insertEditorText(text) {
    const editor = document.getElementById('code-editor');
    if (!editor) return;
    const start = editor.selectionStart != null ? editor.selectionStart : editor.value.length;
    const end = editor.selectionEnd != null ? editor.selectionEnd : start;
    editor.value = editor.value.slice(0, start) + text + editor.value.slice(end);
    editor.selectionStart = editor.selectionEnd = start + text.length;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.focus();
  }

  function insertEditorEnter() {
    const editor = document.getElementById('code-editor');
    if (!editor) return;
    const start = editor.selectionStart != null ? editor.selectionStart : editor.value.length;
    const lineStart = editor.value.lastIndexOf('\n', start - 1) + 1;
    const curLine = editor.value.slice(lineStart, start);
    const indentMatch = curLine.match(/^[ \t]*/);
    const indent = indentMatch ? indentMatch[0] : '';
    insertEditorText('\n' + indent);
  }

  function indentLines(add) {
    const editor = document.getElementById('code-editor');
    if (!editor) return;
    const val = editor.value;
    const selStart = editor.selectionStart != null ? editor.selectionStart : 0;
    const selEnd = editor.selectionEnd != null ? editor.selectionEnd : selStart;
    const lineStart = val.lastIndexOf('\n', selStart - 1) + 1;
    let lineEnd = val.indexOf('\n', selEnd);
    if (lineEnd === -1) lineEnd = val.length;

    const block = val.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    let firstDelta = 0;
    let totalDelta = 0;
    const updated = lines.map((line, idx) => {
      if (add) {
        if (idx === 0) firstDelta = 5;
        totalDelta += 5;
        return '     ' + line;
      } else {
        const lead = (line.match(/^ */) || [''])[0].length;
        if (lead >= 2) {
          const n = Math.min(lead, 5);
          if (idx === 0) firstDelta = -n;
          totalDelta -= n;
          return line.slice(n);
        } else if (line.startsWith('\t') || line.startsWith(' ')) {
          if (idx === 0) firstDelta = -1;
          totalDelta -= 1;
          return line.slice(1);
        }
        return line;
      }
    }).join('\n');

    editor.value = val.slice(0, lineStart) + updated + val.slice(lineEnd);
    editor.selectionStart = Math.max(lineStart, selStart + firstDelta);
    editor.selectionEnd = Math.max(editor.selectionStart, selEnd + totalDelta);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.focus();
  }

  function selectCurrentLineOrExpand() {
    const editor = document.getElementById('code-editor');
    if (!editor) return;
    const val = editor.value;
    const s = editor.selectionStart || 0;
    const e = editor.selectionEnd || s;
    const lineStart = val.lastIndexOf('\n', s - 1) + 1;
    let lineEnd = val.indexOf('\n', e);
    if (lineEnd === -1) lineEnd = val.length;
    if (s === lineStart && e === lineEnd && val.length > 0) {
      editor.selectionStart = 0;
      editor.selectionEnd = val.length;
    } else {
      editor.selectionStart = lineStart;
      editor.selectionEnd = lineEnd;
    }
    editor.focus();
  }

  function deleteEditorChar() {
    const editor = document.getElementById('code-editor');
    if (!editor) return;
    const start = editor.selectionStart != null ? editor.selectionStart : editor.value.length;
    const end = editor.selectionEnd != null ? editor.selectionEnd : start;
    if (end > start) {
      editor.value = editor.value.slice(0, start) + editor.value.slice(end);
      editor.selectionStart = editor.selectionEnd = start;
    } else if (start > 0) {
      const n = (window.tmgBackspaceCount ? window.tmgBackspaceCount(editor.value, start) : 1) || 1;
      editor.value = editor.value.slice(0, start - n) + editor.value.slice(start);
      editor.selectionStart = editor.selectionEnd = start - n;
    } else {
      return;
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.focus();
  }

  function toggleFindWidget() {
    const fw = document.getElementById('find-widget');
    if (fw && fw.style.display !== 'none') {
      const closeBtn = document.getElementById('find-close');
      if (closeBtn) closeBtn.click();
      else fw.style.display = 'none';
      return;
    }
    const findAction = document.querySelector('[data-action="find"]');
    if (findAction) {
      findAction.click();
    } else if (fw) {
      fw.style.display = 'flex';
    }
    const fi = document.getElementById('find-input');
    if (fi) fi.focus();
  }

  function bindHoldButton(btn, fn) {
    let sx = 0, sy = 0, moved = false;
    let holdTimer = null, repeatTimer = null;
    const stopTimers = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (repeatTimer) { clearInterval(repeatTimer); repeatTimer = null; }
    };
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      moved = false;
      stopTimers();
      holdTimer = setTimeout(() => {
        if (moved) return;
        fn();
        repeatTimer = setInterval(() => {
          if (moved) { stopTimers(); return; }
          fn();
        }, 55);
      }, 350);
    }, { passive: true });
    btn.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      if (Math.abs(e.touches[0].clientX - sx) > 8 || Math.abs(e.touches[0].clientY - sy) > 8) {
        moved = true;
        stopTimers();
      }
    }, { passive: true });
    btn.addEventListener('touchend', (e) => {
      const wasRepeating = !!repeatTimer;
      stopTimers();
      if (!moved && !wasRepeating) {
        e.preventDefault();
        fn();
      }
    }, { passive: false });
    btn.addEventListener('touchcancel', stopTimers);
    btn.addEventListener('click', (e) => {
      if (e.detail !== 0) fn();
    });
  }

  const TOOLBAR_CFG_KEY = 'tmg-android-toolbar-config-v1';
  const DEFAULT_TOOLBAR_ORDER = ['save', 'undo', 'redo', 'outdent', 'indent', 'tab', 'enter', 'delete', 'find', 'kbd', 'rotate'];
  const TOOLBAR_LABELS = {
    save: 'Save (Ctrl+S)',
    undo: 'Undo',
    redo: 'Redo',
    outdent: 'Outdent (←)',
    indent: 'Indent (→)',
    tab: 'Tab (5 spaces)',
    enter: 'Enter (↵)',
    delete: 'Delete (⌫)',
    find: 'Find (Ctrl+F)',
    kbd: 'Keyboard',
    rotate: 'Rotate Screen'
  };

  function loadToolbarConfig() {
    const def = {
      order: DEFAULT_TOOLBAR_ORDER.slice(),
      hidden: [],
      size: 32,
      opacity: 0.94
    };
    try {
      const raw = localStorage.getItem(TOOLBAR_CFG_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      const order = Array.isArray(parsed.order) ? parsed.order.filter(id => DEFAULT_TOOLBAR_ORDER.includes(id)) : [];
      for (const id of DEFAULT_TOOLBAR_ORDER) if (!order.includes(id)) order.push(id);
      return {
        order,
        hidden: Array.isArray(parsed.hidden) ? parsed.hidden : [],
        size: [28, 32, 40].includes(parsed.size) ? parsed.size : 32,
        opacity: (typeof parsed.opacity === 'number' && parsed.opacity >= 0.4 && parsed.opacity <= 1) ? parsed.opacity : 0.94
      };
    } catch (e) {
      return def;
    }
  }

  function saveToolbarConfig(cfg) {
    try { localStorage.setItem(TOOLBAR_CFG_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  function bindToolButton(btn, fn) {
    let sx = 0, sy = 0, moved = false;
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      moved = false;
    }, { passive: true });
    btn.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      if (Math.abs(e.touches[0].clientX - sx) > 8 || Math.abs(e.touches[0].clientY - sy) > 8) {
        moved = true;
      }
    }, { passive: true });
    btn.addEventListener('touchend', (e) => {
      if (!moved) {
        e.preventDefault();
        fn();
      }
    }, { passive: false });
    btn.addEventListener('click', (e) => {
      if (e.detail !== 0) fn();
    });
  }

  function createFloatingControls() {
    if (document.getElementById('tmg-fab-group')) return;

    const group = document.createElement('div');
    group.id = 'tmg-fab-group';

    // Drag handle to move the square toolbar anywhere on screen
    const dragHandle = document.createElement('div');
    dragHandle.id = 'tmg-fab-drag';
    dragHandle.title = 'Drag Toolbar';
    dragHandle.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">'
      + '<circle cx="9" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/>'
      + '<circle cx="9" cy="12" r="1.8"/><circle cx="15" cy="12" r="1.8"/>'
      + '<circle cx="9" cy="18" r="1.8"/><circle cx="15" cy="18" r="1.8"/>'
      + '</svg>';

    let dragging = false;
    let offX = 0, offY = 0;
    const startDrag = (clientX, clientY) => {
      const r = group.getBoundingClientRect();
      dragging = true;
      offX = clientX - r.left;
      offY = clientY - r.top;
      group.style.right = 'auto';
      group.style.bottom = 'auto';
      group.style.left = r.left + 'px';
      group.style.top = r.top + 'px';
    };
    const moveDrag = (clientX, clientY) => {
      if (!dragging) return;
      const w = group.offsetWidth;
      const h = group.offsetHeight;
      const x = Math.max(4, Math.min(window.innerWidth - w - 4, clientX - offX));
      const y = Math.max(4, Math.min(window.innerHeight - h - 4, clientY - offY));
      group.style.left = x + 'px';
      group.style.top = y + 'px';
    };
    const endDrag = () => {
      dragging = false;
      dragHandle.classList.remove('dragging');
    };

    const clampToolbarToViewport = () => {
      if (group.style.left && group.style.left !== 'auto') {
        const w = group.offsetWidth || 200;
        const h = group.offsetHeight || 40;
        const curX = parseFloat(group.style.left) || 0;
        const curY = parseFloat(group.style.top) || 0;
        const clampedX = Math.max(4, Math.min(window.innerWidth - w - 4, curX));
        const clampedY = Math.max(4, Math.min(window.innerHeight - h - 4, curY));
        group.style.left = clampedX + 'px';
        group.style.top = clampedY + 'px';
      }
    };
    window.addEventListener('resize', clampToolbarToViewport);
    window.addEventListener('orientationchange', () => setTimeout(clampToolbarToViewport, 80));

    dragHandle.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      dragHandle.classList.add('dragging');
      startDrag(e.touches[0].clientX, e.touches[0].clientY);
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      if (!dragging || e.touches.length !== 1) return;
      moveDrag(e.touches[0].clientX, e.touches[0].clientY);
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('touchend', endDrag);
    dragHandle.addEventListener('mousedown', (e) => { startDrag(e.clientX, e.clientY); e.preventDefault(); });
    window.addEventListener('mousemove', (e) => { if (dragging) moveDrag(e.clientX, e.clientY); });
    window.addEventListener('mouseup', endDrag);

    // Horizontally scrollable button tray
    const scrollBox = document.createElement('div');
    scrollBox.id = 'tmg-fab-scroll';

    const makeBtn = (id, title, htmlOrText, isHtml) => {
      const b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = 'tmg-tool-btn';
      b.title = title;
      b.setAttribute('aria-label', title);
      if (isHtml) b.innerHTML = htmlOrText;
      else b.textContent = htmlOrText;
      return b;
    };

    // Undo & Redo
    const dispatchToolUndoRedo = (isRedo) => {
      const docsView = document.getElementById('docs-view');
      const frame = docsView && docsView.querySelector('iframe[src*="/tool/"]');
      if (!frame || !frame.contentDocument) return false;
      const doc = frame.contentDocument;
      const btn = isRedo
        ? (doc.getElementById('btn-redo') || doc.getElementById('btnRedo'))
        : (doc.getElementById('btn-undo') || doc.getElementById('btnUndo'));
      if (btn) {
        btn.click();
        return true;
      }
      if (frame.contentWindow) {
        doc.dispatchEvent(new KeyboardEvent('keydown', {
          key: isRedo ? 'y' : 'z',
          ctrlKey: true,
          bubbles: true
        }));
        return true;
      }
      return false;
    };

    const undoBtn = makeBtn(
      'tmg-undo-btn',
      'Undo',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg>',
      true
    );
    bindToolButton(undoBtn, () => {
      if (group.classList.contains('tool-only-mode') && dispatchToolUndoRedo(false)) return;
      if (window.editor && typeof window.editor.undo === 'function') window.editor.undo();
      else document.execCommand('undo');
    });

    const redoBtn = makeBtn(
      'tmg-redo-btn',
      'Redo',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 14 20 9 15 4"/><path d="M4 20v-7a4 4 0 0 1 4-4h12"/></svg>',
      true
    );
    bindToolButton(redoBtn, () => {
      if (group.classList.contains('tool-only-mode') && dispatchToolUndoRedo(true)) return;
      if (window.editor && typeof window.editor.redo === 'function') window.editor.redo();
      else document.execCommand('redo');
    });

    // Outdent line (remove tab) - left arrow icon
    const outdentBtn = makeBtn(
      'tmg-outdent-btn',
      'Remove Tab (Outdent Line)',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="11 18 5 12 11 6"/></svg>',
      true
    );
    bindToolButton(outdentBtn, () => indentLines(false));

    // Indent line (add tab) - right arrow icon
    const indentBtn = makeBtn(
      'tmg-indent-btn',
      'Add Tab (Indent Line)',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg>',
      true
    );
    bindToolButton(indentBtn, () => indentLines(true));

    // Tab tool: insert one tab (5 spaces) at the cursor
    const tabBtn = makeBtn('tmg-tab-btn', 'Tab (5 spaces)', 'Tab', false);
    tabBtn.style.fontSize = '10px';
    tabBtn.style.fontWeight = '600';
    bindToolButton(tabBtn, () => insertEditorText('     '));

    // Enter (new line with auto-indent)
    const enterBtn = makeBtn(
      'tmg-enter-btn',
      'Enter (New Line)',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 10 4 15 9 20"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/></svg>',
      true
    );
    bindToolButton(enterBtn, insertEditorEnter);

    // Keyboard toggle
    const kbdBtn = makeBtn(
      'tmg-kbd-btn',
      'Toggle Keyboard',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/></svg>',
      true
    );
    kbdBtn.addEventListener('click', toggleKeyboard);

    // Rotate screen
    const rotBtn = makeBtn(
      'tmg-rotate-btn',
      'Rotate Screen',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 1-9 9c-2.5 0-4.8-1-6.4-2.6L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 9-9c2.5 0 4.8 1 6.4 2.6L21 8"/><path d="M21 3v5h-5"/></svg>',
      true
    );
    rotBtn.addEventListener('click', () => {
      if (window.AndroidHost && typeof window.AndroidHost.toggleOrientation === 'function') {
        window.AndroidHost.toggleOrientation();
      }
    });

    // Delete (Backspace with hold-to-repeat)
    const deleteBtn = makeBtn(
      'tmg-delete-btn',
      'Delete',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>',
      true
    );
    bindHoldButton(deleteBtn, deleteEditorChar);

    // Find (Ctrl+F)
    const findBtn = makeBtn(
      'tmg-find-btn',
      'Find (Ctrl+F)',
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>',
      true
    );
    bindToolButton(findBtn, toggleFindWidget);

    // Save (Ctrl+S) button — works in Editor and inside Pixel / Tile Map / Tile Set tools
    const saveBtn = makeBtn(
      'tmg-save-btn',
      'Save (Ctrl+S)',
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>',
      true
    );
    bindToolButton(saveBtn, () => {
      if (group.classList.contains('tool-only-mode')) {
        const docsView = document.getElementById('docs-view');
        const frame = docsView && docsView.querySelector('iframe[src*="/tool/"]');
        if (frame && frame.contentDocument) {
          const doc = frame.contentDocument;
          const btn = doc.getElementById('btn-save') || doc.getElementById('btnSaveMap') || doc.getElementById('saveSheet');
          if (btn) {
            btn.click();
            return;
          }
          doc.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
          return;
        }
      }
      const saveItem = document.querySelector('#dropdown-file [data-action="save-file"]');
      if (saveItem) {
        saveItem.click();
      } else {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
      }
    });

    // Customize toolbar button
    const customBtn = makeBtn(
      'tmg-custom-btn',
      'Customize Toolbar',
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
      true
    );

    const btnMap = {
      save: saveBtn,
      undo: undoBtn,
      redo: redoBtn,
      outdent: outdentBtn,
      indent: indentBtn,
      tab: tabBtn,
      enter: enterBtn,
      delete: deleteBtn,
      find: findBtn,
      kbd: kbdBtn,
      rotate: rotBtn
    };

    const applyToolbarConfig = (cfg) => {
      scrollBox.innerHTML = '';
      for (const id of cfg.order) {
        const b = btnMap[id];
        if (!b) continue;
        b.style.display = cfg.hidden.includes(id) ? 'none' : 'flex';
        b.style.width = cfg.size + 'px';
        b.style.height = (cfg.size - 2) + 'px';
        scrollBox.appendChild(b);
      }
      customBtn.style.width = cfg.size + 'px';
      customBtn.style.height = (cfg.size - 2) + 'px';
      scrollBox.appendChild(customBtn);
      group.style.opacity = String(cfg.opacity);
    };

    const openCustomModal = () => {
      const existing = document.getElementById('tmg-custom-toolbar-modal');
      if (existing) { existing.remove(); return; }
      let cfg = loadToolbarConfig();

      const overlay = document.createElement('div');
      overlay.id = 'tmg-custom-toolbar-modal';
      overlay.className = 'modal-overlay solid';
      overlay.innerHTML =
        '<div class="modal tmg-custom-modal">'
        + '<div class="modal-header"><span class="modal-title">Customize Toolbar</span><button class="modal-close">&times;</button></div>'
        + '<div class="modal-body" id="tmg-custom-body"></div>'
        + '<div class="modal-footer">'
        + '<button class="modal-btn" id="tmg-custom-reset">Reset Default</button>'
        + '<button class="modal-btn primary" id="tmg-custom-done">Done</button>'
        + '</div></div>';
      document.body.appendChild(overlay);

      const renderBody = () => {
        const body = overlay.querySelector('#tmg-custom-body');
        let html = '<div class="tmg-custom-section-title">Button Size</div><div class="tmg-custom-size-row">';
        for (const [label, sz] of [['Small', 28], ['Medium', 32], ['Large', 40]]) {
          html += '<button type="button" class="tmg-size-opt' + (cfg.size === sz ? ' active' : '') + '" data-size="' + sz + '">' + label + '</button>';
        }
        html += '</div><div class="tmg-custom-section-title">Opacity: <span id="tmg-op-val">' + Math.round(cfg.opacity * 100) + '%</span></div>'
          + '<input type="range" id="tmg-op-range" class="tmg-custom-range" min="40" max="100" value="' + Math.round(cfg.opacity * 100) + '">'
          + '<div class="tmg-custom-section-title">Buttons &amp; Order</div><div class="tmg-custom-list">';
        cfg.order.forEach((id, idx) => {
          const shown = !cfg.hidden.includes(id);
          html += '<div class="tmg-custom-row">'
            + '<button type="button" class="tmg-toggle-btn' + (shown ? ' on' : '') + '" data-toggle="' + id + '">' + (shown ? 'ON' : 'OFF') + '</button>'
            + '<span class="tmg-custom-name">' + (TOOLBAR_LABELS[id] || id) + '</span>'
            + '<button type="button" class="tmg-ord-btn" data-up="' + idx + '">&#9650;</button>'
            + '<button type="button" class="tmg-ord-btn" data-down="' + idx + '">&#9660;</button>'
            + '</div>';
        });
        html += '</div>';
        body.innerHTML = html;

        body.querySelectorAll('[data-size]').forEach(el => {
          el.addEventListener('click', () => {
            cfg.size = parseInt(el.getAttribute('data-size'), 10);
            saveToolbarConfig(cfg);
            applyToolbarConfig(cfg);
            renderBody();
          });
        });
        const range = body.querySelector('#tmg-op-range');
        if (range) {
          range.addEventListener('input', () => {
            cfg.opacity = parseInt(range.value, 10) / 100;
            const lbl = body.querySelector('#tmg-op-val');
            if (lbl) lbl.textContent = range.value + '%';
            saveToolbarConfig(cfg);
            applyToolbarConfig(cfg);
          });
        }
        body.querySelectorAll('[data-toggle]').forEach(el => {
          el.addEventListener('click', () => {
            const id = el.getAttribute('data-toggle');
            if (cfg.hidden.includes(id)) cfg.hidden = cfg.hidden.filter(x => x !== id);
            else cfg.hidden.push(id);
            saveToolbarConfig(cfg);
            applyToolbarConfig(cfg);
            renderBody();
          });
        });
        body.querySelectorAll('[data-up]').forEach(el => {
          el.addEventListener('click', () => {
            const i = parseInt(el.getAttribute('data-up'), 10);
            if (i > 0) {
              [cfg.order[i - 1], cfg.order[i]] = [cfg.order[i], cfg.order[i - 1]];
              saveToolbarConfig(cfg);
              applyToolbarConfig(cfg);
              renderBody();
            }
          });
        });
        body.querySelectorAll('[data-down]').forEach(el => {
          el.addEventListener('click', () => {
            const i = parseInt(el.getAttribute('data-down'), 10);
            if (i < cfg.order.length - 1) {
              [cfg.order[i + 1], cfg.order[i]] = [cfg.order[i], cfg.order[i + 1]];
              saveToolbarConfig(cfg);
              applyToolbarConfig(cfg);
              renderBody();
            }
          });
        });
      };

      renderBody();
      const close = () => overlay.remove();
      overlay.querySelector('.modal-close').addEventListener('click', close);
      overlay.querySelector('#tmg-custom-done').addEventListener('click', close);
      overlay.querySelector('#tmg-custom-reset').addEventListener('click', () => {
        cfg = { order: DEFAULT_TOOLBAR_ORDER.slice(), hidden: [], size: 32, opacity: 0.94 };
        saveToolbarConfig(cfg);
        applyToolbarConfig(cfg);
        group.style.left = '';
        group.style.top = '';
        group.style.right = '8px';
        group.style.bottom = '28px';
        renderBody();
      });
    };

    bindToolButton(customBtn, openCustomModal);
    applyToolbarConfig(loadToolbarConfig());

    // Collapse / Expand toggle button
    const collapseBtn = document.createElement('button');
    collapseBtn.id = 'tmg-fab-toggle';
    collapseBtn.type = 'button';
    collapseBtn.className = 'tmg-tool-btn tmg-fab-toggle-btn';

    const ICON_COLLAPSE = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
    const ICON_EXPAND = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';

    const setCollapsed = (collapsed) => {
      const hasLeft = group.style.left && group.style.left !== 'auto';
      const anchorRight = hasLeft ? group.getBoundingClientRect().right : null;

      group.classList.toggle('collapsed', collapsed);
      collapseBtn.innerHTML = collapsed ? ICON_EXPAND : ICON_COLLAPSE;
      collapseBtn.title = collapsed ? 'Expand Toolbar' : 'Collapse Toolbar';
      collapseBtn.setAttribute('aria-label', collapseBtn.title);

      if (anchorRight !== null) {
        const w = group.offsetWidth;
        const newLeft = Math.round(Math.max(4, Math.min(window.innerWidth - w - 4, anchorRight - w)));
        group.style.left = newLeft + 'px';
      }
      requestAnimationFrame(clampToolbarToViewport);
    };

    // Tap to collapse/expand; when collapsed, press-and-drag moves the toolbar
    let toggleDragging = false;
    let toggleMoved = false;
    let tsx = 0, tsy = 0;

    collapseBtn.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      toggleDragging = false;
      toggleMoved = false;
      tsx = e.touches[0].clientX;
      tsy = e.touches[0].clientY;
    }, { passive: true });

    collapseBtn.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (!toggleMoved && (Math.abs(t.clientX - tsx) > 6 || Math.abs(t.clientY - tsy) > 6)) {
        toggleMoved = true;
        if (group.classList.contains('collapsed')) {
          toggleDragging = true;
          startDrag(tsx, tsy);
        }
      }
      if (toggleDragging) {
        moveDrag(t.clientX, t.clientY);
        e.preventDefault();
      }
    }, { passive: false });

    collapseBtn.addEventListener('touchend', (e) => {
      if (toggleDragging) {
        endDrag();
        toggleDragging = false;
        e.preventDefault();
        return;
      }
      if (!toggleMoved) {
        e.preventDefault();
        setCollapsed(!group.classList.contains('collapsed'));
      }
    }, { passive: false });

    collapseBtn.addEventListener('click', (e) => {
      if (e.detail !== 0) {
        setCollapsed(!group.classList.contains('collapsed'));
      }
    });

    group.appendChild(dragHandle);
    group.appendChild(scrollBox);
    group.appendChild(collapseBtn);

    // Always start collapsed at bottom-right corner on app launch
    group.style.left = '';
    group.style.top = '';
    group.style.right = '8px';
    group.style.bottom = '28px';
    setCollapsed(true);

    document.body.appendChild(group);

    // Show full toolbar in Editor, Undo/Redo+Settings in Tools, hidden when any overlay/modal is open or elsewhere
    const syncToolbarContext = () => {
      const startScreen = document.getElementById('start-screen');
      const startVisible = startScreen && getComputedStyle(startScreen).display !== 'none';
      if (startVisible) {
        group.style.display = 'none';
        return;
      }

      // Hide toolbar when any modal or overlay is covering the screen
      const overlays = document.querySelectorAll('.modal-overlay, .creating-overlay');
      for (let i = 0; i < overlays.length; i++) {
        const ov = overlays[i];
        if (ov.id === 'tmg-custom-toolbar-modal') continue;
        if (getComputedStyle(ov).display !== 'none') {
          group.style.display = 'none';
          return;
        }
      }

      const toolStatusBar = document.getElementById('android-tool-status-bar');
      const docsView = document.getElementById('docs-view');
      const docsActive = docsView && (docsView.classList.contains('active') || docsView.style.display === 'block' || docsView.style.display === 'flex');
      if (docsActive) {
        const toolFrames = docsView.querySelectorAll('iframe[src*="/tool/"]');
        let hasVisibleTool = false;
        toolFrames.forEach((f) => {
          const page = f.closest('.docs-page');
          if (!page || (!page.hidden && getComputedStyle(page).display !== 'none')) {
            hasVisibleTool = true;
          }
        });
        if (toolStatusBar) toolStatusBar.style.display = hasVisibleTool ? 'flex' : 'none';
        if (hasVisibleTool) {
          group.classList.add('tool-only-mode');
          group.style.display = 'flex';
        } else {
          group.style.display = 'none';
        }
        return;
      }
      if (toolStatusBar) toolStatusBar.style.display = 'none';

      const editorWrapper = document.getElementById('editor-wrapper');
      const editorActive = editorWrapper && editorWrapper.classList.contains('active');
      if (editorActive) {
        group.classList.remove('tool-only-mode');
        group.style.display = 'flex';
      } else {
        group.style.display = 'none';
      }
    };

    const ctxObserver = new MutationObserver(syncToolbarContext);
    ['start-screen', 'docs-view', 'editor-wrapper'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) ctxObserver.observe(el, { attributes: true, childList: true, subtree: id === 'docs-view', attributeFilter: ['class', 'style', 'hidden'] });
    });
    ctxObserver.observe(document.body, { childList: true, subtree: false });
    syncToolbarContext();

    // Auto-scroll active parameter in signature help widget & keep it above soft keyboard
    const sigWidget = document.getElementById('signature-widget');
    if (sigWidget) {
      let sigBusy = false;
      const updateSigBottom = () => {
        if (sigBusy || getComputedStyle(sigWidget).display === 'none') return;
        sigBusy = true;
        try {
          const vv = window.visualViewport;
          const vh = vv ? vv.height : window.innerHeight;
          const kbHeight = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
          const bottomPx = kbHeight > 40 ? (kbHeight + 8) : 78;

          const ed = document.getElementById('code-editor');
          if (ed) {
            const edRect = ed.getBoundingClientRect();
            const lineH = parseFloat(getComputedStyle(ed).lineHeight) || 20;
            const pos = ed.selectionStart || 0;
            const lineIdx = ed.value.slice(0, pos).split('\n').length - 1;
            const cursorY = edRect.top + lineIdx * lineH - ed.scrollTop;
            const sigTopIfBottom = vh - bottomPx - 44;
            if (cursorY + lineH + 8 > sigTopIfBottom) {
              const targetTop = Math.max(36, Math.round(edRect.top + 4)) + 'px';
              if (sigWidget.style.top !== targetTop) sigWidget.style.setProperty('top', targetTop, 'important');
              if (sigWidget.style.bottom !== 'auto') sigWidget.style.setProperty('bottom', 'auto', 'important');
              return;
            }
          }
          const targetBottom = bottomPx + 'px';
          if (sigWidget.style.top !== 'auto') sigWidget.style.setProperty('top', 'auto', 'important');
          if (sigWidget.style.bottom !== targetBottom) sigWidget.style.setProperty('bottom', targetBottom, 'important');
        } finally {
          sigBusy = false;
        }
      };
      const scrollActiveSig = () => {
        if (sigBusy) return;
        updateSigBottom();
        const active = sigWidget.querySelector('.sig-param-active, .active, b, strong');
        if (active && typeof active.scrollIntoView === 'function') {
          active.scrollIntoView({ inline: 'center', block: 'nearest' });
        }
      };
      new MutationObserver(scrollActiveSig).observe(sigWidget, {
        childList: true,
        subtree: true
      });
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', updateSigBottom);
        window.visualViewport.addEventListener('scroll', updateSigBottom);
      }
      updateSigBottom();
    }

    // Keep #autocomplete-widget clear of both the soft keyboard and the typed line,
    // and add bottom scroll breathing room to the editor when keyboard is visible
    const acWidget = document.getElementById('autocomplete-widget');
    let acBusy = false;
    const syncKeyboardViewport = () => {
      if (acBusy) return;
      acBusy = true;
      try {
        const vv = window.visualViewport;
        const vh = vv ? vv.height : window.innerHeight;
        const vw = vv ? vv.width : window.innerWidth;
        const kbOpen = vv ? (window.innerHeight - vv.height - vv.offsetTop) > 40 : false;
        document.body.classList.toggle('android-kb-open', kbOpen);

        if (acWidget && getComputedStyle(acWidget).display !== 'none') {
          const maxH = Math.max(80, Math.min(180, vh - 96)) + 'px';
          if (acWidget.style.maxHeight !== maxH) acWidget.style.maxHeight = maxH;
          const r = acWidget.getBoundingClientRect();
          let top = r.top;
          let left = r.left;
          if (top + r.height > vh - 8) {
            const flippedTop = top - r.height - 26;
            top = flippedTop >= 34 ? flippedTop : Math.max(34, vh - r.height - 8);
            const tStr = Math.round(top) + 'px';
            if (acWidget.style.top !== tStr) acWidget.style.top = tStr;
          }
          if (left + r.width > vw - 8) {
            left = Math.max(8, vw - r.width - 8);
            const lStr = Math.round(left) + 'px';
            if (acWidget.style.left !== lStr) acWidget.style.left = lStr;
          }
        }
      } finally {
        acBusy = false;
      }
    };
    if (acWidget) {
      new MutationObserver(() => requestAnimationFrame(syncKeyboardViewport)).observe(acWidget, {
        childList: true
      });
    }
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncKeyboardViewport);
      window.visualViewport.addEventListener('scroll', syncKeyboardViewport);
    }
    syncKeyboardViewport();

    // Blocking storage permission modal with only 2 buttons: Open Settings & Restart App
    if (window.AndroidHost && typeof window.AndroidHost.hasStoragePermission === 'function' && !window.AndroidHost.hasStoragePermission()) {
      const permOverlay = document.createElement('div');
      permOverlay.id = 'tmg-perm-modal';
      permOverlay.className = 'modal-overlay solid';
      permOverlay.style.zIndex = '20000';
      permOverlay.innerHTML =
        '<div class="modal" style="max-width:340px;">'
        + '<div class="modal-header"><span class="modal-title">Storage Permission Required</span></div>'
        + '<div class="modal-body"><p style="margin:0;color:var(--text-primary);font-size:13px;line-height:1.5;">TMG needs All Files Access to create and open projects in Documents/TMG.</p></div>'
        + '<div class="modal-footer" style="display:flex;gap:8px;justify-content:flex-end;">'
        + '<button type="button" class="modal-btn" id="tmg-perm-restart">Restart App</button>'
        + '<button type="button" class="modal-btn primary" id="tmg-perm-grant">Grant Permission</button>'
        + '</div></div>';
      document.body.appendChild(permOverlay);
      permOverlay.querySelector('#tmg-perm-grant').addEventListener('click', () => {
        if (window.AndroidHost && typeof window.AndroidHost.openStoragePermissionSettings === 'function') {
          window.AndroidHost.openStoragePermissionSettings();
        }
      });
      permOverlay.querySelector('#tmg-perm-restart').addEventListener('click', () => {
        if (window.AndroidHost && typeof window.AndroidHost.restartApp === 'function') {
          window.AndroidHost.restartApp();
        }
      });
    }
  }

  function patchSpotifyWindowOpen() {
    const origOpen = window.open.bind(window);
    window.open = function (url, target, features) {
      if (typeof url === 'string' && (url.includes('spotify-login.html') || url.includes('accounts.spotify.com'))) {
        const fullUrl = new URL(url, window.location.origin).href;
        if (window.AndroidHost && typeof window.AndroidHost.openExternalBrowser === 'function') {
          window.AndroidHost.openExternalBrowser(fullUrl);
          return { closed: false, focus() {}, close() {} };
        }
      }
      return origOpen(url, target, features);
    };
  }

  function setupCustomSelectionMenu() {
    if (document.getElementById('tmg-sel-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'tmg-sel-bar';
    bar.style.display = 'none';

    const addAction = (label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tmg-sel-btn';
      b.textContent = label;
      bindToolButton(b, fn);
      bar.appendChild(b);
    };

    const getEditor = () => document.getElementById('code-editor');

    addAction('Copy', () => {
      const ed = getEditor();
      if (!ed) return;
      const txt = ed.value.slice(ed.selectionStart || 0, ed.selectionEnd || 0);
      if (txt && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => document.execCommand('copy'));
      } else {
        document.execCommand('copy');
      }
      bar.style.display = 'none';
    });

    addAction('Cut', () => {
      const ed = getEditor();
      if (!ed) return;
      const s = ed.selectionStart || 0;
      const e = ed.selectionEnd || 0;
      const txt = ed.value.slice(s, e);
      if (txt) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).catch(() => {});
        }
        ed.value = ed.value.slice(0, s) + ed.value.slice(e);
        ed.selectionStart = ed.selectionEnd = s;
        ed.dispatchEvent(new Event('input', { bubbles: true }));
      }
      bar.style.display = 'none';
    });

    addAction('Paste', () => {
      const ed = getEditor();
      if (!ed) return;
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then((txt) => {
          if (txt) insertEditorText(txt);
        }).catch(() => document.execCommand('paste'));
      } else {
        document.execCommand('paste');
      }
      bar.style.display = 'none';
    });

    addAction('All', () => {
      const ed = getEditor();
      if (!ed) return;
      ed.selectionStart = 0;
      ed.selectionEnd = ed.value.length;
      ed.focus();
    });

    document.body.appendChild(bar);

    const updateBar = () => {
      const ed = getEditor();
      if (!ed || document.activeElement !== ed) {
        bar.style.display = 'none';
        return;
      }
      const s = ed.selectionStart || 0;
      const e = ed.selectionEnd || 0;
      if (e <= s) {
        bar.style.display = 'none';
        return;
      }
      const rect = ed.getBoundingClientRect();
      const top = Math.max(36, rect.top + 6);
      const left = Math.max(8, Math.min(window.innerWidth - 220, rect.left + 12));
      bar.style.top = Math.round(top) + 'px';
      bar.style.left = Math.round(left) + 'px';
      bar.style.display = 'flex';
    };

    document.addEventListener('selectionchange', updateBar);
    document.addEventListener('touchend', () => setTimeout(updateBar, 60));
  }

  function installExportZipMenu() {
    const fileMenu = document.getElementById('dropdown-file');
    if (!fileMenu || document.getElementById('tmg-export-zip-btn')) return;

    const item = document.createElement('div');
    item.id = 'tmg-export-zip-btn';
    item.className = 'dropdown-item';
    item.textContent = 'Export .zip';
    item.addEventListener('click', async () => {
      fileMenu.style.display = 'none';
      const project = window.currentProjectPath;
      if (!project) {
        if (typeof window.showErrorOverlay === 'function') {
          window.showErrorOverlay('Export .zip', 'Open a project first.');
        }
        return;
      }
      try {
        const distPath = project.replace(/[\\/]+$/, '') + '/dist';
        const checkResp = await fetch('/api/path-exists', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paths: [distPath] })
        });
        const checkData = await checkResp.json();
        const exists = Array.isArray(checkData.results) && checkData.results[0] && checkData.results[0].exists;
        if (!exists) {
          const msg = 'No dist folder found. Please build the project first (Run > Build).';
          if (typeof window.showErrorOverlay === 'function') {
            window.showErrorOverlay('Export .zip', msg);
          } else {
            alert(msg);
          }
          return;
        }
      } catch (_) {}
      const projName = (project.split(/[\\/]/).filter(Boolean).pop() || 'project') + '-dist.zip';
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
    patchSpotifyWindowOpen();
    patchPreviewForAndroid();
    installExportZipMenu();
    createFloatingControls();
    setupCustomSelectionMenu();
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
