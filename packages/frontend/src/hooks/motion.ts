export const CHART_ANIMATION_MS = 900;
export const COUNT_UP_MS = 700;

let printing = false;

// Registered at import, so it runs before any component's own beforeprint handler.
window.addEventListener('beforeprint', () => {
  printing = true;
});
window.addEventListener('afterprint', () => {
  printing = false;
});

/** False under reduced motion, and while printing, where a running animation prints half-drawn. */
export function animationsEnabled(): boolean {
  return !printing && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
