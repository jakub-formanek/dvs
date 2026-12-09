'use strict';

// The standard speeds offered by YouTube's player.
const RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const box = document.getElementById('rates');

function label(rate) {
  return rate === 1 ? 'Normal' : rate + '×';
}

function render(current) {
  box.textContent = '';
  for (const rate of RATES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(rate === current));
    b.textContent = label(rate);
    b.addEventListener('click', () => {
      browser.storage.local.set({ rate });
      render(rate);
    });
    box.appendChild(b);
  }
}

browser.storage.local.get('rate').then(({ rate }) => {
  render(RATES.includes(rate) ? rate : 1);
});
