import type { SearchWords } from "./hits";

/** Who the search can pick: you first, then the others by name. */
export const pickablePeople = (
  members: readonly string[],
  me: string,
  name: SearchWords["name"],
) =>
  members
    .map((email) => ({ email, name: name(email) || email }))
    .sort((a, b) =>
      a.email === me ? -1 : b.email === me ? 1 : a.name.localeCompare(b.name),
    );

export const firstName = (email: string, name: SearchWords["name"]) =>
  (name(email) || email).split(/\s+/)[0]!;

export const takeOutText = (vb: Pick<SearchWords, "t">, name: string) =>
  vb.t("Tirar {name} da busca", { name });
