// Views whose code the page loaded before the app's first frame (web/main.ts: the home's, when the account's copy is
// saved, and the room's, when the page opens with one). A deferred module starts ready with one of them (module.ts `ready`), so the first frame draws the view and
// not its loading state.
type PreloadedView = "home" | "homeInbox" | "room";
const loaded = new Map<PreloadedView, unknown>();
export const preloadedViews = {
  set(name: PreloadedView, view: unknown) {
    loaded.set(name, view);
  },
  get<T>(name: PreloadedView): T | undefined {
    return loaded.get(name) as T | undefined;
  },
};
