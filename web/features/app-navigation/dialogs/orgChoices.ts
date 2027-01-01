import { homeText, type HomeLanguage } from "../../home/copy";

/** The list's value for a room of no organization: a select has no empty value. */
export const NO_ORG = "none";

/** The choices of "Organização" in "Nova sala": none first, then your deco organizations. */
export const orgChoices = (
  orgs: readonly { id: string; name: string }[],
  lang: HomeLanguage,
) => [
  { value: NO_ORG, label: homeText(lang, "roomOrgNone") },
  ...orgs.map((org) => ({ value: org.id, label: org.name })),
];
