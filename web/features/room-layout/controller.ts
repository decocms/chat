import { rememberPane, restingPane } from "./restingPane";
import { writable } from "svelte/store";
import { paneIcons } from "../documents/paneIcons";
import type { DocumentPane } from "../documents/types";
import { docDecisionsOpen } from "../documents/decisionsInDoc";
import { createRoomLayoutBrowser } from "./browser";
import {
  DOCUMENT_CLOSED_KEY,
  PEEK_GRACE_MS,
  PEEK_OPEN_MS,
  THREADS_CLOSED_KEY,
  documentClosedBefore,
  threadsClosedBefore,
} from "./model";
import { createRoomSheetHistory } from "./history";
import { createPhoneLayers, type PhoneLayer } from "../phone-bar/layers";
import { createRoomGeometry, type RoomGeometry } from "./geometry";
import type {
  RoomLayoutBrowser,
  RoomLayoutController,
  RoomLayoutOptions,
  RoomLayoutState,
  RoomLayoutCells,
} from "./types";
export type {
  RoomLayoutController,
  RoomLayoutOptions,
  RoomLayoutState,
  RoomLayoutCells,
} from "./types";

/** A Viewer completion must cross the sheet gate at execution time, not just
 * when the original gesture was queued. Each owner/intent executes at most once. */
export function createRoomLayoutIntents(options: {
  current(): boolean;
  deferSheet(callback: () => void): boolean;
}) {
  type Gate = { deferNavigation(callback: () => void): boolean };
  let active = true,
    revision = 0,
    binding: { gate: Gate } | null = null;
  return {
    run(callback: () => void) {
      if (!active || !options.current()) return;
      const ticket = ++revision;
      let completed = false;
      const valid = () => active && options.current() && ticket === revision;
      const owned = () => {
        if (valid() && !completed) {
          completed = true;
          callback();
        }
      };
      const afterViewer = () => {
        if (!valid() || completed) return;
        if (!options.deferSheet(owned)) owned();
      };
      if (!binding?.gate.deferNavigation(afterViewer)) afterViewer();
    },
    setViewerGate(gate: Gate) {
      if (!active) return () => {};
      revision++;
      const lease = { gate };
      binding = lease;
      return () => {
        if (binding === lease) {
          binding = null;
          revision++;
        }
      };
    },
    invalidate() {
      revision++;
    },
    dispose() {
      active = false;
      revision++;
      binding = null;
    },
  };
}

/** Remembers the pane open or closed (model.ts: documentClosedBefore reads it back, for the room and its loading state). */
function rememberDocument(browser: RoomLayoutBrowser, visible: boolean) {
  try {
    browser.storage?.setItem(DOCUMENT_CLOSED_KEY, visible ? "0" : "1");
  } catch {
    /* Private window or blocked storage: the pane just opens as before. */
  }
}

/** Remembers the threads bar closed or open (model.ts: threadsClosedBefore reads it back). */
function rememberThreads(browser: RoomLayoutBrowser, closed: boolean) {
  try {
    browser.storage?.setItem(THREADS_CLOSED_KEY, closed ? "1" : "0");
  } catch {
    /* Private window or blocked storage: the bar just opens as before. */
  }
}

export function createRoomLayout(
  options: RoomLayoutOptions,
): RoomLayoutController {
  const browser = options.browser ?? createRoomLayoutBrowser(window);
  const scopeKey = options.scopeKey;
  let active = true,
    geometry: RoomGeometry | null = null,
    mountRevision = 0,
    // The link that opened the room asked for a pane, before `startAsPhone`: the phone opens it then.
    linkedPane = false;
  // A new room opens on its doc, not on the last room's decision log.
  docDecisionsOpen.set(false);
  let value: RoomLayoutState = {
    // A DM has no People pane: it always starts on the doc.
    pane: options.documentHidden ? "doc" : restingPane(browser.storage),
    sheet: null,
    overThreads: false,
    // Desktop: the pane opens as you last left it (closed stays closed when you come back). A DM starts closed.
    documentVisible:
      !options.documentHidden && !documentClosedBefore(browser.storage),
    sidebarCollapsed:
      options.sidebarCollapsed ?? threadsClosedBefore(browser.storage),
    sidebarPeek: false,
    mobile: false,
    closingUnconfirmed: false,
    presentedSheet: null,
    columnSliding: null,
    documentWidth: 380,
    documentMaximum: 380,
    resizing: false,
    active: true,
    animationUnavailable: false,
  };
  const state = writable(value),
    inputs = new Map<HTMLInputElement, { stop: (() => void) | null }>(),
    widths = new Map<HTMLElement, { stop: (() => void) | null }>();
  const current = () =>
    active && options.scopeKey === scopeKey && options.current();
  const leaving = () => !!options.leaving?.();
  const publish = (patch: Partial<RoomLayoutState>) => {
    value = { ...value, ...patch };
    state.set(value);
  };
  /** A reload opened a pane over the threads list: the address's own list goes under it, not over it. */
  let restored = false;
  const history = createRoomSheetHistory({
    browser,
    current,
    over: () => (value.overThreads ? value.pane : undefined),
    changed(sheet, over) {
      if (!active) return;
      if (over) {
        // A reload with a pane over the threads list: the same pane (but a side file, which is gone), over the list.
        restored = true;
        publish({
          overThreads: true,
          ...(over !== "view" && Object.hasOwn(paneIcons, over)
            ? { pane: over as DocumentPane }
            : {}),
        });
      }
      // A pane closed over the threads list: the list again, as you left it (it stayed built under the search).
      const next = sheet ?? (value.overThreads ? "side" : null);
      const closed =
        value.sheet !== null && sheet === null && value.sheet !== next;
      publish({ sheet: next });
      if (closed && current()) options.onDocumentClosed();
      geometry?.sync(value);
    },
    unconfirmed: (closingUnconfirmed) => {
      if (active) publish({ closingUnconfirmed });
    },
  });
  const layer = writable<PhoneLayer | null>(null);
  const layers = createPhoneLayers({
    browser,
    current,
    enabled: () => !!options.phoneBar?.(),
    deferSheet: history.deferNavigation,
    changed: (next) => {
      if (active) layer.set(next);
    },
  });
  layer.set(layers.layer());
  // A pane that changes with nothing opened (a side file that closed) does not close what you write in.
  let keepLayer = false;
  const intents = createRoomLayoutIntents({
    current,
    deferSheet: (callback) =>
      (!keepLayer && layers.defer(callback)) ||
      history.deferNavigation(callback),
  });
  const intent = intents.run;
  /** The page changes, or the list itself closes: what closes now does not come back to the threads list. */
  const leaveThreads = () => {
    if (value.overThreads) publish({ overThreads: false });
  };
  const pane = (next: RoomLayoutState["pane"]) => {
    const changed = value.pane !== next;
    if (!value.documentVisible && !value.mobile)
      rememberDocument(browser, true);
    publish({ pane: next, documentVisible: true });
    if (!options.documentHidden) rememberPane(browser.storage, next);
    geometry?.sync(value);
    if (changed && current()) options.onPane?.(next);
  };
  // The peek's one timer: the wait before it opens, or the grace before it closes.
  let peekTimer: unknown = null;
  const stopPeekTimer = () => {
    if (peekTimer !== null) browser.cancel(peekTimer);
    peekTimer = null;
  };
  const peekable = () =>
    current() && value.sidebarCollapsed && !value.mobile && value.active;
  const stopMount = () => {
    for (const entry of widths.values()) {
      entry.stop?.();
      entry.stop = null;
    }
    mountRevision++;
    for (const entry of inputs.values()) {
      entry.stop?.();
      entry.stop = null;
    }
    geometry?.dispose();
    geometry = null;
  };
  const controller: RoomLayoutController = {
    state,
    layer,
    openLayer(next) {
      if (current() && value.mobile && !leaving()) layers.open(next);
    },
    closeLayer: layers.close,
    layerBack: layers.back,
    read: () => value,
    startAsPhone() {
      if (!active || geometry || value.mobile) return;
      publish({ mobile: true });
      if (linkedPane) history.open("doc");
    },
    setPane(requested, flags = {}) {
      // Decisões lives inside the Doc pane (chat-desktop #156): asking for it opens the Doc with the log shown.
      const next = requested === "decisions" ? "doc" : requested;
      if (requested === "decisions") docDecisionsOpen.set(true);
      // A DM has no People pane: the app-wide choice of People leaves its doc as it is.
      if (options.documentHidden && next === "people") return;
      if (flags.quiet) {
        // Switch which pane it is, leaving it open or closed as you left it.
        if (value.pane !== next) {
          publish({ pane: next });
          geometry?.sync(value);
          if (current()) options.onPane?.(next);
        }
        return;
      }
      if (flags.open && value.mobile && leaving()) return;
      const set = () => {
        const toggle =
          flags.toggle &&
          value.mobile &&
          value.sheet === "doc" &&
          value.pane === next;
        if (value.mobile && flags.open && !toggle)
          publish({
            overThreads:
              // With the phone's bottom bar, each pane closes to what is under it.
              (next === "search" || !!options.phoneBar?.()) &&
              (value.sheet === "side" ||
                (value.sheet === "doc" && value.overThreads)),
          });
        pane(next);
        if (value.mobile && flags.open) {
          if (toggle) history.close();
          else history.open("doc");
        } else if (flags.open && !geometry) linkedPane = true;
      };
      keepLayer = !flags.open;
      intent(set);
      keepLayer = false;
    },
    toggleDocument() {
      if (value.mobile && leaving()) return;
      intent(() => {
        if (value.mobile) {
          if (value.sheet === "doc") history.close();
          else {
            publish({ documentVisible: true });
            history.open("doc");
          }
        } else {
          rememberDocument(browser, !value.documentVisible);
          publish({ documentVisible: !value.documentVisible });
          geometry?.sync(value);
        }
      });
    },
    concealDocument() {
      // Not remembered: your choice for rooms stays as it was.
      intent(() => {
        if (value.mobile) {
          if (value.sheet === "doc") history.close();
          return;
        }
        if (!value.documentVisible) return;
        publish({ documentVisible: false });
        geometry?.sync(value);
      });
    },
    revealDocument() {
      intent(() => {
        if (
          options.documentHidden ||
          value.mobile ||
          value.documentVisible ||
          documentClosedBefore(browser.storage)
        )
          return;
        publish({ documentVisible: true });
        geometry?.sync(value);
      });
    },
    toggleSidebar() {
      intent(() => {
        stopPeekTimer();
        const collapsed = !value.sidebarCollapsed;
        rememberThreads(browser, collapsed);
        publish({ sidebarCollapsed: collapsed, sidebarPeek: false });
        geometry?.sync(value);
      });
    },
    peekSidebar(when = "hover") {
      if (!peekable()) return;
      stopPeekTimer();
      if (value.sidebarPeek) return;
      if (when === "now") {
        publish({ sidebarPeek: true });
        return;
      }
      peekTimer = browser.schedule(() => {
        peekTimer = null;
        if (peekable()) publish({ sidebarPeek: true });
      }, PEEK_OPEN_MS);
    },
    unpeekSidebar(when = "leave") {
      stopPeekTimer();
      if (!value.sidebarPeek) return;
      if (when === "now") {
        publish({ sidebarPeek: false });
        return;
      }
      peekTimer = browser.schedule(() => {
        peekTimer = null;
        if (active) publish({ sidebarPeek: false });
      }, PEEK_GRACE_MS);
    },
    openSheet(which) {
      if (value.mobile && leaving()) return;
      intent(() => {
        if (value.mobile && value.sheet !== which) {
          if (which === "doc") publish({ documentVisible: true });
          history.open(which);
        }
      });
    },
    showThreads() {
      if (!current()) return;
      const under = restored;
      restored = false;
      if (under && value.sheet === "doc" && value.overThreads) return;
      publish({ sheet: "side" });
      geometry?.sync(value);
    },
    closeSheet(pick = false) {
      intent(() => {
        if (pick || value.sheet === "side") leaveThreads();
        if (pick) history.take();
        else history.close();
      });
    },
    takeSheetEntry() {
      if (!current()) return false;
      intents.invalidate();
      leaveThreads();
      return history.take();
    },
    beforeNavigation() {
      intents.invalidate();
      leaveThreads();
      layers.beforeNavigation();
      history.beforeNavigation();
      geometry?.cancelGestures();
    },
    consumePop() {
      const popped = layers.consumePop();
      if (popped === "mine") return true;
      const sheet = history.consumePop();
      return popped === "closed" || sheet;
    },
    deferNavigation: (callback) =>
      layers.defer(callback) || history.deferNavigation(callback),
    retryHistory() {
      if (current()) history.retry();
    },
    setViewerGate(gate) {
      return intents.setViewerGate(gate);
    },
    bindWidthInput(node) {
      if (!active) return () => {};
      inputs.get(node)?.stop?.();
      const entry = { stop: geometry?.bindWidthInput(node) ?? null };
      inputs.set(node, entry);
      return () => {
        if (inputs.get(node) === entry) {
          entry.stop?.();
          inputs.delete(node);
        }
      };
    },
    bindDocumentWidth(node) {
      if (!current()) return () => {};
      widths.get(node)?.stop?.();
      const entry = { stop: geometry?.bindDocumentWidth(node) ?? null };
      widths.set(node, entry);
      return () => {
        if (widths.get(node) === entry) {
          entry.stop?.();
          widths.delete(node);
        }
      };
    },
    mount(cells) {
      if (!current()) return () => {};
      stopMount();
      const ticket = mountRevision;
      geometry = createRoomGeometry({
        cells,
        current,
        browser,
        read: () => value,
        changed: (patch) => {
          if (active && mountRevision === ticket) publish(patch);
        },
        escaped: () => {
          if (!current()) return;
          if (layers.layer()) layers.back();
          else
            intent(() => {
              if (value.sheet === "side") leaveThreads();
              history.close();
            });
        },
        mobile(mobile) {
          if (!current() || value.mobile === mobile) return;
          const wasMobile = value.mobile;
          stopPeekTimer();
          publish({ mobile, sidebarPeek: false });
          if (!mobile && wasMobile) {
            leaveThreads();
            layers.beforeNavigation();
            history.beforeNavigation();
          }
        },
      });
      for (const [node, entry] of inputs)
        entry.stop = geometry.bindWidthInput(node);
      for (const [node, entry] of widths)
        entry.stop = geometry.bindDocumentWidth(node);
      geometry.sync(value);
      return () => {
        if (mountRevision === ticket) stopMount();
      };
    },
    dispose() {
      if (!active) return;
      active = false;
      stopPeekTimer();
      intents.dispose();
      layers.dispose();
      layer.set(null);
      history.dispose();
      stopMount();
      inputs.clear();
      widths.clear();
      publish({
        active: false,
        sheet: null,
        overThreads: false,
        presentedSheet: null,
        closingUnconfirmed: false,
        resizing: false,
        sidebarPeek: false,
      });
    },
  };
  return controller;
}
