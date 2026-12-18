import { MOBILE_QUERY } from "../../lib/breakpoints";
import { get } from "svelte/store";
import { createRoomPlayback, type RoomPlayback } from "./playback";
import { TEAM_NARROW_WIDTH, teamWide } from "./teamWide";
import {
  clamp,
  documentMaximum,
  documentProgress,
  documentWidth,
  preferredDocumentWidth,
  DOCUMENT_MIN,
  DOCUMENT_WIDTH_KEY,
  sheetEasing,
  SHEET_OPEN_MS,
  SHEET_CLOSE_MS,
} from "./model";
import type {
  RoomLayoutBrowser,
  RoomLayoutCells,
  RoomLayoutState,
} from "./types";

/**
 * One mounted layout owns its observers, the width resize and genuine CSS playback. On phones it fades the doc pane
 * in where the chat was. The threads drawer is not here: it is a Drawer (lib/studio/drawer.ts), like every phone
 * drawer (Gimenes #6221).
 */
export function createRoomGeometry(options: {
  cells: RoomLayoutCells;
  browser: RoomLayoutBrowser;
  current(): boolean;
  read(): RoomLayoutState;
  changed(patch: Partial<RoomLayoutState>): void;
  /** Escape on the open pane: close it. */
  escaped(): void;
  mobile(value: boolean): void;
}) {
  const { cells, browser } = options,
    candidateWindow = cells.root.ownerDocument.defaultView;
  if (!candidateWindow) throw Error("Missing room layout window");
  const win: Window = candidateWindow;
  const media = win.matchMedia(MOBILE_QUERY),
    reduced = win.matchMedia("(prefers-reduced-motion: reduce)");
  let active = true,
    rootWidth = cells.root.clientWidth,
    preferred = 380,
    shown = false,
    last = false,
    motion: number | null = null,
    motionRevision = 0,
    syncRevision = 0;
  let position = 0;
  let opener: HTMLElement | null = null;
  const current = () => active && options.current() && cells.root.isConnected;
  const issue = () => {
    if (current()) options.changed({ animationUnavailable: true });
  };
  const widthName = () =>
    options.read().sidebarCollapsed
      ? ("vb-room-document-width-rail" as const)
      : ("vb-room-document-width" as const);
  const viewport = createRoomPlayback(
      cells.viewport,
      () => "vb-room-viewport",
      issue,
    ),
    doc = createRoomPlayback(cells.document, () => "vb-room-pane", issue);
  const docWidth = createRoomPlayback(cells.document, widthName, issue);
  // Desktop, ◫: the column slides open and shut (Valls). Its reveal (a max-width from 0) and its content, kept at the
  // column's width (clipped, never squeezed) and fading in a little after the slide starts.
  const reveal = createRoomPlayback(
      cells.document,
      () => "vb-room-column-reveal",
      issue,
    ),
    content = cells.documentContent,
    contentWidth = content
      ? createRoomPlayback(content, widthName, issue)
      : null,
    contentFade = content
      ? createRoomPlayback(content, () => "vb-room-column-fade", issue)
      : null;
  const extraWidths = new Map<HTMLElement, RoomPlayback>();
  const all: RoomPlayback[] = [viewport, doc, docWidth, reveal];
  if (contentWidth) all.push(contentWidth);
  if (contentFade) all.push(contentFade);
  let resize: {
    id: number;
    input: HTMLInputElement;
    x: number;
    width: number;
  } | null = null;
  const stops = new Set<() => void>();
  const cancelMotion = () => {
    motionRevision++;
    if (motion !== null) win.cancelAnimationFrame(motion);
    motion = null;
  };
  function place(value: number) {
    position = clamp(value, 0, 1);
    doc.set(position);
  }
  function present(value: boolean) {
    shown = value;
    options.changed({ presentedSheet: value ? "doc" : null });
  }
  // A slide lasts in proportion to the distance it has left, so a reversed one keeps its speed.
  const slideTime = (target: 0 | 1, distance: number) =>
    (target ? SHEET_OPEN_MS : SHEET_CLOSE_MS) * Math.max(0.4, distance);
  function settle(target: 0 | 1) {
    cancelMotion();
    present(true);
    const start = position,
      time = win.performance.now(),
      duration = slideTime(target, Math.abs(target - start)),
      ticket = motionRevision;
    const run = () => {
      motion = null;
      if (!current() || ticket !== motionRevision) return;
      const fraction = reduced.matches
        ? 1
        : clamp((win.performance.now() - time) / duration, 0, 1);
      place(start + (target - start) * sheetEasing(fraction));
      if (fraction < 1) motion = win.requestAnimationFrame(run);
      else if (!target) {
        present(false);
        const focused = cells.root.ownerDocument.activeElement;
        if (
          opener?.isConnected &&
          opener.getClientRects().length &&
          (focused === cells.root.ownerDocument.body ||
            (focused && cells.document.contains(focused))) &&
          !cells.root.ownerDocument.querySelector(
            "dialog[open], [data-dialog-content], [data-alert-dialog-content]",
          )
        )
          opener.focus({ preventScroll: true });
        opener = null;
      }
    };
    run();
  }
  function releaseResize() {
    const old = resize;
    resize = null;
    win.removeEventListener("pointermove", resizeMove);
    win.removeEventListener("pointerup", resizeEnd);
    win.removeEventListener("pointercancel", resizeEnd);
    if (old?.input.hasPointerCapture(old.id))
      old.input.releasePointerCapture(old.id);
    if (active) options.changed({ resizing: false });
  }
  function save(value: number) {
    if (!current() || !Number.isFinite(value)) return;
    preferred = documentWidth(
      value,
      rootWidth,
      options.read().sidebarCollapsed,
    );
    try {
      browser.storage?.setItem(DOCUMENT_WIDTH_KEY, String(preferred));
    } catch {
      /* Visible resize remains usable. */
    }
    measure();
  }
  function resizeMove(event: PointerEvent) {
    if (resize?.id === event.pointerId) {
      if (!current() || !resize.input.isConnected) {
        releaseResize();
        return;
      }
      save(resize.width + resize.x - event.clientX);
    }
  }
  function resizeEnd(event: PointerEvent) {
    if (resize?.id === event.pointerId) releaseResize();
  }
  // Preview option A (Valls): Equipe narrows the column and the Doc gets its width back; the column slides between the
  // two widths (seeked like a resize, ease-out), at once with prefers-reduced-motion.
  let teamShown: number | null = null,
    teamNarrow: boolean | null = null,
    teamMotion: number | null = null;
  const TEAM_SLIDE_MS = 220;
  const easeOut = (t: number) => 1 - (1 - t) ** 3;
  function stopTeamMotion() {
    if (teamMotion !== null) win.cancelAnimationFrame(teamMotion);
    teamMotion = null;
  }
  function placeWidth(width: number, value: RoomLayoutState) {
    teamShown = width;
    const progress = documentProgress(width, rootWidth, value.sidebarCollapsed);
    // A column that slides shut is still drawn: it keeps its width until it is gone.
    const drawn =
      !value.mobile && (value.documentVisible || columnSliding === "close");
    if (drawn) {
      docWidth.set(progress);
      contentWidth?.set(progress);
      revealAt(revealed);
    } else {
      docWidth.suspend();
      contentWidth?.suspend();
      reveal.suspend();
      contentFade?.suspend();
    }
    for (const [node, player] of extraWidths) {
      if (value.mobile || !node.isConnected) player.suspend();
      else player.set(progress);
    }
  }
  const COLUMN_SLIDE_MS = 220,
    COLUMN_FADE_DELAY_MS = 60,
    COLUMN_FADE_OUT_MS = 120;
  let columnOpen: boolean | null = null,
    columnSliding: "open" | "close" | null = null,
    columnMotion: number | null = null,
    revealed = 1,
    faded = 1;
  /** How much of the column shows (0..1 of its width) and how opaque its content is. */
  function revealAt(fraction: number, opacity = faded) {
    revealed = fraction;
    faded = opacity;
    const width = teamShown ?? options.read().documentWidth;
    reveal.set(
      fraction >= 1
        ? 1
        : (fraction * width) / Math.max(DOCUMENT_MIN, rootWidth),
    );
    contentFade?.set(opacity);
  }
  function stopColumnMotion() {
    if (columnMotion !== null) win.cancelAnimationFrame(columnMotion);
    columnMotion = null;
  }
  function setSliding(value: "open" | "close" | null) {
    columnSliding = value;
    if (options.read().columnSliding !== value)
      options.changed({ columnSliding: value });
  }
  function slideColumn(open: boolean) {
    stopColumnMotion();
    setSliding(open ? "open" : "close");
    const start = win.performance.now(),
      from = revealed;
    const run = () => {
      columnMotion = null;
      if (!current()) return;
      const elapsed = win.performance.now() - start,
        fraction = clamp(elapsed / COLUMN_SLIDE_MS, 0, 1),
        eased = easeOut(fraction);
      revealAt(
        open ? from + (1 - from) * eased : from * (1 - eased),
        open
          ? clamp(
              (elapsed - COLUMN_FADE_DELAY_MS) /
                (COLUMN_SLIDE_MS - COLUMN_FADE_DELAY_MS),
              0,
              1,
            )
          : 1 - clamp(elapsed / COLUMN_FADE_OUT_MS, 0, 1),
      );
      if (fraction < 1) {
        columnMotion = win.requestAnimationFrame(run);
        return;
      }
      setSliding(null);
      if (!open) {
        reveal.suspend();
        contentWidth?.suspend();
        contentFade?.suspend();
        docWidth.suspend();
      }
    };
    run();
  }
  /** ◫ opened or shut the column: it slides, except on the first draw, on a phone and with reduced motion. */
  function followColumn(value: RoomLayoutState) {
    const open = value.documentVisible;
    if (value.mobile) {
      stopColumnMotion();
      // A phone has a sheet, so the next desktop layout starts at its resting width.
      columnOpen = null;
      if (columnSliding) setSliding(null);
      return;
    }
    if (columnOpen === open) return;
    const first = columnOpen === null;
    columnOpen = open;
    if (first || reduced.matches) {
      stopColumnMotion();
      if (columnSliding) setSliding(null);
      revealAt(open ? 1 : 0, 1);
      return;
    }
    slideColumn(open);
  }
  /** The column's width; it slides only when Equipe's narrowing turns on or off, else it follows at once. */
  function slideWidth(target: number, narrow: boolean, value: RoomLayoutState) {
    const from = teamShown;
    const flipped = teamNarrow !== null && teamNarrow !== narrow;
    teamNarrow = narrow;
    if (!flipped) {
      if (teamMotion === null) placeWidth(target, value);
      return;
    }
    stopTeamMotion();
    if (
      from === null ||
      reduced.matches ||
      value.mobile ||
      !value.documentVisible ||
      Math.abs(from - target) < 2
    ) {
      placeWidth(target, value);
      return;
    }
    const start = win.performance.now();
    const run = () => {
      teamMotion = null;
      if (!current()) return;
      const fraction = clamp(
        (win.performance.now() - start) / TEAM_SLIDE_MS,
        0,
        1,
      );
      placeWidth(from + (target - from) * easeOut(fraction), options.read());
      if (fraction < 1) teamMotion = win.requestAnimationFrame(run);
    };
    run();
  }
  function measure() {
    if (!current()) return;
    rootWidth = cells.root.clientWidth;
    const value = options.read(),
      width = documentWidth(preferred, rootWidth, value.sidebarCollapsed);
    options.changed({
      documentWidth: width,
      documentMaximum: documentMaximum(rootWidth, value.sidebarCollapsed),
    });
    const available = cells.root.clientHeight,
      rect = cells.root.getBoundingClientRect(),
      visual = win.visualViewport;
    const visible = visual
      ? Math.min(
          available,
          Math.max(0, visual.offsetTop + visual.height - rect.top),
        )
      : available;
    viewport.set(available > 0 ? visible / available : 1);
    if (value.mobile && win.scrollY) win.scrollTo(0, 0);
    const narrow =
      !value.mobile && value.pane === "people" && get(teamWide) === "a";
    // A drag of the column's border follows the pointer, with no slide.
    if (resize) {
      stopTeamMotion();
      teamNarrow = narrow;
      placeWidth(width, value);
    } else
      slideWidth(
        narrow ? Math.min(width, TEAM_NARROW_WIDTH) : width,
        narrow,
        value,
      );
  }
  function sync(value: RoomLayoutState) {
    if (!current()) return;
    const target =
      value.mobile && value.sheet === "doc" && value.documentVisible;
    followColumn(value);
    if (!value.mobile) {
      cancelMotion();
      releaseResize();
      doc.suspend();
      if (shown) present(false);
      position = 0;
      last = false;
    } else if (shown && !value.documentVisible) {
      // The pane closed under it: nothing left to fade.
      cancelMotion();
      doc.suspend();
      position = 0;
      last = false;
      present(false);
    } else if (target !== last) {
      last = target;
      if (target) {
        const focused = cells.root.ownerDocument.activeElement;
        if (
          !shown &&
          focused instanceof HTMLElement &&
          (focused instanceof HTMLButtonElement ||
            focused instanceof HTMLAnchorElement) &&
          !cells.document.contains(focused)
        )
          opener = focused;
        settle(1);
      } else if (shown) settle(0);
    }
    const ticket = ++syncRevision;
    browser.enqueue(() => {
      if (current() && ticket === syncRevision) {
        measure();
        if (shown && value.mobile && motion === null) place(position);
      }
    });
  }
  const observer = new ResizeObserver(measure);
  observer.observe(cells.root);
  const viewportChanged = () => {
    if (current()) measure();
  };
  const mediaChanged = () => {
    if (!current()) return;
    options.mobile(media.matches);
    sync(options.read());
  };
  const motionChanged = () => {
    if (!current() || !reduced.matches) return;
    const value = options.read();
    if (shown) settle(value.sheet === "doc" ? 1 : 0);
    if (columnSliding) {
      columnOpen = null;
      followColumn(value);
      measure();
    }
  };
  const escape = (event: KeyboardEvent) => {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      !current() ||
      options.read().sheet !== "doc" ||
      cells.root.ownerDocument.querySelector(
        // An open context menu (e.g. a pinned row's) owns Escape: it closes the menu, not the sheet.
        "dialog[open], [data-dialog-content], [data-alert-dialog-content], [data-context-menu-content]",
      )
    )
      return;
    event.preventDefault();
    options.escaped();
  };
  win.visualViewport?.addEventListener("resize", viewportChanged);
  win.visualViewport?.addEventListener("scroll", viewportChanged);
  win.addEventListener("resize", viewportChanged);
  media.addEventListener("change", mediaChanged);
  reduced.addEventListener("change", motionChanged);
  cells.root.ownerDocument.addEventListener("keydown", escape);
  preferred = preferredDocumentWidth(browser.storage);
  options.mobile(media.matches);
  measure();
  return {
    sync,
    bindDocumentWidth(node: HTMLElement) {
      if (!current() || !node.isConnected) return () => {};
      extraWidths.get(node)?.dispose();
      const player = createRoomPlayback(node, widthName, issue);
      extraWidths.set(node, player);
      measure();
      return () => {
        if (extraWidths.get(node) === player) {
          extraWidths.delete(node);
          player.dispose();
        }
      };
    },
    cancelGestures() {
      releaseResize();
    },
    bindWidthInput(node: HTMLInputElement) {
      let owned = true;
      const allowed = () =>
        owned &&
        current() &&
        node.isConnected &&
        !media.matches &&
        options.read().documentVisible;
      const down = (event: PointerEvent) => {
        if (
          !allowed() ||
          media.matches ||
          resize ||
          event.button !== 0 ||
          !event.isPrimary
        )
          return;
        event.preventDefault();
        node.focus({ preventScroll: true });
        node.setPointerCapture(event.pointerId);
        resize = {
          id: event.pointerId,
          input: node,
          x: event.clientX,
          width: options.read().documentWidth,
        };
        options.changed({ resizing: true });
        win.addEventListener("pointermove", resizeMove);
        win.addEventListener("pointerup", resizeEnd);
        win.addEventListener("pointercancel", resizeEnd);
      };
      const input = () => {
        if (allowed()) save(node.valueAsNumber);
      };
      const reset = () => {
        if (allowed()) save(380);
      };
      const key = (event: KeyboardEvent) => {
        if (
          !allowed() ||
          (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
        )
          return;
        event.preventDefault();
        save(
          options.read().documentWidth + (event.key === "ArrowLeft" ? 24 : -24),
        );
      };
      node.addEventListener("pointerdown", down);
      node.addEventListener("input", input);
      node.addEventListener("dblclick", reset);
      node.addEventListener("keydown", key);
      const stop = () => {
        if (!owned) return;
        owned = false;
        if (resize?.input === node) releaseResize();
        node.removeEventListener("pointerdown", down);
        node.removeEventListener("input", input);
        node.removeEventListener("dblclick", reset);
        node.removeEventListener("keydown", key);
        stops.delete(stop);
      };
      stops.add(stop);
      return stop;
    },
    dispose() {
      if (!active) return;
      active = false;
      syncRevision++;
      cancelMotion();
      stopTeamMotion();
      stopColumnMotion();
      releaseResize();
      observer.disconnect();
      for (const stop of [...stops]) stop();
      for (const owner of all) owner.dispose();
      for (const owner of extraWidths.values()) owner.dispose();
      extraWidths.clear();
      win.visualViewport?.removeEventListener("resize", viewportChanged);
      win.visualViewport?.removeEventListener("scroll", viewportChanged);
      win.removeEventListener("resize", viewportChanged);
      media.removeEventListener("change", mediaChanged);
      reduced.removeEventListener("change", motionChanged);
      cells.root.ownerDocument.removeEventListener("keydown", escape);
    },
  };
}
export type RoomGeometry = ReturnType<typeof createRoomGeometry>;
