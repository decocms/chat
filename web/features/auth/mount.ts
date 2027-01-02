import { mount } from "svelte";
import { AuthPageMetadata } from "../../../shared/authPage";
import AuthRoot from "./AuthRoot.svelte";
function readAuthPageMetadata(
  document: Document,
  lang: AuthPageMetadata["lang"],
) {
  const consentFailure = document.querySelector(
    'meta[name="vb-consent-failure"]',
  );
  const parsed = AuthPageMetadata.safeParse({
    ...(document.querySelector('meta[name="vb-connection-failure"]')
      ? {
          connectionFailure: document
            .querySelector('meta[name="vb-connection-failure"]')
            ?.getAttribute("content"),
        }
      : {}),
    ...(consentFailure
      ? { consentFailure: consentFailure.getAttribute("content") === "1" }
      : {}),
    page: document
      .querySelector('meta[name="vb-page"]')
      ?.getAttribute("content"),
    lang,
    autoAccess:
      document
        .querySelector('meta[name="vb-auto-access"]')
        ?.getAttribute("content") === "1",
  });
  return parsed.success ? parsed.data : null;
}
/** Restore only a validated explicit preference; browser storage may be disabled. */
function restoreAuthTheme(
  document: Document,
  storage?: Pick<Storage, "getItem">,
) {
  try {
    const theme = (storage ?? document.defaultView?.localStorage)?.getItem(
      "vb.theme",
    );
    if (theme === "light" || theme === "dark")
      document.documentElement.dataset.theme = theme;
  } catch {
    /* System theme remains usable when storage is unavailable. */
  }
}
export function mountAuthPage(
  target: Element,
  document: Document,
  lang: AuthPageMetadata["lang"],
) {
  restoreAuthTheme(document);
  return mount(AuthRoot, {
    target,
    props: { metadata: readAuthPageMetadata(document, lang) },
  });
}
