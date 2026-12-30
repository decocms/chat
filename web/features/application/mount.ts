import { mount, unmount } from "svelte";
import Application from "./Application.svelte";

import { applicationShellVersion } from "./version";
import { reloadForNewBuild } from "../deferred-view/staleBuild";
import {
  browserWarmEnv,
  lazyChunkUrls,
  warmLazyChunks,
} from "../deferred-view/warmChunks";
import { clientClock } from "../../lib/client/clock";
import { startAnalytics } from "../analytics/client";
import { markBoot, startRum } from "../rum/browser";
export { applicationShellVersion } from "./version";

/** The single Svelte root; domain views are composed inside the component. */
export function mountApplication(
  target: HTMLElement,
  doc: Document = document,
) {
  const view = doc.defaultView;
  // Browser RUM first, so an error while the app mounts is seen (web/features/rum/).
  if (view) {
    startRum(view);
    startAnalytics(view);
  }
  const instance = mount(Application, {
    target,
    props: { document: doc, shellVersion: applicationShellVersion(doc) },
  });
  // The app's first frame after its first render: the boot mark "app".
  view?.requestAnimationFrame(() => markBoot("app"));
  // Any lazy chunk (not only createDeferredModule's) from an older deploy: Vite reports it here. Reload once
  // (staleBuild); preventDefault keeps Vite from throwing while the page goes away.
  const onPreloadError = (event: Event) => {
    if (reloadForNewBuild()) event.preventDefault();
  };
  view?.addEventListener("vite:preloadError", onPreloadError);
  // The lazy chunks of this build go to the HTTP cache, so a deploy while the tab is open does not need that reload.
  const stopWarm = view
    ? warmLazyChunks(lazyChunkUrls(doc), browserWarmEnv(view, clientClock))
    : () => {};
  let active = true;
  return {
    destroy() {
      if (!active) return;
      active = false;
      view?.removeEventListener("vite:preloadError", onPreloadError);
      stopWarm();
      return unmount(instance);
    },
  };
}
