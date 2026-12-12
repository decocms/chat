<script lang="ts">
  // The rail cube's hover list on a computer (Gui, 2026-12-12): your threads of every room at a glance, from any room,
  // and a click goes straight to the thread. The Inbox's rows and order (ThreadInbox, threadInbox.ts) in a small
  // popover over the page: nothing moves under it. The cube still goes home on a click; → on the cube opens the list
  // from the keyboard, Esc closes it.
  import { untrack, type Snippet } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import { personVersion, roomIcon } from "../home/model";
  import type { BrowserApplicationServices } from "./browser";
  import type { ApplicationInbox } from "./inbox";
  import ThreadInbox from "./ThreadInbox.svelte";
  import { threadInboxRows } from "./threadInbox";
  import { createThreadsHover } from "./threadsHover";
  let {
    owner,
    services,
    off = false,
    ago,
    cube,
  }: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
    /** The Inbox's list is already in the sidebar: no second copy of it. */
    off?: boolean;
    ago: (ts: number) => string;
    /** The rail's cube; spread the props on its button. */
    cube: Snippet<[Record<string, unknown>]>;
  } = $props();
  const hover = untrack(() => createThreadsHover(services, owner)),
    hoverView = hover.state,
    inbox = untrack(() => owner.state),
    done = untrack(() => owner.done),
    personal = untrack(() => services.personal.state),
    application = untrack(() => services.state),
    t = untrack(() => services.t);
  let open = $state(false),
    keyboard = $state(false),
    clickedAt = -Infinity;
  const list = $derived($inbox.binding ? $inbox : $hoverView);
  const rows = $derived(
    threadInboxRows(list.threads, $personal.me).filter(
      (row) => !$done.has(row.key),
    ),
  );
  const icons = $derived(
    new Map(
      ($personal.me?.books ?? []).map((room) => [room.id, roomIcon(room)]),
    ),
  );
  const selected = $derived.by(() => {
    const route = $application.route;
    return route.kind === "room"
      ? `${route.target.roomId}/${route.target.thread || "main"}`
      : null;
  });
  const report = (did: "open" | "click") =>
    // Best effort: a number that is lost costs the person nothing.
    void services.personal.api.threadsHover(did).catch(() => undefined);
  function show(next: boolean) {
    // A click on the cube went home: no hover list over it. The page draws the home under a still pointer, which the
    // browser reports as a new pointerenter, so it is a time, not "until the pointer leaves".
    if (next && (off || (!keyboard && Date.now() - clickedAt < 1000))) return;
    if (next === open) return;
    open = next;
    if (!next) return;
    void hover.read();
    report("open");
  }
  function leave(target: Parameters<typeof services.actions.navigate>[0]) {
    keyboard = false;
    open = false;
    services.actions.navigate(target);
  }
  const retry = () => {
    const binding = $inbox.binding;
    void (binding ? owner.refresh(binding) : hover.read(true));
  };
</script>

<Popover bind:open={() => open && !off, show}
  ><PopoverTrigger openOnHover openDelay={150} closeDelay={150}>
    {#snippet child({ props })}{@render cube({
        ...props,
        tooltip: off,
        "data-threads-hover-trigger": "",
        "aria-keyshortcuts": "ArrowRight",
        // The cube's own click (home), never the popover's toggle.
        onclick: () => {
          clickedAt = Date.now();
          open = false;
          services.actions.home();
        },
        onkeydown: (event: KeyboardEvent) => {
          if (event.key !== "ArrowRight") return;
          event.preventDefault();
          keyboard = true;
          show(true);
        },
      })}{/snippet}
  </PopoverTrigger><PopoverContent
    side="right"
    align="start"
    sideOffset={8}
    collisionPadding={8}
    aria-label={t("Suas threads")}
    data-threads-hover
    class="flex max-h-(--bits-popover-content-available-height) w-80 flex-col p-0"
    onOpenAutoFocus={(event) => {
      // A hover never takes the focus from where you type; → does.
      if (!keyboard) event.preventDefault();
    }}
    onCloseAutoFocus={(event) => {
      if (!keyboard) event.preventDefault();
      keyboard = false;
    }}
    ><h2 class="m-0 px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">
      {t("Suas threads")}
    </h2>
    <div class="max-h-128 min-h-0 overflow-y-auto overscroll-contain">
      {#if list.phase === "error" && !rows.length}<div class="p-2">
          <ErrorState
            title={t("Não foi possível carregar suas threads.")}
            compact
            onretry={retry}
            retryLabel={t("Tentar de novo")}
          />
        </div>{:else}<ThreadInbox
          {rows}
          me={$personal.me?.email ?? ""}
          loading={!rows.length &&
            (list.phase === "loading" || list.phase === "idle")}
          {selected}
          {t}
          {ago}
          tips={false}
          lang={services.language === "en" ? "en" : "pt"}
          name={(email) => email.split("@")[0] ?? email}
          avatarVersion={(email) => personVersion($personal.me ?? null, email)}
          roomIcon={(id) => icons.get(id) || null}
          onopen={(row) => {
            report("click");
            leave({ roomId: row.item.book_id, thread: row.item.thread });
          }}
          empty={t("Nada pra você agora.")}
        />{/if}
    </div>
    <div class="border-t border-border p-1">
      <Button
        variant="ghost"
        size="sm"
        class="w-full justify-start"
        onclick={() => leave("/?inbox")}>{t("Abrir Inbox")}</Button
      >
    </div></PopoverContent
  ></Popover
>
