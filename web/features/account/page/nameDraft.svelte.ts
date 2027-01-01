import type { MeResult } from "../../../../shared/schemas";

/** The name as you write it. A new name from the server replaces it only when you changed nothing. */
export function createNameDraft(me: () => MeResult | null) {
  let name = $state.raw(""),
    account = "",
    saved = $state.raw("");
  $effect(() => {
    const now = me();
    if (now?.email !== account) {
      account = now?.email ?? "";
      name = saved = now?.name ?? "";
    } else if (now && now.name !== saved) {
      if (name === saved) name = now.name ?? "";
      saved = now.name ?? "";
    }
  });
  return {
    get name() {
      return name;
    },
    write(value: string) {
      name = value;
    },
    get changed() {
      return name !== saved;
    },
  };
}
export type NameDraft = ReturnType<typeof createNameDraft>;
