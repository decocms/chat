<script lang="ts">
  import { untrack, type ComponentProps } from "svelte";
  import { readable } from "svelte/store";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { ApplicationRoomPresentation } from "../application/shellTypes";
  import { recordSettingsUsage } from "../account/api";
  import { localTimes } from "../chat/time";
  import { composerAsks } from "../composer/asks";
  import type { ComposerProps } from "../composer/types";
  import { docDecisionsOpen } from "../documents/decisionsInDoc";
  import { paneLabel } from "../documents/paneIcons";
  import type { DocumentPane } from "../documents/types";
  import type { RoomLayoutController } from "../room-layout/types";
  import { isGroupBook } from "../room-scope/groupBook";
  import { dmPeer } from "../room-scope/model";
  import { roomSubtitle } from "../room-shell/phoneSubtitle";
  import type { SidePanelItem } from "../room-shell/sidePanel";
  import { threadTitle } from "../room-sidebar/model";
  import type { ThreadHeaderProps } from "../room-sidebar/types";
  import { CHANNEL_NAME, isChatChannelId } from "../../../shared/dm";
  import { BAR_GUARD_MS, barLine, draftText } from "./model";
  import PhoneRoomMap from "./PhoneRoomMap.svelte";
  /**
   * The phone's one bar in a room (docs/design.md, "The phone's bottom bar"): Back, where you are (a tap opens the map),
   * and the pencil. It takes the place of the room's top bar and of its foot bar, for the people who have the flag
   * (src/flags.ts `phoneBarOn`). It is a row of the room's layout, under the composer's: the composer opens in its place.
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
    solo,
    agentsOnline,
    oncompose,
    onnewthread,
    onPane,
    onagents,
    onstartcall,
    onstartcallplain,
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
    /** The smart Inbox. */
    solo: boolean;
    agentsOnline: number;
    oncompose(): void;
    /** Over the threads list, the pencil starts a thread. */
    onnewthread?: () => void;
    onPane(pane: DocumentPane): void;
    onagents?: () => void;
  } & Pick<
    ComponentProps<typeof PhoneRoomMap>,
    "onstartcall" | "onstartcallplain"
  > = $props();
  const services = untrack(() => presentation.services),
    geometry = untrack(() => layout.state),
    edits = untrack(() => header.owner.edits);
  const en = $derived(services.language === "en");
  const t = (text: string, vars?: Record<string, string | number>) =>
    services.t(text, vars);
  const room = $derived(header.room);
  const group = $derived(!room.book.dm && isGroupBook(room.book));
  const conversation = $derived(!!room.book.dm || group);
  const peer = $derived(dmPeer(room));
  /** What is on screen: the threads list, a pane, or the conversation. */
  const here = $derived(
    $geometry.sheet === "side"
      ? ("threads" as const)
      : $geometry.sheet === "doc"
        ? $geometry.pane === "doc" && $docDecisionsOpen
          ? ("decisions" as const)
          : $geometry.pane
        : ("chat" as const),
  );
  const epic = $derived(room.epics.find((item) => item.id === header.thread));
  const roomTitle = $derived(solo ? CHANNEL_NAME : (room.book.title ?? ""));
  const threadName = $derived.by(() => {
    void $edits;
    return (
      (!conversation &&
        (epic
          ? localTimes(header.owner.drawn(epic).title)
          : threadTitle(room, header.thread))) ||
      null
    );
  });
  const place = $derived(threadName ?? roomTitle);
  const title = $derived(
    here === "chat"
      ? place
      : here === "threads"
        ? "Threads"
        : (panes.find((item) => item.pane === here)?.label ??
          paneLabel(here, en)),
  );
  const subtitle = $derived(
    room.book.dm
      ? peer && room.online.includes(peer)
        ? t("online")
        : ""
      : solo
        ? t("Seu Inbox · resumo só seu")
        : isChatChannelId(room.id)
          ? ""
          : roomSubtitle(room, agentsOnline, t),
  );
  const normal = $derived(
    here === "threads"
      ? roomTitle
      : here !== "chat"
        ? place
        : threadName === null
          ? subtitle
          : [
              roomTitle,
              epic?.tasks.length
                ? t("{done} de {total} tarefas", {
                    done: epic.tasks.filter((task) => task.done).length,
                    total: epic.tasks.length,
                  })
                : "",
            ]
              .filter(Boolean)
              .join(" · "),
  );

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
  const waiting = $derived(
    !!composer &&
      here !== "threads" &&
      (composerAsks(composer.room, composer.thread).length > 0 ||
        !!composer.waits?.length),
  );
  const line = $derived(barLine({ waiting, draft: unsent, normal }, t));

  // Back in the composer's place, under the same finger: its second tap is not a press.
  let quietUntil = 0,
    wasComposing = untrack(() => composing);
  $effect(() => {
    if (wasComposing && !composing)
      quietUntil = performance.now() + BAR_GUARD_MS;
    wasComposing = composing;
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
  onkeydown={(event) => {
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      !composing ||
      !current()
    )
      return;
    event.preventDefault();
    layout.closeLayer();
  }}
/>

<nav
  data-phone-room-bar
  aria-label={t("Barra da sala")}
  class="pointer-events-auto flex items-stretch gap-1 border-t border-border bg-background px-1 pt-0.5 pb-[env(safe-area-inset-bottom)] font-sans text-foreground"
>
  <Button
    variant="ghost"
    data-phone-bar-back
    class="h-14 min-w-11 shrink-0 gap-1 rounded-xl px-2 text-sm font-medium text-muted-foreground"
    onclick={goBack}
    ><Icon icon="arrow-left" size={20} class="size-5" />{t("Voltar")}</Button
  >
  <Button
    variant="ghost"
    data-phone-bar-place={here}
    aria-haspopup="dialog"
    aria-label={[title, line.text, t("Abrir o mapa da sala")]
      .filter(Boolean)
      .join(". ")}
    class="h-14 min-w-0 flex-1 shrink justify-between gap-1 rounded-xl px-2 text-left font-normal"
    onclick={openMap}
    ><span class="flex min-w-0 flex-col items-start"
      ><span
        data-phone-bar-title
        class="max-w-full truncate text-base leading-5 font-semibold"
        >{title}</span
      >{#if line.text}<span
          data-phone-bar-line={line.kind}
          class={[
            "max-w-full truncate text-xs leading-4",
            line.kind === "waiting"
              ? "font-medium text-brand-purple-text"
              : "text-muted-foreground",
          ]}>{line.text}</span
        >{/if}</span
    ><Icon
      icon="chevron-up"
      size={18}
      class="size-4.5 text-muted-foreground"
    /></Button
  >
  {#if write}<Button
      variant="ghost"
      data-phone-bar-write
      aria-label={here === "threads"
        ? t("Nova thread")
        : unsent !== null
          ? t("Continuar o rascunho")
          : t("Escrever mensagem")}
      class="h-14 w-14 shrink-0 rounded-xl px-0"
      onclick={pencil}
      ><span
        class="relative flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground"
        ><Icon
          icon="pencil-01"
          size={20}
          class="size-5"
        />{#if unsent !== null}<span
            data-phone-bar-draft
            class="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-brand ring-2 ring-background"
          ></span>{/if}</span
      ></Button
    >{/if}
</nav>
<PhoneRoomMap
  {presentation}
  {header}
  {layout}
  {current}
  {back}
  {panes}
  {here}
  {solo}
  {roomTitle}
  {threadName}
  {subtitle}
  {onPane}
  {onagents}
  {onstartcall}
  {onstartcallplain}
/>
