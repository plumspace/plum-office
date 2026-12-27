'use strict';
(() => {
  const movie = document.querySelector('video');
  const buttons = Array.from(document.querySelectorAll('button[data-at]'));
  function refresh() {
    const scene = buttons.findLast((button) => Number(button.dataset.at) <= movie.currentTime);
    for (const button of buttons) {
      if (scene === button) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener('click', () => {
      movie.currentTime = Number(button.dataset.at);
      refresh();
      const bounds = movie.getBoundingClientRect();
      if (bounds.bottom < bounds.height / 2 || bounds.top < -60) movie.scrollIntoView({ block: 'center' });
      movie.play().catch(() => movie.focus());
    });
  }
  movie.addEventListener('timeupdate', refresh);
  movie.addEventListener('seeked', refresh);
  refresh();
})();
