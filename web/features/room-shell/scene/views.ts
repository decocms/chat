import { createDeferredModule } from "../../deferred-view/module";

/** The views whose code loads when one is asked for: a pane's, and the file viewer's. */
export function createRoomViews(current: () => boolean) {
  const options = { current };
  const views = {
    files: createDeferredModule(
      () => import("../../files/Files.svelte").then((module) => module.default),
      options,
    ),
    decisions: createDeferredModule(
      () =>
        import("../../decisions/Decisions.svelte").then(
          (module) => module.default,
        ),
      options,
    ),
    reminders: createDeferredModule(
      () =>
        import("../../reminders/Reminders.svelte").then(
          (module) => module.default,
        ),
      options,
    ),
    apps: createDeferredModule(
      () =>
        import("../../apps/AppsPanel.svelte").then((module) => module.default),
      options,
    ),
    side: createDeferredModule(
      () =>
        import("../../file-viewer/SideFilePanel.svelte").then(
          (module) => module.default,
        ),
      options,
    ),
    viewer: createDeferredModule(
      () =>
        import("../../file-viewer/FileViewer.svelte").then(
          (module) => module.default,
        ),
      options,
    ),
  };
  return {
    ...views,
    dispose() {
      for (const view of Object.values(views)) view.dispose();
    },
  };
}
