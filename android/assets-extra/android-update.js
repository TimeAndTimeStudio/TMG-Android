/* TMG Android — In-App GitHub Release Update Checker */
(function () {
  'use strict';

  function showUpdateModal(info, manual) {
    const existing = document.getElementById('tmg-android-update-modal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'tmg-android-update-modal';
    overlay.className = 'modal-overlay solid';

    const hasUpdate = !!info.updateAvailable;
    const title = hasUpdate ? 'Update Available' : 'App Update';
    const bodyHtml = hasUpdate
      ? '<p style="margin-bottom:8px;color:var(--text-primary);font-size:14px;">A new version of <strong>TMG</strong> is available.</p>'
        + '<div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">'
        + 'Current: <strong>v' + escapeHtml(info.currentVersion || '') + '</strong> &rarr; '
        + 'Latest: <strong style="color:var(--accent);">v' + escapeHtml(info.latestVersion || '') + '</strong></div>'
        + (info.releaseNotes
            ? '<pre style="max-height:160px;overflow:auto;padding:8px;background:var(--bg-secondary);border:1px solid var(--border-dark);font-size:12px;white-space:pre-wrap;color:var(--text-primary);">'
              + escapeHtml(info.releaseNotes) + '</pre>'
            : '')
      : '<p style="color:var(--text-primary);font-size:14px;">'
        + (info.error
            ? 'Could not check for updates: ' + escapeHtml(info.error)
            : 'You are using the latest version (<strong>v' + escapeHtml(info.currentVersion || '') + '</strong>).')
        + '</p>';

    const downloadHref = info.downloadUrl || info.releaseUrl || 'https://github.com/TimeAndTimeStudio/TMG-Android/releases/latest';

    overlay.innerHTML =
      '<div class="modal" style="max-width:460px;">'
      + '<div class="modal-header"><span class="modal-title">' + title + '</span><button class="modal-close">&times;</button></div>'
      + '<div class="modal-body">' + bodyHtml + '</div>'
      + '<div class="modal-footer">'
      + '<button class="modal-btn modal-close-btn">Close</button>'
      + (hasUpdate ? '<button type="button" class="modal-btn primary" id="tmg-update-download">Update &amp; Install</button>' : '')
      + '</div></div>';

    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    overlay.querySelector('.modal-close').addEventListener('click', close);
    overlay.querySelector('.modal-close-btn').addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    const dlBtn = overlay.querySelector('#tmg-update-download');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => {
        if (window.AndroidHost && typeof window.AndroidHost.downloadAndInstallApk === 'function') {
          if (typeof window.AndroidHost.canInstallPackages === 'function' && !window.AndroidHost.canInstallPackages()) {
            window.AndroidHost.downloadAndInstallApk(downloadHref);
            return;
          }
          dlBtn.disabled = true;
          dlBtn.textContent = 'Downloading...';
          window.AndroidHost.downloadAndInstallApk(downloadHref);
          setTimeout(() => {
            if (dlBtn.isConnected) {
              dlBtn.disabled = false;
              dlBtn.textContent = 'Update & Install';
            }
          }, 8000);
        } else {
          window.open(downloadHref, '_blank');
        }
      });
    }
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(s) {
    return escapeHtml(s);
  }

  function checkAppUpdate(manual) {
    fetch('/api/app-update/check', { cache: 'no-store' })
      .then(r => r.json())
      .then(info => {
        if (info.updateAvailable || manual) {
          showUpdateModal(info, manual);
        }
      })
      .catch(err => {
        if (manual) {
          showUpdateModal({ error: err && err.message ? err.message : 'Network error' }, true);
        }
      });
  }

  function installMenuEntry() {
    const menu = document.getElementById('dropdown-update');
    if (!menu) return;
    // Remove TME/TSL update items (bundled in APK) and keep only App Update check
    menu.innerHTML = '';
    const item = document.createElement('div');
    item.id = 'tmg-check-app-update';
    item.className = 'dropdown-item';
    item.textContent = 'Check App Update';
    item.addEventListener('click', () => {
      menu.style.display = 'none';
      checkAppUpdate(true);
    });
    menu.appendChild(item);
  }

  window.addEventListener('DOMContentLoaded', () => {
    installMenuEntry();
    setTimeout(() => checkAppUpdate(false), 3000);
  });
})();
