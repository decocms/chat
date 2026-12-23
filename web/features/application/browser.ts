import { createListPlace } from "../navigation/listPlace";
import { endEntrances, slidePages } from "../navigation/slide";
import { listenPageSeen, pageSeen } from "./seen";
import { roomsCovered } from "../rum/browser";
import { tick } from "svelte";
import { createApplicationServices } from "./services";
import type { ApplicationBrowser } from "./types";
import { createPwaService } from "../pwa/service";
import { browserDeviceLock } from "../account/device";
import { createHomeApi } from "../home/api";
import { createAccountApi } from "../account/api";
import { createAuthLogoutApi } from "../auth/api";
import { createAgentsApi } from "../agents/api";
import { createMessagesApi } from "../root-room/api";
import { createRoomCache } from "../room-cache/store";
import { readAccountCopy } from "../state/accountCache";
import { createContentRpcClient } from "../../../shared/contentRpc";
import { pwaLogoutWarning, pwaLogoutFailure, pwaReload } from "../pwa/copy";
import { snackbar } from "../snackbar/store";
/** How long "Não deu para sair." stays before the page reloads to check the session. */
const LOGOUT_RELOAD_MS = 4_000;
import {
  resolveApplicationLanguage,
  applicationLocale,
  createApplicationCopy,
} from "./copy";
import { roomVisits } from "../navigation/recent";
import { MOBILE_QUERY } from "../../lib/breakpoints";
import { watchSignedOut } from "./signedOut";

/** IndexedDB, or undefined where reading it throws (a private window, blocked site data): rooms then stay in memory. */
function readIndexedDb(win: Window): IDBFactory | undefined {
  try {
    return win.indexedDB ?? undefined;
  } catch {
    return undefined;
  }
}

/** The page is on screen, online, and the connection does not ask to save data (web/features/thread-prefetch). */
function prefetchAllowed(win: Window): boolean {
  const connection: unknown = Reflect.get(win.navigator, "connection");
  const say = (name: string) =>
    connection && typeof connection === "object"
      ? Reflect.get(connection, name)
      : undefined;
  return (
    win.document.visibilityState === "visible" &&
    win.navigator.onLine !== false &&
    say("saveData") !== true &&
    !/2g$/.test(String(say("effectiveType") ?? ""))
  );
}

/** The production document binds browser effects once. Core services have no
 * globals, selectors, HTML strings, mount registry or framework lifecycle. */
export function createBrowserApplicationServices(options: {
  window: Window & typeof globalThis;
  document: Document;
  shellVersion: string | null;
  onIdentityReset?: () => void;
}) {
  const win = options.window,
    doc = options.document;
  const language = resolveApplicationLanguage(
    doc.cookie,
    win.navigator.language,
  );
  const t = createApplicationCopy(language);
  let storage: Storage | null = null;
  try {
    storage = win.localStorage;
  } catch {
    /* Disabled browser storage is supported. */
  }
  let latestTransition: ViewTransition | null = null;
  const browser: ApplicationBrowser = {
    language,
    origin: win.location.origin,
    href: () => win.location.href,
    history: win.history,
    socketUrl(path) {
      const url = new URL(path, win.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      return url.href;
    },
    visible: () => doc.visibilityState === "visible",
    phone: () => win.matchMedia?.(MOBILE_QUERY).matches ?? true,
    listenVisibility(callback) {
      doc.addEventListener("visibilitychange", callback);
      return () => doc.removeEventListener("visibilitychange", callback);
    },
    seen: () => pageSeen(doc),
    listenSeen: (callback) => listenPageSeen(win, doc, callback),
    listenPop(callback) {
      const popped = (event: PopStateEvent) =>
        callback(event.hasUAVisualTransition === true);
      win.addEventListener("popstate", popped);
      return () => win.removeEventListener("popstate", popped);
    },
    enqueue: (callback) => win.queueMicrotask(callback),
    listPlace: createListPlace(win, doc),
    slide(motion, ready, update, { still, drawn, first, moved }) {
      // Read from the tap on, while the browser takes its picture of this page.
      const saved =
        ready &&
        Promise.race([
          ready(),
          // Two steps: when the page is busy, the first timer is late and comes with the read's answer, or before it.
          new Promise((done) =>
            win.setTimeout(() => win.setTimeout(done, 60), 120),
          ),
        ]);
      const run = async () => {
        await saved;
        update();
        await tick();
        drawn();
      };
      if (
        still ||
        typeof doc.startViewTransition !== "function" ||
        win.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        void run().then(() => moved?.());
        return;
      }
      // A room switch still running ends here: the slide has no layer of its own for the chat.
      delete doc.documentElement.dataset.vt;
      let moving = false,
        built = false,
        rest: (() => void) | null = null;
      const change = () => {
        moving = true;
        const next = rest;
        rest = null;
        if (next) next();
        else if (built) moved?.();
      };
      latestTransition = slidePages(
        doc,
        motion,
        async () => {
          await saved;
          if (moving || !first?.()) {
            await run();
            built = true;
            if (moving) moved?.();
            return;
          }
          await tick();
          drawn();
          rest = () => {
            update();
            // The page that takes the picture's place is already in view: what comes in with a fade is there at once.
            void tick().then(() => {
              endEntrances(doc);
              moved?.();
            });
          };
          // A touch came in the meantime: the page itself is under the finger.
          if (moving) change();
        },
        change,
      );
    },
    viewTransition(update) {
      const root = doc.documentElement;
      if (
        typeof doc.startViewTransition !== "function" ||
        win.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        void update();
        return;
      }
      // The chat's layer name applies only while a room switch runs (the vt-room variant).
      root.dataset.vt = "room";
      const chatWidth = () =>
        doc.querySelector("[data-room-chat]")?.getBoundingClientRect().width ??
        0;
      const before = chatWidth();
      let resized = false;
      // The screen is frozen until update settles, so wait at most 120 ms for the
      // next room's state; a slow room animates in and its messages fill in after.
      const transition = doc.startViewTransition(async () => {
        await Promise.race([
          update(),
          new Promise((done) => win.setTimeout(done, 120)),
        ]);
        await tick();
        // A DM has no pane and a room opens it: the chat changes width (Gimenes #5024).
        resized = Math.abs(chatWidth() - before) > 8;
      });
      latestTransition = transition;
      // The old conversation fades up and out, the new one rises in; the rest crossfades.
      void transition.ready.then(
        () => {
          // The browser's own crossfade of the rest of the page is 250 ms; make it 150.
          // When the chat changes width, the browser stretched the chat from one width
          // to the other and showed both top bars and composers at once: then the rest
          // of the page swaps at once, and only the new chat rises in, at its own width.
          for (const animation of doc.getAnimations()) {
            const effect = animation.effect as KeyframeEffect | null;
            const pseudo = effect?.pseudoElement ?? "";
            if (!pseudo.startsWith("::view-transition")) continue;
            if (resized && pseudo === "::view-transition-group(room-chat)")
              animation.finish();
            else effect!.updateTiming({ duration: resized ? 0 : 150 });
          }
          root.animate(
            [
              { opacity: 1, transform: "none" },
              { opacity: 0, transform: "translateY(-6px)" },
            ],
            {
              duration: resized ? 0 : 90,
              easing: "ease-in",
              fill: "both",
              pseudoElement: "::view-transition-old(room-chat)",
            },
          );
          root.animate(
            [
              { opacity: 0, transform: "translateY(6px)" },
              { opacity: 1, transform: "none" },
            ],
            {
              duration: 150,
              delay: 30,
              easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
              fill: "both",
              pseudoElement: "::view-transition-new(room-chat)",
            },
          );
        },
        () => {},
      );
      void transition.finished.finally(() => {
        if (latestTransition === transition) delete root.dataset.vt;
      });
    },
    navigateDocument: (href) => {
      win.location.href = href;
    },
    reload: () => win.location.reload(),
    logoutPost: createAuthLogoutApi(win.fetch.bind(win)),
    // The app's snackbar, not a blocking `alert()` (warnings pass 2). A sign-out that was not confirmed still reloads
    // to check the session (account/logout.ts), a few seconds later so the line can be read; "Recarregar" does it now.
    logoutWarning: () => {
      snackbar.notice(pwaLogoutWarning(language), 8_000);
    },
    logoutFailure: (reload) => {
      snackbar.notice(pwaLogoutFailure(language), null, {
        label: pwaReload(language),
        run: reload,
      });
      setTimeout(reload, LOGOUT_RELOAD_MS);
    },
    shellVersion: options.shellVersion,
    storage,
  };
  // A 401 of any API call asks the services to check the session (signedOut.ts); bound once they exist.
  let suspectSignedOut = () => {};
  const fetcher = watchSignedOut(win.fetch.bind(win), win.location.origin, () =>
    suspectSignedOut(),
  );
  const device = browserDeviceLock();
  const services = createApplicationServices({
    browser,
    pwa: createPwaService,
    device,
    homeApi: createHomeApi(fetcher),
    accountApi: createAccountApi(fetcher),
    agentsApi: createAgentsApi(fetcher),
    messagesApi: createMessagesApi(fetcher),
    contentRpc: createContentRpcClient(fetcher),
    roomCache: createRoomCache(readIndexedDb(win), { onKept: roomsCovered }),
    threadPrefetch: {
      idb: readIndexedDb(win),
      allowed: () => prefetchAllowed(win),
    },
    accountCopy: readAccountCopy(win),
    runnerFetch: fetcher,
    onIdentityReset: options.onIdentityReset,
    visits: roomVisits,
  });
  suspectSignedOut = services.checkSession;
  return {
    ...services,
    device,
    language,
    locale: applicationLocale(language),
    t,
  };
}
export type BrowserApplicationServices = ReturnType<
  typeof createBrowserApplicationServices
>;
