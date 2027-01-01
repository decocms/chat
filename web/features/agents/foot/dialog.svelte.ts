/** The agent dialog of "Seus agents": it adds an agent, or edits one. `showMine` opens or closes the sheet with your
 *  agents: the dialog takes its place. `inSheet`: the list is only there, so a new agent opens it. */
export function createAgentDialog(
  showMine: (open: boolean) => void,
  inSheet: () => boolean,
) {
  let open = $state.raw(false),
    editing = $state.raw<string | null>(null),
    fresh = $state.raw<string | null>(null);
  function show(id: string | null) {
    editing = id;
    showMine(false);
    open = true;
  }
  return {
    get open() {
      return open;
    },
    set open(value) {
      open = value;
    },
    /** The agent whose pencil opened the dialog, or null (add). */
    get editing() {
      return editing;
    },
    /** The agent just added: it grows into the list. Its status line says how it opens. */
    get fresh() {
      return fresh;
    },
    add: () => show(null),
    edit: (id: string) => show(id),
    added(name: string) {
      fresh = name;
      // Not over the editor of another agent, opened while this one was still on its way.
      if (inSheet() && !open) showMine(true);
    },
  };
}
