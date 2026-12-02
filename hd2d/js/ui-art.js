/* HD-2D presentation assets. Existing ASSETS entries supply all fallbacks. */
/* global ASSETS */
const root = new URL('../../assets/hd2d/ui/v431/', import.meta.url);
const mobile = '(max-width: 1000px), (pointer: coarse)';
let theme = {};

export async function loadUIArt() {
  try {
    const response = await fetch(new URL('theme.json?v=' + encodeURIComponent(window.HD2D_BUILD), root));
    if (response.ok) {
      const data = await response.json();
      if (data && typeof data === 'object' && !Array.isArray(data)) theme = data;
    }
  } catch (error) {
    console.warn('HD-2D UI art unavailable', error);
  }
  document.body.classList.toggle('ui-art', Object.keys(theme).length > 0);
}

export const jobArt = id => theme[id];

const pathFor = file => file ? new URL(file, root).href : '';
const state = awake => awake ? 't' : 'n';

export function paintImage(img, src, fallback = '') {
  if (!img) return;
  const wanted = src || fallback;
  // Reapplying the same art after a resize must not retry a failed request.
  if (img.dataset.source === wanted) return;
  img.dataset.source = wanted;
  img.onerror = () => {
    if (fallback && img.getAttribute('src') !== fallback) { img.src = fallback; return; }
    img.onerror = null;
    img.removeAttribute('src'); img.hidden = true;
  };
  img.hidden = !wanted;
  if (wanted) img.src = wanted;
  else img.removeAttribute('src');
}

export function paintJobImage(img, job, kind, awake = false) {
  const file = theme[job.id]?.[kind]?.[state(awake)];
  const fallback = kind === 'art' ? job.art : job.portraits[Number(awake)];
  const url = pathFor(file);
  const versioned = url && job.id === 'hanma' ? url + '?v=' + encodeURIComponent(window.HD2D_BUILD) : url;
  paintImage(img, versioned, ASSETS.url(fallback));
}

export function paintSkill(img, id, key, awake, fallback) {
  paintImage(img, pathFor(theme[id]?.skills?.[state(awake)]?.[key.toLowerCase()]), ASSETS.url(fallback));
}

export function paintBackdrop(img, id) {
  const entry = theme[id];
  const file = matchMedia(mobile).matches ? entry?.mobileBackground : entry?.background;
  paintImage(img, pathFor(file));
}

// v4.4.3 line icons; menu names without one keep the v4.3.1 artwork.
const LINE_ICONS = new Set(['achievement', 'back', 'bag', 'close', 'equipment', 'forge', 'quest', 'settings', 'skills']);
const menuIcon = name => LINE_ICONS.has(name) && document.body.classList.contains('ui-v443')
  ? new URL('../v443/icons/' + name + '.svg', root).href : pathFor('menu/' + name + '.svg');

export function paintMenu(scope) {
  if (!theme.hanma) return;
  for (const el of scope.querySelectorAll('[data-art-menu]')) {
    if (el.querySelector('.menuArt')) continue;
    const image = document.createElement('img');
    image.className = 'menuArt';
    image.alt = '';
    paintImage(image, menuIcon(el.dataset.artMenu));
    el.prepend(image);
  }
}
