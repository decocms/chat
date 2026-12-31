/** The composer's held microphone (VoiceBar): it follows the finger, and its ring follows the voice (`holdLevel`). Only the custom
 *  properties in scripts/style-policy.ts VOICE_HOLD_PROPERTIES are written; the Tailwind classes read them. A Svelte
 *  action: `x` and `y` are the finger's offset in px (0 or less). */
export function holdStyle(node: HTMLElement, value: { x: number; y: number }) {
  const apply = ({ x, y }: typeof value) => {
    node.style.setProperty("--hold-x", `${x.toFixed(1)}px`);
    node.style.setProperty("--hold-y", `${y.toFixed(1)}px`);
    node.style.setProperty("--hold-rest", Math.max(0, 1 + x / 110).toFixed(3));
  };
  apply(value);
  return { update: apply };
}
/** The ring's size, from the voice (0 to 1). It changes at each frame, so it does not go through the component. */
export function holdLevel(node: HTMLElement, level: number) {
  node.style.setProperty("--hold-level", (1.05 + level * 0.5).toFixed(3));
}
