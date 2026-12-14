<script lang="ts">
  import { tick, untrack } from "svelte";
  import { isGroupBook } from "../room-scope/groupBook";
  import { CALL_THREAD } from "../../../shared/call";
  import type { Room } from "../../../shared/room";
  import type { SidebarBridge } from "../../app/sidebar";
  import { suggestionAt, threadTitle } from "../room-sidebar/model";
  import type { RoomMutations } from "../room-sidebar/session";
  import EpicActions from "../room-sidebar/EpicActions.svelte";
  import MutationStatus from "../room-sidebar/MutationStatus.svelte";
  import { dmPeer } from "../room-scope/model";
  import PersonAvatar from "../../lib/components/PersonAvatar.svelte";
  import GroupAvatar from "../../lib/components/GroupAvatar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { localTimes } from "../chat/time";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { ApplicationRoomList } from "../application/shellTypes";
  import { targetHref } from "../home/model";
  import {
    canRenameThread,
    renamedTitle,
    renameThread,
  } from "../room-sidebar/threadActions";
  /**
   * The desktop top bar's title: what fills the middle. The room's name is in
   * the sidebar's header, so the bar names only the view: "Sala principal"
   * (a DM: the other person), the open epic or suggestion, or a full view
   * (the board). An epic's status follows its title (EpicActions;
   * Gimenes #3975), and its menu pins the epic (the epic list has no menu).
   * A member clicks the epic's title to rename it in place: Enter or a click
   * away saves, Esc puts the old title back (the phone renames from ⋮).
   */
  let {
    room,
    thread,
    owner,
    vb,
    quietLabel = true,
    list,
    roomIcon = null,
    lang = "pt",
  }: {
    room: Room;
    thread: string;
    owner: RoomMutations;
    vb: SidebarBridge;
    /** Show "Sala principal" in a room's main thread; the header leaves it out where the room's actions stand. */
    quietLabel?: boolean;
    /** Beside the Home's list (no room sidebar names the room): the room's name (a link to the room) before the title and, right after
     *  the title, ↗ to the whole conversation in the room (Gimenes, #1175). Its Done moves the list on. */
    list?: ApplicationRoomList;
    roomIcon?: string | null;
    lang?: "pt" | "en";
  } = $props();
  const t = $derived(vb.t);
  const peer = $derived(dmPeer(room));
  const epic = $derived(room.epics.find((item) => item.id === thread));
  const suggestion = $derived(suggestionAt(room, thread));
  // A DM's own conversation is the person; a room's main thread (or a thread
  // that is gone) is a quiet label, not a second copy of the room's name.
  const person = $derived(!epic && !suggestion ? peer : null);
  // A group conversation's own conversation is its people, like a DM's person (book.group, from /api/me).
  const group = $derived(
    !epic &&
      !suggestion &&
      !room.book.dm &&
      isGroupBook(room.book) &&
      thread === "main",
  );
  // The epic as drawn: a rename in flight shows at once (RoomMutations).
  const edits = untrack(() => owner.edits);
  const drawn = $derived.by(() => {
    void $edits;
    return epic ? owner.drawn(epic) : undefined;
  });
  const title = $derived(
    person || group
      ? room.book.title
      : thread === CALL_THREAD
        ? t("Chat da call")
        : drawn
          ? localTimes(drawn.title)
          : (threadTitle(room, thread) ?? t("Sala principal")),
  );
  const renamable = $derived(!!epic && canRenameThread(room, thread));
  let editing = $state(false),
    draft = $state(""),
    field = $state<HTMLInputElement | null>(null),
    trigger = $state<HTMLButtonElement | null>(null);
  // Another thread, or the right to rename gone: the field closes without saving.
  $effect(() => {
    void thread;
    if (!renamable) editing = false;
    return () => (editing = false);
  });
  async function startEdit() {
    if (!renamable) return;
    draft = title ?? "";
    editing = true;
    await tick();
    field?.focus();
    field?.select();
  }
  function stopEdit(save: boolean) {
    if (!editing) return;
    editing = false;
    const next = save ? renamedTitle(draft, title ?? "") : null;
    if (next && epic)
      void renameThread(owner, epic, next, (text) => vb.notice?.(text), t);
  }
  const quiet = $derived(!epic && !suggestion && !person && !group);
  // A DM or a group conversation is the room already: no room name before it and no ↗.
  const crumb = $derived(!!list && !person && !group);
  // The face beside the title: the epic's owner, or the DM's person.
  const face = $derived((epic ? epic.owner : person) ?? undefined);
</script>

<div
  data-room-bar-title
  class="@container flex min-w-0 flex-1 items-center gap-1 font-sans text-sm text-foreground"
>
  {#if crumb}<!-- The room's icon and name link to the room itself, its main view without the list (Gimenes). --><a
      data-nav
      data-inbox-crumb-link
      href={targetHref({ roomId: room.id })}
      class="flex min-w-0 max-w-56 shrink cursor-pointer items-center rounded-md text-muted-foreground no-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
      ><RoomAvatar
        title={room.book.title}
        icon={roomIcon}
        {lang}
        size="xs"
        surface="background"
      /><span data-inbox-crumb-room class="min-w-0 truncate pl-1"
        >{room.book.title}</span
      ></a
    ><span aria-hidden="true" class="shrink-0 text-subtle-foreground">›</span
    >{/if}
  {#if !quiet || quietLabel || crumb}<h2
      data-thread-title
      {title}
      class={[
        "m-0 flex min-w-0 items-center gap-2 pl-1 text-sm font-medium",
        quiet && "text-muted-foreground",
      ]}
    >
      {#if group}<GroupAvatar
          people={room.members
            .filter((email) => email !== room.me)
            .map((email) => ({ email, version: vb.avatarVersion(email) }))}
          label={room.book.title ?? ""}
          size="xs"
          surface="background"
        />{:else if epic || person}<PersonAvatar
          email={face}
          version={face ? vb.avatarVersion(face) : undefined}
          class="size-6"
        />{/if}{#if editing}<!-- The field takes the button's box: same padding and gap, the pencil kept but invisible, so nothing moves on x (Gimenes #12170). No ring, border or background: plain text with a caret (Gimenes #12175). --><span
          data-thread-title-field
          class="-mx-1 flex h-6 min-w-0 items-center gap-1 px-1"
          ><input
            bind:this={field}
            bind:value={draft}
            data-thread-title-input
            aria-label={t("Nome da thread")}
            maxlength={200}
            autocomplete="off"
            class="m-0 h-6 min-w-2 max-w-full rounded-none border-0 bg-transparent p-0 font-sans text-sm font-medium text-foreground [field-sizing:content] outline-none"
            onkeydown={(event) => {
              if (event.isComposing) return;
              if (event.key === "Enter") {
                event.preventDefault();
                stopEdit(true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                stopEdit(false);
                void tick().then(() => trigger?.focus());
              }
            }}
            onblur={() => stopEdit(true)}
          /><Icon icon="pencil-01" size={14} class="invisible shrink-0" /></span
        >{:else if renamable}<button
          bind:this={trigger}
          type="button"
          data-thread-title-edit
          title={t("{title} · clique para renomear", { title: title ?? "" })}
          class="group -mx-1 flex h-6 min-w-0 cursor-text items-center gap-1 rounded-md border-0 bg-transparent px-1 font-sans text-sm font-medium text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => void startEdit()}
          ><span class="truncate">{title}</span><Icon
            icon="pencil-01"
            size={14}
            class="shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
          /></button
        >{:else}<span class="truncate">{title}</span>{/if}
    </h2>{/if}
  {#if crumb && list}<!-- Right after the thread's title, outside its truncation: it never shrinks or hides. --><IconButton
      data-inbox-open-room
      label={t("Ver a conversa inteira na sala")}
      size="icon-xs"
      tooltipSide="bottom"
      class="-ml-0.5 shrink-0 text-muted-foreground"
      onclick={() => list.onroom()}
      ><Icon icon="link-external-01" size={13} /></IconButton
    >{/if}
  {#if suggestion}<span
      class="min-w-0 shrink-[2] truncate text-xs text-muted-foreground"
      >✦ {t("sugestão do @vibe")}</span
    >{/if}
  {#if epic}<EpicActions
      {epic}
      {owner}
      {t}
      ondone={list ? () => list.ondone(epic.id) : undefined}
    />{/if}
  <MutationStatus {owner} {t} />
</div>
