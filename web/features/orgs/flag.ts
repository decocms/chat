// The orgs preview flag (Rafael's UX, `?preview=orgs`, the same query param that his board reads in web/main.ts). The
// deco organizations UI of the app (the orgs in "Salas da empresa", the org picker in "Nova sala", "Aberta para
// membros da <org>" in People and the invite dialog, and "Entrar de novo") shows only with it. Without it the app
// looks as it did before organizations. Read once, when the page loads: navigating inside the app keeps it.

/** True when the query asks for the orgs preview. */
export const orgsPreviewIn = (search: string) =>
  new URLSearchParams(search).get("preview") === "orgs";

/** This page was loaded with `?preview=orgs`. */
export const ORGS_PREVIEW =
  typeof location !== "undefined" && orgsPreviewIn(location.search);
