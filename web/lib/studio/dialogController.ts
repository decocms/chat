const active = new Set<() => void>();

/** An open dialog's way to close it, until the function it returns runs. Nothing reads the set today: the last reader
 *  ("close every dialog before a route change") had no caller left. */
export function registerDialog(close: () => void): () => void {
  active.add(close);
  return () => {
    active.delete(close);
  };
}
