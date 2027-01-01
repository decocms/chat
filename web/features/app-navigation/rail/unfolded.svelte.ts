/** The folders whose quiet rooms are shown in their places (this tab only). */
export function createUnfolded() {
  let open = $state.raw<Readonly<Record<string, boolean>>>({});
  return {
    has: (folder: string) => !!open[folder],
    toggle(folder: string) {
      open = { ...open, [folder]: !open[folder] };
    },
  };
}
export type Unfolded = ReturnType<typeof createUnfolded>;
