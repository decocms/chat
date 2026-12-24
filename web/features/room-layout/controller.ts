import { rememberPane, restingPane } from "./restingPane";
import { writable } from "svelte/store";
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
import { createRoomGeometry, type RoomGeometry } from "./geometry";
import { LEAVING_MS } from "./viewMotion";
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
    mountRevision = 0;
  // A new room opens on its doc, not on the last room's decision log.
  docDecisionsOpen.set(false);
  let value: RoomLayoutState = {
    // A DM has no People pane: it always starts on the doc.
    pane: options.documentHidden ? "doc" : restingPane(browser.storage),
    sheet: null,
    // Desktop: the pane opens as you last left it (closed stays closed when you come back). A DM starts closed.
    documentVisible:
      !options.documentHidden && !documentClosedBefore(browser.storage),
    sidebarCollapsed:
      options.sidebarCollapsed ?? threadsClosedBefore(browser.storage),
    sidebarPeek: false,
    mobile: false,
    closingUnconfirmed: false,
    switched: false,
    leavingPane: null,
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
  const publish = (patch: Partial<RoomLayoutState>) => {
    value = { ...value, ...patch };
    state.set(value);
  };
  // Whether the view changes by a switch among the room's views (types.ts `switched`).
  let switching = false;
  const switchView = (run: () => void) => {
    const before = switching;
    switching = true;
    try {
      run();
    } finally {
      switching = before;
    }
  };
  const showSheet = (sheet: RoomLayoutState["sheet"]) => {
    if (value.sheet !== sheet)
      publish({ sheet, switched: value.mobile && switching });
  };
  const history = createRoomSheetHistory({
    browser,
    current,
    changed(sheet) {
      if (!active) return;
      const closed = value.sheet !== null && sheet === null;
      showSheet(sheet);
      if (closed && current()) options.onDocumentClosed();
      geometry?.sync(value);
    },
    unconfirmed: (closingUnconfirmed) => {
      if (active) publish({ closingUnconfirmed });
    },
  });
  const intents = createRoomLayoutIntents({
    current,
    deferSheet: history.deferNavigation,
  });
  const intent = intents.run;
  let leavingTimer: unknown = null;
  const pane = (next: RoomLayoutState["pane"]) => {
    const changed = value.pane !== next;
    if (changed && value.mobile && value.sheet === "doc") {
      if (leavingTimer !== null) browser.cancel(leavingTimer);
      publish({ leavingPane: value.pane });
      leavingTimer = browser.schedule(() => {
        leavingTimer = null;
        if (active) publish({ leavingPane: null });
      }, LEAVING_MS);
    }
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
    read: () => value,
    startAsPhone() {
      if (active && !geometry && !value.mobile) publish({ mobile: true });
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
      intent(() => {
        const toggle =
          flags.toggle &&
          value.mobile &&
          value.sheet === "doc" &&
          value.pane === next;
        pane(next);
        if (value.mobile && flags.open) {
          switchView(() => {
            if (toggle) history.close();
            else history.open("doc");
          });
        }
      });
    },
    toggleDocument() {
      intent(() => {
        if (value.mobile) {
          switchView(() => {
            if (value.sheet === "doc") history.close();
            else {
              publish({ documentVisible: true });
              history.open("doc");
            }
          });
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
      intent(() => {
        if (value.mobile && value.sheet !== which) {
          if (which === "doc") publish({ documentVisible: true });
          switchView(() => history.open(which));
        }
      });
    },
    showThreads() {
      if (!current()) return;
      showSheet("side");
      geometry?.sync(value);
    },
    switchView,
    closeSheet(pick = false) {
      intent(() => {
        if (pick) history.take();
        else switchView(() => history.close());
      });
    },
    takeSheetEntry() {
      if (!current()) return false;
      intents.invalidate();
      return history.take();
    },
    beforeNavigation() {
      intents.invalidate();
      history.beforeNavigation();
      geometry?.cancelGestures();
    },
    consumePop(drawn = false) {
      if (drawn) return history.consumePop();
      let taken = false;
      switchView(() => (taken = history.consumePop()));
      return taken;
    },
    deferNavigation: history.deferNavigation,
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
          if (current()) intent(() => switchView(() => history.close()));
        },
        mobile(mobile) {
          if (!current() || value.mobile === mobile) return;
          const wasMobile = value.mobile;
          stopPeekTimer();
          publish({ mobile, sidebarPeek: false });
          if (!mobile && wasMobile) history.beforeNavigation();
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
      if (leavingTimer !== null) browser.cancel(leavingTimer);
      intents.dispose();
      history.dispose();
      stopMount();
      inputs.clear();
      widths.clear();
      publish({
        active: false,
        sheet: null,
        leavingPane: null,
        closingUnconfirmed: false,
        resizing: false,
        sidebarPeek: false,
      });
    },
  };
  return controller;
}
