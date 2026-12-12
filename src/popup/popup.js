'use strict';

// The standard speeds offered by YouTube's player.
const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

// Quality choices; no choice (null) means YouTube decides on its own.
const QUALITIES = [
  { value: 'low', label: 'Lowest' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'Highest' }
];

const rateBox = document.getElementById('rates');
const qualityBox = document.getElementById('qualities');

function button(text, checked, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-checked', String(checked));
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

function renderRates(current) {
  rateBox.textContent = '';
  for (const rate of RATES) {
    rateBox.appendChild(button(rate === 1 ? 'Normal' : rate + '×', rate === current, () => {
      browser.storage.local.set({ rate });
      renderRates(rate);
    }));
  }
}

function renderQualities(current) {
  qualityBox.textContent = '';
  for (const q of QUALITIES) {
    qualityBox.appendChild(button(q.label, q.value === current, () => {
      if (q.value === current) {
        // Tapping the selected option again turns quality control off.
        browser.storage.local.remove('quality');
        renderQualities(null);
      } else {
        browser.storage.local.set({ quality: q.value });
        renderQualities(q.value);
      }
    }));
  }
}

browser.storage.local.get(['rate', 'quality']).then(({ rate, quality }) => {
  renderRates(RATES.includes(rate) ? rate : 1);
  renderQualities(QUALITIES.some((q) => q.value === quality) ? quality : null);
});
