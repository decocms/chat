/** How often an effect and a `$derived` run that follow a value and do not use it (scripts/svelte-modules.test.ts). */
export function createFollowers() {
  let value = $state.raw(0),
    effects = 0,
    computed = 0;
  const seen = $derived.by(() => {
    void value;
    return ++computed;
  });
  const stop = $effect.root(() => {
    $effect(() => {
      void value;
      effects++;
    });
  });
  return {
    stop,
    change: () => void value++,
    counts: () => ({ effects, computed: seen }),
  };
}
