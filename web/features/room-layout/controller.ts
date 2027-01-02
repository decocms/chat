import { rememberPane, restingPane } from "./restingPane";
import { createCell } from "../../lib/cell.svelte";
import { createEvent } from "../../lib/event";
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

/** A Viewer completion must cross the sheet gate at execution time, not just
 * when the original gesture was queued. Each owner/intent executes at most once. */
function createRoomLayoutIntents(options: {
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
    mountRevision = 0;
  // A new room opens on its doc, not on the last room's decision log.
  docDecisionsOpen.set(false);
  const state = createCell<RoomLayoutState>({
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
  });
  const view = state.peek,
    changes = createEvent<RoomLayoutState>(),
    inputs = new Map<HTMLInputElement, { stop: (() => void) | null }>(),
    widths = new Map<HTMLElement, { stop: (() => void) | null }>();
  const current = () =>
    active && options.scopeKey === scopeKey && options.current();
  const leaving = () => !!options.leaving?.();
  /** Changes the layout and tells it at once. The geometry measures after each change of a size: what it read again with
   *  no change draws nothing. */
  const publish = (patch: Partial<RoomLayoutState>) => {
    const before = view();
    if (
      (Object.keys(patch) as (keyof RoomLayoutState)[]).every(
        (key) => patch[key] === before[key],
      )
    )
      return;
    const next = { ...before, ...patch };
    state.set(next);
    changes.tell(next);
  };
  /** A reload opened a pane over the threads list: the address's own list goes under it, not over it. */
  let restored = false;
  const history = createRoomSheetHistory({
    browser,
    current,
    over: () => (view().overThreads ? view().pane : undefined),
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
      const next = sheet ?? (view().overThreads ? "side" : null);
      const closed =
        view().sheet !== null && sheet === null && view().sheet !== next;
      publish({ sheet: next });
      if (closed && current()) options.onDocumentClosed();
      geometry?.sync(view());
    },
    unconfirmed: (closingUnconfirmed) => {
      if (active) publish({ closingUnconfirmed });
    },
  });
  const layer = createCell<PhoneLayer | null>(null);
  const layers = createPhoneLayers({
    browser,
    current,
    enabled: () => !!options.phoneBar?.(),
    takesViews: () => !!options.phoneBar?.() && view().mobile && !leaving(),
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
    if (view().overThreads) publish({ overThreads: false });
  };
  const pane = (next: RoomLayoutState["pane"]) => {
    const changed = view().pane !== next;
    if (!view().documentVisible && !view().mobile)
      rememberDocument(browser, true);
    publish({ pane: next, documentVisible: true });
    if (!options.documentHidden) rememberPane(browser.storage, next);
    geometry?.sync(view());
    if (changed && current()) options.onPane?.(next);
  };
  // The peek's one timer: the wait before it opens, or the grace before it closes.
  let peekTimer: unknown = null;
  const stopPeekTimer = () => {
    if (peekTimer !== null) browser.cancel(peekTimer);
    peekTimer = null;
  };
  const peekable = () =>
    current() && view().sidebarCollapsed && !view().mobile && view().active;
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
    changed: changes,
    layer,
    openLayer(next) {
      if (current() && view().mobile && !leaving()) layers.open(next);
    },
    closeLayer: layers.close,
    layerBack: layers.back,
    openView: layers.openView,
    hasView: layers.hasView,
    read: view,
    startAsPhone() {
      if (active && !geometry && !view().mobile) publish({ mobile: true });
    },
    setPane(requested, flags = {}) {
      // Decisões lives inside the Doc pane (chat-desktop #156): asking for it opens the Doc with the log shown.
      const next = requested === "decisions" ? "doc" : requested;
      if (requested === "decisions") docDecisionsOpen.set(true);
      // A DM has no People pane: the app-wide choice of People leaves its doc as it is.
      if (options.documentHidden && next === "people") return;
      if (flags.quiet) {
        // Switch which pane it is, leaving it open or closed as you left it.
        if (view().pane !== next) {
          publish({ pane: next });
          geometry?.sync(view());
          if (current()) options.onPane?.(next);
        }
        return;
      }
      if (flags.open && view().mobile && leaving()) return;
      const set = () => {
        const toggle =
          flags.toggle &&
          view().mobile &&
          view().sheet === "doc" &&
          view().pane === next;
        if (view().mobile && flags.open && !toggle)
          publish({
            overThreads:
              // With the phone's bottom bar, each pane closes to what is under it.
              (next === "search" || !!options.phoneBar?.()) &&
              (view().sheet === "side" ||
                (view().sheet === "doc" && view().overThreads)),
          });
        pane(next);
        if (view().mobile && flags.open) {
          if (toggle) history.close();
          else history.open("doc");
        }
      };
      keepLayer = !flags.open;
      intent(set);
      keepLayer = false;
    },
    toggleDocument() {
      if (view().mobile && leaving()) return;
      intent(() => {
        if (view().mobile) {
          if (view().sheet === "doc") history.close();
          else {
            publish({ documentVisible: true });
            history.open("doc");
          }
        } else {
          rememberDocument(browser, !view().documentVisible);
          publish({ documentVisible: !view().documentVisible });
          geometry?.sync(view());
        }
      });
    },
    concealDocument() {
      // Not remembered: your choice for rooms stays as it was.
      intent(() => {
        if (view().mobile) {
          if (view().sheet === "doc") history.close();
          return;
        }
        if (!view().documentVisible) return;
        publish({ documentVisible: false });
        geometry?.sync(view());
      });
    },
    revealDocument() {
      intent(() => {
        if (
          options.documentHidden ||
          view().mobile ||
          view().documentVisible ||
          documentClosedBefore(browser.storage)
        )
          return;
        publish({ documentVisible: true });
        geometry?.sync(view());
      });
    },
    toggleSidebar() {
      intent(() => {
        stopPeekTimer();
        const collapsed = !view().sidebarCollapsed;
        rememberThreads(browser, collapsed);
        publish({ sidebarCollapsed: collapsed, sidebarPeek: false });
        geometry?.sync(view());
      });
    },
    peekSidebar(when = "hover") {
      if (!peekable()) return;
      stopPeekTimer();
      if (view().sidebarPeek) return;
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
      if (!view().sidebarPeek) return;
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
      if (view().mobile && leaving()) return;
      intent(() => {
        if (view().mobile && view().sheet !== which) {
          if (which === "doc") publish({ documentVisible: true });
          history.open(which);
        }
      });
    },
    showThreads() {
      if (!current()) return;
      const under = restored;
      restored = false;
      if (under && view().sheet === "doc" && view().overThreads) return;
      publish({ sheet: "side" });
      geometry?.sync(view());
    },
    closeSheet(pick = false) {
      intent(() => {
        if (pick || view().sheet === "side") leaveThreads();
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
        read: view,
        changed: (patch) => {
          if (active && mountRevision === ticket) publish(patch);
        },
        escaped: () => {
          if (!current()) return;
          if (layers.layer()) layers.back();
          else
            intent(() => {
              if (view().sheet === "side") leaveThreads();
              history.close();
            });
        },
        mobile(mobile) {
          if (!current() || view().mobile === mobile) return;
          const wasMobile = view().mobile;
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
      geometry.sync(view());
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
