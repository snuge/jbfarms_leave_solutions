// Port of js/motion.js — entrance stagger constants, Today-button pulse helper.
// Backdrop parallax is wired by the App shell effect.
export const CARD_FADE_MS = 220;
export const CARD_START_MS = 200;
export const CARD_STAGGER_MS = 40;
export const CARD_STAGGER_MAX = 8;

export function pulseDay(selected: string): void {
  setTimeout(() => {
    const el = document.querySelector('[data-day="' + selected + '"]');
    if (el) {
      el.classList.add('pulse');
      setTimeout(() => el.classList.remove('pulse'), 1200);
    }
  }, 80);
}
