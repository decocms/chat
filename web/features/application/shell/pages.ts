import { createDeferredModule } from "../../deferred-view/module";
import { preloadedViews } from "../../deferred-view/preloaded";

/** The code of the frame's pages, each asked for when its page opens. */
export function createPages(current: () => boolean) {
  const pages = {
    home: createDeferredModule(
      () =>
        import("../../home/HomePanel.svelte").then((module) => module.default),
      { current, ready: preloadedViews.get("home") },
    ),
    archived: createDeferredModule(
      () =>
        import("../../home/ArchivedPanel.svelte").then(
          (module) => module.default,
        ),
      { current },
    ),
    settings: createDeferredModule(
      () =>
        import("../../account/AccountSettings.svelte").then(
          (module) => module.default,
        ),
      { current },
    ),
    homeInbox: createDeferredModule(
      () => import("../HomeInbox.svelte").then((module) => module.default),
      { current, ready: preloadedViews.get("homeInbox") },
    ),
  };
  return {
    ...pages,
    dispose() {
      pages.home.dispose();
      pages.archived.dispose();
      pages.settings.dispose();
      pages.homeInbox.dispose();
    },
  };
}
export type ShellPages = ReturnType<typeof createPages>;
