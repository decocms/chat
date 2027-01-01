import type { AccessContext, ConsentContext } from "../../../shared/schemas";
import { authText, type AuthLanguage } from "./copy";
import type { ConsentView } from "./session";

/** The access page's title: the room's name as soon as the server says it. */
export const accessTitle = (
  lang: AuthLanguage,
  context: AccessContext | null,
) =>
  context?.state === "missing"
    ? authText(lang, "missing")
    : (context?.title ?? authText(lang, "access"));

export const signedText = (lang: AuthLanguage, context: AccessContext) =>
  authText(lang, "signed", { email: context.email ?? "" });

export const invitedText = (lang: AuthLanguage, context: AccessContext) =>
  authText(lang, "invited", { who: context.inviter ?? "" });

/** The line for an AI agent that reads the page: where the instructions are, and this room's address. */
export const agentText = (lang: AuthLanguage, origin: string, url: string) =>
  authText(lang, "agent", { origin, url });

/** The consent page waits for its first answer. Before it (no context, no error yet) the page is loading: it showed
 *  the error title and alert for an instant, until the mount's load started ("Couldn't connect this app" flashed on
 *  every sign-in). */
export const consentPending = (view: ConsentView) =>
  view.loading || (!view.context && !view.error);

export const consentTitle = (lang: AuthLanguage, view: ConsentView) =>
  view.context
    ? authText(lang, "connect", { name: view.context.client_name })
    : consentPending(view)
      ? authText(lang, "loading")
      : authText(lang, "consentError");

export const signedAsText = (lang: AuthLanguage, context: ConsentContext) =>
  authText(lang, "as", { email: context.email });

export const publisherText = (lang: AuthLanguage, context: ConsentContext) =>
  context.client_domain
    ? authText(lang, "publisher", { domain: context.client_domain })
    : authText(lang, "unverified");

export const goesText = (lang: AuthLanguage, context: ConsentContext) =>
  authText(lang, "goes", { host: context.redirect_host });
