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
 * Rules:
 *  - Every new video (new source) gets the chosen speed.
 *  - Shortly after playback starts, the speed is guarded and any reset by the
 *    player is reverted.
 *  - If the user changes the speed while watching (click, tap, key), the
 *    add-on leaves it alone for that video.
 */

const ALLOWED = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const GRACE_MS = 1500;        // how long after playback starts we revert player resets
const INPUT_WINDOW_MS = 1500; // a speed change within this time after user input counts as the user's
const MAX_TRIES = 30;         // safety limit against a tug-of-war with the player

let desired = null;   // null = setting not loaded yet
let lastInput = 0;

const states = new WeakMap(); // video -> { src, user, tries, armedAt }

function getState(v) {
  const src = v.currentSrc || v.src || '';
  let s = states.get(v);
  if (!s || s.src !== src) {
    s = { src, user: false, tries: 0, armedAt: 0 };
    states.set(v, s);
  }
  return s;
}

function differs(v) {
  return Math.abs(v.playbackRate - desired) > 0.001;
}

function setRate(v) {
  // Prefer YouTube's player API so its own menu shows the correct speed too.
  // If that is not available, set the video element directly.
  try {
    const player = v.closest('#movie_player, .html5-video-player');
    const api = player && player.wrappedJSObject;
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

function onMedia(e) {
  const v = e.target;
  if (!(v instanceof HTMLVideoElement) || desired === null) return;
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

function applyToAll(resetUser) {
  for (const v of document.querySelectorAll('video')) {
    if (resetUser) {
      const s = getState(v);
      s.user = false;
      s.tries = 0;
    }
    enforce(v);
  }
}

function normalize(value) {
  const n = Number(value);
  return ALLOWED.includes(n) ? n : 1;
}

browser.storage.local.get('rate').then(({ rate }) => {
  desired = normalize(rate);
  applyToAll(false);
});

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.rate) return;
  desired = normalize(changes.rate.newValue);
  applyToAll(true); // a new choice in the popup applies right away, even to the current video
});
