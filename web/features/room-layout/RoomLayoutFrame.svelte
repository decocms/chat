<script lang="ts">
  import { isThreadsBoxShortcut, threadsBox } from "./threadsBox";
  import {
    focusThreadsControl,
    toggleThreadsKeepingFocus,
  } from "./threadsFocus";
  import { tick, untrack } from "svelte";
  import { COMPOSER_SLOT } from "../composer/shape";
  import Button from "../../lib/studio/Button.svelte";
  import { barStyle } from "../phone-bar/barStyle";
  import {
    PILL_CARD,
    PILL_CLEAR,
    PILL_FOOT,
    PILL_FOOT_CARD,
    PILL_SOLID,
  } from "../phone-bar/look";
  import { paneFocus } from "./focus";
  import { holdNotice } from "../snackbar/store";
  import type { RoomLayoutProps, RoomLayoutCells } from "./types";
  let props: RoomLayoutProps = $props();
  const owner = untrack(() => props.controller),
    view = owner.state;
  // The browser did not confirm the page's change, or the layout did not start: the app's snackbar, until it is solved
  // (warnings pass 2), not a box of its own.
  $effect(() => {
    if (!$view.closingUnconfirmed) return;
    return untrack(() =>
      holdNotice(props.labels.historyUnconfirmed, {
        label: props.labels.historyRetry,
        run: () => owner.retryHistory(),
      }),
    );
  });
  $effect(() => {
    if (!$view.animationUnavailable) return;
    return untrack(() =>
      holdNotice(props.labels.animationUnavailable, {
        label: props.labels.reload,
        run: () => location.reload(),
      }),
    );
  });
  let root = $state<HTMLDivElement>(),
    viewport = $state<HTMLDivElement>(),
    header = $state<HTMLElement>(),
    peek = $state<HTMLDivElement>(),
    attention = $state<HTMLDivElement>(),
    chat = $state<HTMLDivElement>(),
    composer = $state<HTMLDivElement>(),
    documentToolbar = $state<HTMLDivElement>(),
    documentCell = $state<HTMLElement>(),
    documentContent = $state<HTMLDivElement>();
  // The column's width (geometry.ts seeks it). ◫ does not animate it: the column fades and slides in and out instead.
  const widthClass = $derived(
    $view.sidebarCollapsed
      ? "animate-room-document-width-closed"
      : "animate-room-document-width",
  );
  // Desktop, the threads bar closed (B): 0 px wide, and over the chat while it peeks (hover on ◧ or the room's name,
  // a tap, the keyboard). The rest of the room does not move (Pamela's mock "J evoluída").
  const threadsBar = $derived(!$view.mobile && !props.noSidebar);
  const closedBar = $derived(threadsBar && $view.sidebarCollapsed);
  const peeking = $derived(closedBar && $view.sidebarPeek);
  // Beside the app shell's list, its box is this room's: its ◫ gives the room its width back (the pane's maximum).
  // This room's effects run before the shell's: the kept choice is read first, or an old one would be written over it.
  threadsBox.sync();
  $effect(() => {
    if (
      props.noSidebar &&
      !$view.mobile &&
      $view.active &&
      $threadsBox !== $view.sidebarCollapsed
    )
      untrack(() => owner.toggleSidebar());
  });
  let sidebarCell = $state<HTMLElement>();
  const toggleButton = () =>
    root?.querySelector<HTMLElement>("[data-threads-toggle]") ?? null;
  function closePeek(focusToggle: boolean) {
    owner.unpeekSidebar("now");
    if (focusToggle) focusThreadsControl(toggleButton());
  }
  // ⌘\ (Ctrl+\) closes the bar or pins it open again; with the bar closed, "/" opens it on its search (the search's
  // own "/", ListTopBar, skips a field that is not drawn).
  function keys(event: KeyboardEvent) {
    if (event.defaultPrevented || !threadsBar || !$view.active) return;
    if (isThreadsBoxShortcut(event)) {
      event.preventDefault();
      toggleThreadsKeepingFocus(() => owner.toggleSidebar());
      return;
    }
    if (
      !closedBar ||
      event.key !== "/" ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      (event.target instanceof Element &&
        event.target.closest(
          "input, textarea, select, [contenteditable=true], [contenteditable=''], [role=dialog]",
        ))
    )
      return;
    event.preventDefault();
    owner.peekSidebar("now");
    void tick().then(() =>
      sidebarCell
        ?.querySelector<HTMLInputElement>("[data-list-top-bar] input")
        ?.focus(),
    );
  }
  // A tap or a click away from the peek (and from ◧, which has its own) closes it.
  function away(event: PointerEvent) {
    if (!peeking || !(event.target instanceof Node)) return;
    if (sidebarCell?.contains(event.target)) return;
    if (toggleButton()?.contains(event.target)) return;
    owner.unpeekSidebar("now");
  }
  // The phone room's bottom bar: a sixth grid row, absent on desktop.
  const tabs = $derived($view.mobile && (!!props.tabbar || !!props.phoneBar));
  // The phone's bottom bar (web/features/phone-bar) is in that row, and it takes the place of the top bar too. It floats:
  // the chat and the threads go on behind it, and `--phone-bar` is the room that their end keeps free for it, with the
  // composer's row (what waits for you, or the open composer). A pane ends above it. Where you can write, an open pane
  // leaves the composer's row free: its slot shows there, and you write from the pane.
  const phoneBar = $derived($view.mobile ? props.phoneBar : undefined);
  const composing = $derived(!!phoneBar?.composing);
  /** The room's search on a phone with the bar: its field is at the top with its own way back, and no bar is at the foot. */
  const searching = $derived(
    !!phoneBar && $view.sheet === "doc" && $view.pane === "search",
  );
  const underPane = $derived(!!phoneBar?.writes && $view.sheet === "doc");
  let composerHeight = $state.raw(0),
    barHeight = $state.raw(0);
  // Phone: the doc leaves the composer's row free, so the same message box stays under it (Gui #11950).
  const overComposer = $derived($view.mobile && $view.pane === "doc" && !tabs);
  // A phone keeps the threads panel under the thread it opened, so Back finds its rows, its scroll and its pill.
  const threadsShown = $derived($view.active && $view.sheet === "side");
  let threadsOpened = $state(false);
  $effect(() => {
    if (threadsShown) threadsOpened = true;
  });
  const docPresented = $derived($view.presentedSheet === "doc");
  const docLive = $derived(!$view.mobile || $view.sheet === "doc");
  // A phone builds the sheet's content when it first opens, then keeps its state. The cells around it are always there:
  // the geometry reads them.
  const documentRequested = $derived(docLive || docPresented);
  let documentOpened = $state(false);
  $effect(() => {
    if (documentRequested) documentOpened = true;
  });
  const rightVisible = $derived($view.documentVisible);
  // A column that slides shut stays drawn until it is gone, so the chat widens with it.
  const columnShown = $derived(
    rightVisible || (!$view.mobile && $view.columnSliding === "close"),
  );
  // The column has opened or shut once: from then on the card fades in when it comes back (not on the first draw).
  let columnMoved = $state(false);
  $effect(() => {
    if ($view.columnSliding) columnMoved = true;
  });
  // Desktop: one frame (sidebar, chat and the open pane on one surface, hairlines
  // between them); with the pane open the top bar runs across chat and pane.
  const split = $derived(!$view.mobile && columnShown && !props.overlayOpen);
  // The panel open is always a column of its own, the launcher too (◫ with no tab, Valls): its header (+, ◫) and the
  // panes as colored tiles in its middle. With the panel closed and no tab, the card beside the chat lists them.
  const columned = $derived(split);
  // Desktop, no pane open: the card with the panel's items sits inside the chat's surface, at its top right, under the
  // top bar (Valls, mock 1-so-chat). The surface and the bar run over its column.
  const cardAvailable = $derived(
    !!props.idle && !$view.mobile && !props.overlayOpen && !props.stage,
  );
  const carded = $derived(cardAvailable && !columnShown);
  // Keep the card's minimum column width during the slide on rooms that show it.
  const reserveCardWidth = $derived(
    cardAvailable && $view.columnSliding !== null,
  );
  // Expand: the pane fills the room and the composer floats over its foot.
  const focus = $derived($paneFocus && columned);
  // The call's stage takes the left of the chat column; the chat cells keep a fixed column at its right.
  const staged = $derived(!$view.mobile && !!props.stage);
  const beside = $derived(
    staged &&
      (props.stageOnly
        ? "hidden"
        : "w-96 justify-self-end border-l border-border"),
  );
  // Desktop: the chat scrolls under the top bar, which is glass (Gimenes and Pamela, deco.chat thread de6d4ae9, mock
  // "B"). Only when nothing is between them: a banner or the thread's files keep the chat under themselves. The scroll
  // length is the same both ways (the bar's height moves from the cell to its padding), so nothing moves on a change.
  let attentionHeight = $state(0);
  const under = $derived(
    !$view.mobile &&
      !props.stage &&
      !focus &&
      !props.overlayOpen &&
      !attentionHeight,
  );
  // Another pane (or none) ends Expand: it belongs to the pane that asked for it.
  let focusedPane = $view.pane;
  $effect(() => {
    const pane = $view.pane;
    if (pane !== focusedPane) {
      focusedPane = pane;
      paneFocus.set(false);
    }
  });
  const paneClass = $derived(
    tabs
      ? // A tab, not a floor: it fills the space between the header and the bar.
        [
          "col-start-2 row-start-3 z-20 h-full w-full animate-room-pane",
          phoneBar?.writes ? "row-end-5" : "row-end-6",
        ]
      : $view.mobile
        ? // Phones: the pane takes the chat's place (under the top bar and the files strip), not a drawer.
          [
            "col-start-2 row-start-3 z-20 h-full w-full animate-room-pane",
            overComposer
              ? "row-end-5"
              : "row-end-6 pb-[env(safe-area-inset-bottom)]",
          ]
        : focus
          ? // The width animation stays (a new one would start unseeked and come back narrow); the !important width wins over it.
            [
              "col-start-1 col-end-4 row-start-1 row-end-6 m-2 ml-px w-auto! rounded-surface",
              widthClass,
            ]
          : [
              // A column of its own, from the top of the room to its foot, beside the chat (Valls, mock 6-coluna-ref): its
              // header (the panel's chips, expand, ◫) lines up with the room's top bar, which ends at its left border.
              "col-start-3 row-start-1 row-end-6 my-2 mr-2 rounded-r-surface border-l border-border",
              widthClass,
            ],
  );
  function widthInput(node: HTMLInputElement) {
    return { destroy: owner.bindWidthInput(node) };
  }
  $effect(() => {
    if (
      !root ||
      !viewport ||
      !header ||
      !peek ||
      !attention ||
      !chat ||
      !composer ||
      !documentToolbar ||
      !documentCell ||
      !documentContent
    )
      return;
    const cells: RoomLayoutCells = {
      root,
      viewport,
      header,
      peek,
      attention,
      chat,
      composer,
      documentToolbar,
      document: documentCell,
      documentContent,
    };
    const stop = owner.mount(cells);
    const stopChat = untrack(() => props.onChatSurface?.(cells.chat)),
      stopCells = untrack(() => props.onCells?.(cells));
    return () => {
      stop();
      if (typeof stopChat === "function") stopChat();
      if (typeof stopCells === "function") stopCells();
    };
  });
</script>

<svelte:window onkeydown={keys} onpointerdown={away} />

<div
  bind:this={root}
  data-room-layout
  data-pane={$view.pane}
  data-sheet={$view.sheet ?? undefined}
  class={[
    "relative h-full min-h-0 w-full min-w-0 overflow-hidden font-sans text-sm text-foreground",
    $view.mobile ? "bg-background" : "bg-sidebar",
  ]}
>
  <div
    bind:this={viewport}
    class={[
      "relative grid w-full min-w-0 animate-room-viewport grid-rows-[auto_auto_auto_minmax(0,1fr)_auto] overflow-hidden [container-type:size] [container-name:room-layout]",
      tabs && "grid-rows-[auto_auto_auto_minmax(0,1fr)_auto_auto]!",
      $view.mobile
        ? "grid-cols-[0_minmax(0,1fr)_0] [&_input]:text-[16px] [&_textarea]:text-[17px] [&_select]:text-[16px]"
        : "grid-cols-[auto_minmax(0,1fr)_auto]",
      $view.resizing && "cursor-col-resize select-none",
    ]}
    use:barStyle={phoneBar ? composerHeight + barHeight : undefined}
  >
    {#if $view.mobile}
      <!-- Phones: the room's threads are a panel, as the doc and the other panes (Gimenes, df22340d msg 3364): it takes
           the chat's place under the top bar, the foot bar stays, and the top bar names it ("Threads", the room under
           it) with ← to close. The foot bar's Threads opens it. Closing it goes through the room's history, so Back
           closes it too. -->
      {#if threadsShown || (threadsOpened && $view.active)}<section
          data-room-sidebar={threadsShown ? "" : undefined}
          data-room-threads-panel={threadsShown ? "" : undefined}
          data-room-threads-kept={threadsShown ? undefined : ""}
          inert={!threadsShown}
          aria-label={props.labels.threads}
          class={[
            "z-20 col-start-2 row-start-3 flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden bg-background",
            !threadsShown && "invisible",
            phoneBar
              ? "row-end-7"
              : tabs
                ? "row-end-6"
                : "row-end-6 pb-[env(safe-area-inset-bottom)]",
            // The bar's pencil is this list's "Nova thread".
            phoneBar && "[&_[data-room-fab]]:hidden",
          ]}
        >
          <!-- The rows sit 16 px in from the edges, as the home's Threads list (HomePanel). -->
          <div
            class={[
              "flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-4",
              phoneBar && PILL_CLEAR,
            ]}
          >
            {@render props.sidebar()}
          </div>
        </section>{/if}
    {:else if !props.noSidebar}
      <!-- Closed (B), the bar stays mounted but not drawn, so its list, search and scroll are as you left them when it
           peeks: then it is over the chat, under the top bar, and leaving it closes it after a grace. -->
      <aside
        bind:this={sidebarCell}
        data-room-sidebar
        data-threads-peek={peeking ? "" : undefined}
        aria-label={peeking ? props.labels.threads : undefined}
        class={[
          // A box under the top bar, as the side panel's card (SidePanelCard; Pamela, deco.chat thread a2bc8406, mock
          // "sidebar-box"): the top bar runs over its column, and ◫ in its top row closes it.
          "min-h-0 min-w-0 w-room-sidebar flex-col overflow-hidden overflow-x-clip rounded-xl border border-border bg-background text-sidebar-foreground",
          peeking
            ? "z-40 col-start-1 col-end-3 row-start-2 row-end-6 mt-2 mb-4 ml-2 justify-self-start shadow-lg animate-in duration-150 fade-in slide-in-from-left-2 motion-reduce:animate-none"
            : "relative z-10 col-start-1 row-start-2 row-end-6 mt-2 mr-2 mb-4 ml-2",
          closedBar && !peeking ? "hidden" : "flex",
          (focus || (staged && props.stageFull)) && "hidden!",
        ]}
        onpointerenter={() => {
          if (closedBar) owner.peekSidebar();
        }}
        onpointerleave={(event) => {
          if (closedBar && event.pointerType !== "touch") owner.unpeekSidebar();
        }}
        onkeydown={(event) => {
          if (peeking && event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            closePeek(true);
          }
        }}
        onfocusout={(event) => {
          // The keyboard left the peek (Tab past its end, a click elsewhere): it closes. Back to ◧ keeps it.
          const next = event.relatedTarget;
          if (
            peeking &&
            next instanceof Node &&
            !sidebarCell?.contains(next) &&
            !toggleButton()?.contains(next)
          )
            owner.unpeekSidebar("now");
        }}
      >
        <div
          class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
        >
          {@render props.sidebar()}
        </div>
      </aside>
    {/if}
    {#if !$view.mobile && props.noSidebar}<!-- Beside the app shell's list (the Inbox, a DM): the shell lays this room over
         the list's column too (AppShell `data-list-beside`), so the top bar runs over the list's box; this keeps the box's
         place (the shell's 273 px column and an 8 px gap) free under the bar, while the box is open (`data-list-open`). -->
      <div
        aria-hidden="true"
        data-list-space
        class="col-start-1 row-start-2 row-end-6 hidden w-[281px] in-data-list-open:block"
      ></div>{/if}
    {#if closedBar && !peeking}<!-- B: the chat's left edge, 8 px, peeks too (the same wait, so the pointer on its way to the
         rail does not open it). -->
      <div
        aria-hidden="true"
        data-threads-edge
        class="z-20 col-start-2 row-start-2 row-end-6 mb-2 w-2 justify-self-start"
        onpointerenter={(event) => {
          if (event.pointerType !== "touch") owner.peekSidebar();
        }}
        onpointerleave={() => owner.unpeekSidebar()}
      ></div>{/if}
    {#if !$view.mobile}<div
        aria-hidden="true"
        data-room-surface="chat"
        class={[
          "pointer-events-none col-start-1 row-start-1 row-end-6 my-2 mr-2 bg-background",
          // Beside the app shell's list (the Inbox, a DM, a group), that surface's right half: its corners are the shell's.
          // Its edge too: this room's own bg-sidebar covers the shell surface's ring, so it draws the ring on its top,
          // right and bottom (the left one falls outside the room and is cut; the list's border-r is that side), as a
          // room's surface and the desktop app have it (Pamela, deco.chat thread fec75e0e).
          props.noSidebar
            ? "rounded-r-surface shadow-edge in-data-list-beside:ml-px in-data-list-beside:rounded-surface"
            : "ml-px rounded-surface shadow-edge",
          split || props.overlayOpen || carded ? "col-end-4" : "col-end-3",
        ]}
      ></div>{/if}
    <div
      bind:this={header}
      data-room-header
      class={[
        // data-quiet-bar: the panel's ✕ was just clicked; no hover until the pointer moves (RoomScene's closePanel).
        "relative z-30 row-start-1 min-w-0 [[data-quiet-bar]_&]:pointer-events-none",
        // Desktop: over the threads box's column too (thread a2bc8406), and over the shell's list beside this room.
        threadsBar
          ? "col-start-1"
          : $view.mobile
            ? "col-start-2"
            : "col-start-2 in-data-list-beside:col-start-1",
        phoneBar
          ? "bg-background pt-[env(safe-area-inset-top)]"
          : $view.mobile
            ? "max-h-[20cqh] overflow-y-auto overscroll-contain border-b border-border bg-background px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3"
            : [
                "mt-2 flex h-room-header items-center border-b border-border pr-3",
                // Glass, and solid where the browser has no blur. It clips the place's glow (PlacePill). The blur is on this
                // cell: on a layer inside it, Chrome did not blur the chat.
                "overflow-clip bg-background backdrop-blur-[18px] backdrop-saturate-180 supports-backdrop-filter:bg-background/62",
                // A room switch: a layer of its own, or the chat's layer would be drawn over it. Solid and with no blur: the
                // browser puts the blur on the layer, and it would blur the next room's bar.
                "vt-room:bg-background vt-room:backdrop-filter-none vt-room:[view-transition-name:room-bar]",
                // Inside the surface's edge (`ml-px`, data-room-surface); the content starts 20px from the frame.
                threadsBar
                  ? "ml-px rounded-tl-surface pl-4.75"
                  : "pl-5 in-data-list-beside:ml-px in-data-list-beside:rounded-tl-surface in-data-list-beside:pl-4.75",
                // With the panel open the bar ends at the panel's column, its bottom border meeting the column's
                // divider (Valls, msg 444). Only one margin class at a time: two would leave it to the CSS order.
                props.overlayOpen || (carded && !split)
                  ? "col-end-4"
                  : "col-end-3",
                columned ? "mr-0" : "mr-2 rounded-tr-surface",
                (focus || (staged && props.stageFull)) && "hidden!",
              ],
      ]}
    >
      {@render props.header()}
    </div>
    <!-- No strip under the bar in the sheet (Gimenes #6117): the ⋮ switches panes. The cell stays for the layout, empty. -->
    <div
      bind:this={peek}
      inert={props.overlayOpen || ($view.mobile && $view.sheet === "side")}
      data-room-peek
      class="hidden"
    >
      {@render props.peek()}
    </div>
    {#if staged}<div
        data-room-stage
        inert={props.overlayOpen}
        class={[
          "col-start-2 row-start-3 row-end-6 mb-2 min-h-0 min-w-0",
          props.stageOnly ? "mr-2" : "mr-96",
          (props.overlayOpen || focus) && "hidden",
        ]}
      >
        {@render props.stage?.()}
      </div>{/if}
    <div
      bind:this={attention}
      bind:offsetHeight={attentionHeight}
      inert={props.overlayOpen || ($view.mobile && !!$view.sheet)}
      data-room-attention
      class={[
        "col-start-2 row-start-3 min-w-0",
        $view.mobile
          ? "max-h-[30cqh] overflow-y-auto overscroll-contain"
          : // With the pane open its border is the edge: the banner runs up to it.
            columned
            ? "px-2"
            : "mr-2 px-2",
        beside,
        // Under a list or a pane the row at the top is not drawn: its 52px stay free, so the conversation does not move.
        phoneBar && !phoneBar.talk && !searching && "mt-13",
        (props.overlayOpen || focus) && "hidden",
      ]}
    >
      {@render props.attention?.()}
    </div>
    <div
      bind:this={chat}
      inert={props.overlayOpen || ($view.mobile && !!$view.sheet)}
      data-room-chat
      class={props.overlayOpen || focus
        ? "hidden"
        : [
            // A column, so the timeline can sit at its foot (Chat.svelte, `mt-auto`): a short chat is next to the composer.
            "col-start-2 flex min-h-0 min-w-0 flex-col overflow-y-auto overscroll-contain px-4",
            // Under the bar: scroll-padding is how far the bar covers it (chat-viewport/surface.ts `coveredTop`).
            under
              ? "row-start-1 row-end-5 mt-2 scroll-pt-room-header pt-room-header"
              : phoneBar
                ? // Its layers (the ↓ button, the day) stay under the composer's row and the bar.
                  ["isolate row-start-4 row-end-7", PILL_CLEAR]
                : "row-start-4",
            under && !columned && !carded && "rounded-tr-surface",
            // Its own layer in a room switch, so the conversation lifts in (browser.viewTransition).
            "vt-room:[view-transition-name:room-chat]",
            // Full width as in Discord and Slack, with 24px gutters (16px on mobile) lined up with the composer and the cards above.
            !$view.mobile && (staged ? "mr-2 px-4" : "mr-2 px-6"),
            beside,
          ]}
    >
      {@render props.chat()}
    </div>
    <div
      bind:this={composer}
      bind:offsetHeight={composerHeight}
      inert={props.overlayOpen ||
        ($view.mobile &&
          !!$view.sheet &&
          !(overComposer && $view.sheet === "doc") &&
          !underPane)}
      data-room-composer
      class={props.overlayOpen
        ? "hidden"
        : focus
          ? // Floating over the pane's foot, as a card: you keep prompting while you look.
            "pointer-events-none absolute inset-x-0 bottom-4 z-40 flex flex-col items-center gap-2 px-6 [&>[data-composer]]:pointer-events-auto [&>[data-composer]]:w-full [&>[data-composer]]:max-w-[720px] [&>[data-composer]]:bg-transparent [&>[data-composer]]:p-0 [&_[data-composer-field]]:shadow-[0_4px_16px_-6px_rgb(0_0_0/0.14)] [&_[data-composer-field]:focus-within]:shadow-[inset_0_0_0_1px_var(--vb-input),0_4px_16px_-6px_rgb(0_0_0/0.14)]"
          : [
              "col-start-2 row-start-5 min-w-0",
              phoneBar
                ? // Over a pane, so the @ list that opens upwards shows. Open, it carries the home-bar inset.
                  [
                    underPane && "relative z-30 bg-background",
                    // Around what floats here, the conversation is to touch.
                    "pointer-events-none [&>*]:pointer-events-auto",
                    !phoneBar.writes && PILL_CARD,
                    phoneBar.rowInConversation &&
                      "has-[[data-archived-composer]]:pb-2",
                    (composing ||
                      (phoneBar.talk && !phoneBar.rowInConversation)) && [
                      PILL_FOOT,
                      "[:root[data-keyboard]_&]:pb-2",
                    ],
                    phoneBar.talk && PILL_SOLID,
                    searching && !composing && PILL_FOOT_CARD,
                  ]
                : tabs
                  ? "" // The bar under it carries the home-bar inset.
                  : $view.mobile
                    ? [
                        "pb-[env(safe-area-inset-bottom)]",
                        // Over the doc, so the @ list that opens upwards shows.
                        overComposer && "relative z-30",
                      ]
                    : // No overflow-hidden: it clipped the @ mention list, which opens above the composer. The composer itself takes the rounded corners.
                      [
                        "mb-2 rounded-br-surface [&>[data-composer]]:rounded-br-surface",
                        COMPOSER_SLOT,
                        beside,
                      ],
            ]}
    >
      {#if focus}{@render props.focusPeek?.()}{:else if (overComposer && $view.sheet === "doc") || (underPane && composing)}<div
          class="flex justify-center px-3 py-1 empty:hidden"
        >
          {@render props.focusPeek?.()}
        </div>{/if}
      {@render props.composer()}
    </div>
    <div
      bind:this={documentToolbar}
      inert={props.overlayOpen}
      data-room-document-toolbar-cell
      class="hidden"
    >
      {@render props.documentToolbar()}
    </div>
    {#if carded || reserveCardWidth}<!-- No pane open: the card with every item of the panel, inside the chat's surface. A narrow room
        keeps only the top bar's panel button. Once the column has shut it fades in (its content faded out). -->
      <div
        data-room-side-card={carded ? "" : undefined}
        inert={!carded}
        class={[
          "z-10 col-start-3 row-start-2 row-end-6 mt-4 mr-6 hidden w-60 self-start @6xl:block",
          !carded && "invisible",
          carded &&
            columnMoved &&
            "animate-in duration-150 [--tw-enter-opacity:0] motion-reduce:animate-none",
        ]}
      >
        {#if carded}{@render props.idle!()}{/if}
      </div>{/if}
    <section
      bind:this={documentCell}
      inert={props.overlayOpen || !docLive || $view.columnSliding === "close"}
      data-room-document
      data-column-sliding={$view.columnSliding ?? undefined}
      class={[
        "relative",
        "min-h-0 min-w-0 flex-col overflow-hidden",
        $view.mobile && "bg-background",
        columnShown ? "flex" : "hidden",
        paneClass,
        searching &&
          "[&_[data-room-search]>ol]:pb-[calc(0.5rem+env(safe-area-inset-bottom))]",
        // Desktop, ◫: translate and opacity only, so the compositor runs it and the chat has no layout on each frame. It
        // comes in from @starting-style; on close it stays drawn until this transition ends (geometry.ts).
        !$view.mobile && [
          "transition-[translate,opacity] duration-200 ease-out starting:translate-x-6 starting:opacity-0 motion-reduce:transition-none",
          $view.columnSliding === "close" && "translate-x-6 opacity-0 ease-in",
        ],
        props.overlayOpen || ($view.mobile && !docPresented)
          ? "invisible"
          : "visible",
      ]}
    >
      <!-- The column's content, at the column's width. -->
      <div
        bind:this={documentContent}
        data-room-document-content
        class={["flex min-h-0 w-full shrink-0 flex-1 flex-col"]}
      >
        {#if props.panelHeader && !$view.mobile && columnShown}{@render props.panelHeader()}{/if}
        {#if props.launcher && !$view.mobile && columnShown}<div
            class="flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain"
          >
            {@render props.launcher()}
          </div>{/if}
        <!-- The pane stays mounted under the launcher, so its state is kept for the next pick. -->
        <div
          class={[
            "min-h-0 flex-1 flex-col overflow-auto overscroll-contain",
            props.launcher && !$view.mobile && columnShown ? "hidden" : "flex",
          ]}
        >
          {#if documentOpened || documentRequested}{@render props.document()}{/if}
        </div>
      </div>
    </section>
    {#if tabs}<div
        bind:offsetHeight={barHeight}
        data-room-tabbar
        class={[
          "pointer-events-none z-30 col-start-2 row-start-6 min-w-0 [:root[data-keyboard]_&]:hidden",
          (composing ||
            searching ||
            (phoneBar?.talk && !phoneBar.rowInConversation)) &&
            "hidden",
        ]}
      >
        {#if phoneBar}{@render phoneBar.row()}{:else}{@render props.tabbar?.()}{/if}
      </div>{/if}
    {#if props.overlayOpen}<div
        data-room-inbox-surface
        inert={$view.mobile && $view.sheet === "side"}
        class={[
          "z-30 col-start-2 col-end-4 row-end-6 min-h-0 min-w-0 overflow-hidden bg-background",
          // Under the top bar, which keeps its Inbox button pressed (phones) or runs across (desktop).
          $view.mobile
            ? "row-start-2"
            : "row-start-2 mr-2 mb-2 rounded-br-surface",
        ]}
      >
        {@render props.overlay?.()}
      </div>{/if}
    <input
      use:widthInput
      type="range"
      min="260"
      max={$view.documentMaximum}
      step="1"
      value={$view.documentWidth}
      disabled={!$view.active || props.overlayOpen}
      aria-label={props.labels.documentWidth}
      data-room-width
      class={!props.overlayOpen && !focus && !$view.mobile && rightVisible
        ? "z-30 col-start-3 row-start-1 row-end-6 my-2 -ml-1 h-auto w-2 cursor-col-resize touch-none appearance-none rounded-full border-0 bg-transparent bg-clip-content px-[3px] py-0 outline-none transition-colors duration-150 hover:bg-ring/50 focus-visible:bg-ring [&::-moz-range-thumb]:size-0 [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:size-0 [&::-webkit-slider-thumb]:appearance-none"
        : "hidden"}
    />
  </div>
</div>
