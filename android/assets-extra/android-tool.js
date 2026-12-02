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

  function boot() {
    initCollapsibleSections();
    initCollapsiblePixelSize();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
