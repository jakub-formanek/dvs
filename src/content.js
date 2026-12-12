'use strict';

/*
 * Default Video Speed – content script for www.youtube.com and m.youtube.com
 *
 * YouTube is a single-page app: the page does not reload between videos, the
 * <video> element is reused, and the player resets the speed on its own when
 * a new video (or an ad) starts. So instead of watching the page, we listen to
 * events of the video element itself (in the capture phase, because media
 * events do not bubble).
 *
 * Speed rules:
 *  - Every new video (new source) gets the chosen speed.
 *  - Shortly after playback starts, the speed is guarded and any reset by the
 *    player is reverted.
 *  - If the user changes the speed while watching (click, tap, key), the
 *    add-on leaves it alone for that video.
 *
 * Quality rules (optional, off by default):
 *  - The browser knows nothing about YouTube's resolutions (the stream is
 *    adaptive), so quality can only be set through YouTube's player API.
 *  - Every new video gets the lowest, medium (480p or the closest lower) or
 *    highest available quality. Paid-only formats are skipped.
 *  - The quality is set once per video (with a few retries while the player
 *    loads); a manual change from the player menu is then left alone.
 */

const ALLOWED_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const GRACE_MS = 1500;        // how long after playback starts we revert player resets
const INPUT_WINDOW_MS = 1500; // a speed change within this time after user input counts as the user's
const MAX_TRIES = 30;         // safety limit against a tug-of-war with the player

const ALLOWED_QUALITIES = ['low', 'medium', 'high'];
const QUALITY_HEIGHT = {
  tiny: 144, small: 240, medium: 360, large: 480,
  hd720: 720, hd1080: 1080, hd1440: 1440, hd2160: 2160, hd2880: 2880, highres: 4320
};
const MEDIUM_HEIGHT = 480;    // "medium" = 480p, or the closest lower quality
const QUALITY_RETRY_MS = 500; // the player fills in its quality list shortly after loading
const QUALITY_MAX_TRIES = 12;

let desired = null;        // playback rate; null = setting not loaded yet
let desiredQuality = null; // 'low' | 'medium' | 'high' | null (= leave it to YouTube)
let lastInput = 0;

const states = new WeakMap();        // video -> speed state
const qualityStates = new WeakMap(); // video -> quality state

/* ---------- shared helpers ---------- */

function sourceOf(v) {
  return v.currentSrc || v.src || '';
}

// Per-video state that starts over whenever the video gets a new source.
function stateFor(map, v, init) {
  const src = sourceOf(v);
  let s = map.get(v);
  if (!s || s.src !== src) {
    s = Object.assign({ src }, init());
    map.set(v, s);
  }
  return s;
}

// YouTube's own player object (page context), if the video is inside one.
function playerApi(v) {
  try {
    const player = v.closest('#movie_player, .html5-video-player');
    return (player && player.wrappedJSObject) || null;
  } catch (e) {
    return null;
  }
}

/* ---------- speed ---------- */

function getState(v) {
  return stateFor(states, v, () => ({ user: false, tries: 0, armedAt: 0 }));
}

function differs(v) {
  return Math.abs(v.playbackRate - desired) > 0.001;
}

function setRate(v) {
  // Prefer YouTube's player API so its own menu shows the correct speed too.
  // If that is not available, set the video element directly.
  try {
    const api = playerApi(v);
    if (api && typeof api.setPlaybackRate === 'function') {
      api.setPlaybackRate(desired);
    }
  } catch (e) { /* ignore, fall back to the element */ }
  if (differs(v)) v.playbackRate = desired;
}

function enforce(v) {
  if (desired === null) return;
  const s = getState(v);
  if (s.user || s.tries >= MAX_TRIES || !differs(v)) return;
  s.tries++;
  setRate(v);
}

/* ---------- quality ---------- */

function getQualityState(v) {
  return stateFor(qualityStates, v, () => ({ done: false, tries: 0, timer: 0 }));
}

// Playable quality labels of the current video, sorted from lowest to highest.
function availableQualities(api) {
  const found = [];
  try {
    if (typeof api.getAvailableQualityData === 'function') {
      const data = api.getAvailableQualityData() || [];
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        // isPlayable === false marks formats that need a paid subscription
        if (d && d.isPlayable !== false && QUALITY_HEIGHT[d.quality]) found.push(String(d.quality));
      }
    }
  } catch (e) { /* fall back to the plain list */ }

  if (!found.length) {
    try {
      const levels = api.getAvailableQualityLevels() || [];
      for (let i = 0; i < levels.length; i++) {
        if (QUALITY_HEIGHT[levels[i]]) found.push(String(levels[i]));
      }
    } catch (e) { /* no quality list */ }
  }

  return [...new Set(found)].sort((a, b) => QUALITY_HEIGHT[a] - QUALITY_HEIGHT[b]);
}

function pickQuality(list) {
  if (!list.length) return null;
  if (desiredQuality === 'low') return list[0];
  if (desiredQuality === 'high') return list[list.length - 1];
  const notAbove = list.filter((q) => QUALITY_HEIGHT[q] <= MEDIUM_HEIGHT);
  return notAbove.length ? notAbove[notAbove.length - 1] : list[0];
}

function retryQuality(v, s) {
  if (s.timer || s.tries >= QUALITY_MAX_TRIES) return;
  s.timer = setTimeout(() => {
    s.timer = 0;
    applyQuality(v);
  }, QUALITY_RETRY_MS);
}

function applyQuality(v) {
  if (!desiredQuality) return;
  const s = getQualityState(v);
  if (s.done || s.tries >= QUALITY_MAX_TRIES) return;
  const api = playerApi(v);
  if (!api) return;
  s.tries++;

  const target = pickQuality(availableQualities(api));
  if (!target) {
    retryQuality(v, s); // quality list not ready yet
    return;
  }

  try {
    if (typeof api.setPlaybackQualityRange === 'function') api.setPlaybackQualityRange(target, target);
    if (typeof api.setPlaybackQuality === 'function') api.setPlaybackQuality(target);
  } catch (e) { /* ignore */ }

  let current = null;
  try { current = api.getPlaybackQuality(); } catch (e) { /* ignore */ }
  if (current === target) {
    s.done = true; // from now on, a manual change from the player menu is kept
  } else {
    retryQuality(v, s); // the switch is asynchronous; check again shortly
  }
}

/* ---------- events ---------- */

function onMedia(e) {
  const v = e.target;
  if (!(v instanceof HTMLVideoElement)) return;

  if (e.type === 'loadedmetadata' || e.type === 'playing') applyQuality(v);

  if (desired === null) return;
  const s = getState(v);

  if (e.type === 'playing' && !s.armedAt) {
    s.armedAt = Date.now() + GRACE_MS;
  }

  if (e.type === 'ratechange' && differs(v)) {
    const armed = s.armedAt && Date.now() > s.armedAt;
    if (armed && Date.now() - lastInput < INPUT_WINDOW_MS) {
      s.user = true; // changed by the user – respect it
      return;
    }
  }

  enforce(v);
}

for (const type of ['loadedmetadata', 'loadeddata', 'playing', 'ratechange']) {
  document.addEventListener(type, onMedia, true);
}
for (const type of ['pointerdown', 'keydown']) {
  window.addEventListener(type, () => { lastInput = Date.now(); }, true);
}

/* ---------- settings ---------- */

function applySpeedToAll(resetUser) {
  for (const v of document.querySelectorAll('video')) {
    if (resetUser) {
      const s = getState(v);
      s.user = false;
      s.tries = 0;
    }
    enforce(v);
  }
}

function applyQualityToAll(reset) {
  for (const v of document.querySelectorAll('video')) {
    if (reset) {
      const s = getQualityState(v);
      s.done = false;
      s.tries = 0;
    }
    applyQuality(v);
  }
}

function normalizeRate(value) {
  const n = Number(value);
  return ALLOWED_RATES.includes(n) ? n : 1;
}

function normalizeQuality(value) {
  return ALLOWED_QUALITIES.includes(value) ? value : null;
}

browser.storage.local.get(['rate', 'quality']).then(({ rate, quality }) => {
  desired = normalizeRate(rate);
  desiredQuality = normalizeQuality(quality);
  applySpeedToAll(false);
  applyQualityToAll(false);
});

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  // A new choice in the popup applies right away, even to the current video.
  if (changes.rate) {
    desired = normalizeRate(changes.rate.newValue);
    applySpeedToAll(true);
  }
  if (changes.quality) {
    desiredQuality = normalizeQuality(changes.quality.newValue);
    applyQualityToAll(true);
  }
});
