/** A live picture in a `<video>` (a Svelte action): a camera or a screen has no address. */
export function stream(node: HTMLVideoElement, value: MediaStream | null) {
  node.srcObject = value;
  return {
    update(next: MediaStream | null) {
      node.srcObject = next;
    },
  };
}
