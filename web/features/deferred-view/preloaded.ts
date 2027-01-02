// Views whose code the page loaded before the app's first frame (web/main.ts: the home's, when the account's copy is
// saved). A deferred module starts ready with one of them (module.ts `ready`), so the first frame draws the view and
// not its loading state.
const loaded = new Map<string, unknown>();
export const preloadedViews = {
  set(name: "home" | "homeInbox", view: unknown) {
    loaded.set(name, view);
  },
  get<T>(name: "home" | "homeInbox"): T | undefined {
    return loaded.get(name) as T | undefined;
  },
};
