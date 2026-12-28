/** The composer's held microphone (VoiceBar): it follows the finger, and its ring follows the voice. Only the custom
 *  properties in scripts/style-policy.ts VOICE_HOLD_PROPERTIES are written; the Tailwind classes read them. A Svelte
 *  action: `x` and `y` are the finger's offset in px (0 or less), `level` is the voice from 0 to 1. */
export function holdStyle(
  node: HTMLElement,
  value: { x: number; y: number; level: number },
) {
  const apply = ({ x, y, level }: typeof value) => {
    node.style.setProperty("--hold-x", `${x.toFixed(1)}px`);
    node.style.setProperty("--hold-y", `${y.toFixed(1)}px`);
    node.style.setProperty("--hold-level", (1.05 + level * 0.4).toFixed(3));
    node.style.setProperty("--hold-rest", Math.max(0, 1 + x / 110).toFixed(3));
  };
  apply(value);
  return { update: apply };
}
