<script lang="ts">
  import { tick, untrack, type ComponentProps, type Snippet } from "svelte";
  import { readable } from "svelte/store";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import { recordSettingsUsage } from "../account/api";
  import type { ComposerProps } from "../composer/types";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import type { DocumentPane } from "../documents/types";
  import type { RoomLayoutController } from "../room-layout/types";
  import type { SidePanelItem } from "../room-shell/sidePanel";
  import type { ThreadHeaderProps } from "../room-sidebar/types";
  import { BAR_GUARD_MS, barLine, draftText, failedFile } from "./model";
  import PhoneBarRow from "./PhoneBarRow.svelte";
  import { PhonePlace } from "./place.svelte";
  import PhoneRoomMap from "./PhoneRoomMap.svelte";
  import { closedByKey } from "./rowFocus";
  /**
   * The phone's bar at the foot of a room's list and of its panes (docs/design.md, "The phone's bottom bar"): Back, where
   * you are (a tap opens the map), and the pencil. It takes the place of the room's top bar and of its foot bar, for the
   * people who have the flag (src/flags.ts `phoneBarOn`). Over a pane the composer opens in its place. A conversation
   * has its field there, and its names and Back are at the top (PhoneRoomTop). The search has only its field at the top
   * (RoomHeader). The map of all is here.
   */
  let {
    presentation,
    header,
    layout,
    current,
    back,
    panes,
    composer,
    writes,
    composing,
    recording,
    waits,
    solo,
    agentsOnline,
    oncompose,
    onnewthread,
    onPane,
    onagents,
    onstartcall,
    onstartcallplain,
    roomTabs,
  }: {
    presentation: ApplicationRoomPresentation;
    header: ThreadHeaderProps;
    layout: RoomLayoutController;
    current(): boolean;
    back(expectedThread: string): void;
    panes: readonly SidePanelItem[];
    composer: ComposerProps | null;
    /** The composer can open here. */
    writes: boolean;
    composing: boolean;
    /** A voice message waits in the composer. */
    recording: boolean;
    /** The composer's slot has something that waits for you. */
    waits: boolean;
    /** The smart Inbox. */
    solo: boolean;
    agentsOnline: number;
    oncompose(): void;
    /** Over the threads list, the pencil starts a thread. */
    onnewthread?: () => void;
    onPane(pane: DocumentPane): void;
    onagents?: () => void;
    roomTabs?: Snippet;
  } & Pick<
    ComponentProps<typeof PhoneRoomMap>,
    "onstartcall" | "onstartcallplain"
  > = $props();
  const layer = untrack(() => layout.layer);
  const geometry = untrack(() => layout.state);
  const at = new PhonePlace(
    {
      get presentation() {
        return presentation;
      },
      get header() {
        return header;
      },
      get layout() {
        return layout;
      },
      get panes() {
        return panes;
      },
      get solo() {
        return solo;
      },
      get agentsOnline() {
        return agentsOnline;
      },
    },
    () => $geometry,
    () => $docDecisionsOpen,
  );
  const t = at.t;
  const here = $derived(at.here);

  // What waits for you and what you left unsent, in the thread that the composer writes to.
  const draft = $derived(
    composer
      ? composer.drafts.entry({
          account: composer.room.me,
          roomId: composer.room.id,
          thread: composer.thread,
        }).state
      : readable(null),
  );
  const unsent = $derived(
    $draft && writes && here !== "threads"
      ? draftText({
          text: $draft.text,
          quotes: $draft.quotes.length,
          attachments: $draft.attachments,
          voice: recording,
        })
      : null,
  );
  const line = $derived(
    barLine(
      {
        waiting: waits && here !== "threads",
        failed: $draft ? failedFile($draft.attachments, t) : null,
        draft: unsent,
        normal: at.normal,
      },
      t,
    ),
  );

  // Back in the composer's place, under the same finger: its second tap is not a press.
  let quietUntil = 0,
    wasComposing = untrack(() => composing),
    returns = $state.raw(false);
  $effect(() => {
    if (wasComposing && !composing) {
      quietUntil = performance.now() + BAR_GUARD_MS;
      returns = true;
    }
    wasComposing = composing;
  });
  // Closed with the keyboard, the composer and the search leave the focus on what opens them again.
  let root = $state<HTMLElement | null>(null),
    byKey = false,
    focusFrom = untrack(() => ({ composing, searching: here === "search" }));
  function noteKey(event: KeyboardEvent) {
    byKey = closedByKey(event);
  }
  /** A finger has no such button: a screen reader or a keyboard pressed it. */
  function noteClose(event: MouseEvent) {
    if (
      event.target instanceof Element &&
      event.target.closest("[data-composer-close]")
    )
      byKey = true;
  }
  $effect(() => {
    const now = { composing, searching: here === "search" },
      to =
        focusFrom.composing && !now.composing
          ? "[data-phone-bar-write]"
          : focusFrom.searching && !now.searching
            ? "[data-phone-bar-place]"
            : null;
    focusFrom = now;
    if (!to || !byKey) return;
    byKey = false;
    void tick().then(() => {
      const focused = document.activeElement;
      if (
        current() &&
        (!focused ||
          focused === document.body ||
          // Voltar closed the pane: it is still there, but it does not open it again.
          focused.closest("[data-phone-bar-back]"))
      )
        root?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true });
    });
  });
  const press = (run: () => void) => () => {
    if (current() && performance.now() >= quietUntil) run();
  };
  // The page before: a pane's own entry closes to where it opened, the rest is the history's back (RoomScene `back`).
  const goBack = press(() => {
    const threadsPage = here === "threads" && header.thread === "main";
    if (here !== "chat" && !threadsPage) layout.closeSheet();
    else back(header.thread);
  });
  const openMap = press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "map" });
    layout.openLayer("map");
  });
  const write = $derived(
    here === "threads" ? onnewthread : writes ? oncompose : undefined,
  );
  const pencil = press(() => {
    recordSettingsUsage({ section: "phone_bar", kind: "compose" });
    write?.();
  });
</script>

<svelte:window
  onkeydowncapture={noteKey}
  onpointerdowncapture={() => (byKey = false)}
  onclickcapture={noteClose}
  onkeydown={(event) => {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      !composing ||
      // A dialog over the composer has its own Escape.
      $layer === "dialog" ||
      !current()
    )
      return;
    event.preventDefault();
    layout.closeLayer();
  }}
/>

{#if roomTabs}{@render roomTabs()}{:else if here !== "chat" && here !== "search"}<PhoneBarRow
    bind:root
    {t}
    title={at.title}
    {line}
    place={here}
    onback={goBack}
    onplace={openMap}
    pencil={write
      ? {
          label:
            here === "threads"
              ? t("Nova thread")
              : unsent !== null
                ? t("Continuar o rascunho")
                : t("Escrever mensagem"),
          draft: unsent !== null,
        }
      : null}
    onwrite={pencil}
    {returns}
  />{/if}
<PhoneRoomMap
  {presentation}
  {header}
  {layout}
  {current}
  {back}
  {panes}
  {here}
  {solo}
  roomTitle={at.roomTitle}
  threadName={at.threadName}
  tasks={at.tasks}
  subtitle={at.subtitle}
  {onPane}
  {onagents}
  {onstartcall}
  {onstartcallplain}
/>
