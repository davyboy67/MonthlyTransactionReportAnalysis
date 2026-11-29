/**
 * Marks the pressed button with `data-pressed` so base.css can play a short
 * ring around it. One document listener covers every button, present and future.
 */
export function installPressFeedback(): void {
  document.addEventListener('pointerdown', event => {
    const button = (event.target as Element | null)?.closest('button');
    if (!button || button.disabled) return;
    button.removeAttribute('data-pressed');
    // Forces a reflow so a second quick press restarts the animation.
    void button.offsetWidth;
    button.setAttribute('data-pressed', '');
  });

  document.addEventListener('animationend', event => {
    if (event.animationName === 'press-ring') {
      (event.target as Element).removeAttribute('data-pressed');
    }
  });
}
