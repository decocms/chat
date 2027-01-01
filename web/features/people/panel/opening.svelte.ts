/** Opening your DM with a person: one at a time in the panel, so a double click opens it once. */
export function createOpening(
  onopen: () => ((email: string) => Promise<unknown>) | undefined,
) {
  let opening = $state.raw<string | null>(null);
  return {
    /** The person whose DM is opening. */
    get person() {
      return opening;
    },
    async open(email: string) {
      const connect = onopen();
      if (!connect || opening) return;
      opening = email;
      try {
        await connect(email);
      } catch {
        // The DM didn't open: the row stays, and a new click tries again.
      } finally {
        opening = null;
      }
    },
  };
}
export type Opening = ReturnType<typeof createOpening>;
