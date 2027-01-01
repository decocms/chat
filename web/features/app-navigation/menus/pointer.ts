/** A zero-size box at a point of the screen: what a menu opened at the pointer hangs from. */
export const atPointer = ({ x, y }: { x: number; y: number }) => ({
  getBoundingClientRect: (): DOMRect => {
    const box = { x, y, width: 0, height: 0 };
    return {
      ...box,
      top: y,
      left: x,
      right: x,
      bottom: y,
      toJSON: () => box,
    };
  },
});
