// The order of two CLI versions: the hub replaces only an older hub (cli/deco-chat.ts ensureHub). Before, any other
// version was replaced, so a listen of 1.10.4 and a runner of 1.10.5 killed each other's hub (Dec 2026).

/** a < b, for x.y.z versions. A missing or odd version is older. */
export function olderVersion(a: string | undefined, b: string): boolean {
  if (!a || !/^\d+\.\d+\.\d+/.test(a)) return true;
  const n = (v: string) => v.split(".").map((x) => Number.parseInt(x, 10) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}
