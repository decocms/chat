import { mount } from "svelte";
import { resolveApplicationLanguage } from "../application/copy";
import OrgsPreview from "./OrgsPreview.svelte";

/** `?preview=orgs` (web/main.ts): the orgs board with fixture data, in place of the app. Studio's origin is
 *  production's: the preview links out to it for "Gerenciar no Studio". */
export function mountOrgsPreview(target: HTMLElement, doc: Document) {
  return mount(OrgsPreview, {
    target,
    props: {
      lang: resolveApplicationLanguage(doc.cookie, navigator.language),
      studioOrigin: "https://studio.decocms.com",
    },
  });
}
