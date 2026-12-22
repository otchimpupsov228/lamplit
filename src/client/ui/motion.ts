/** True if the person asked their device for less movement on screen. */
export const lessMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays a CSS animation class again from the start. */
export function replay(node: HTMLElement, className: string): void {
  node.classList.remove(className);
  void node.offsetWidth; // makes the browser notice the class was gone
  node.classList.add(className);
}

/** Counts up to a number once. Screen readers should get the final value from somewhere else. */
export function countUp(node: HTMLElement, to: number, duration = 900): void {
  node.textContent = String(to);
  if (lessMotion() || document.hidden || to === 0) return;
  const start = performance.now();
  const step = (time: number) => {
    const t = Math.min(Math.max((time - start) / duration, 0), 1);
    node.textContent = String(Math.round(to * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
