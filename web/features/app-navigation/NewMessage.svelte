<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import SheetTitle from "../../lib/studio/SheetTitle.svelte";
  import { navRow } from "../../lib/components/navRow";
  import { homeText, type HomeLanguage } from "../home/copy";
  import { fold, roomIcon, switcherDms } from "../home/model";
  import { isEmail } from "../people/model";
  import { isSmartInboxId } from "../../../shared/dm";
  import type { MeResult } from "../../../shared/schemas";
  import Badge from "../../lib/studio/Badge.svelte";
  import { contacts, matchContacts, type Contact } from "./contacts";
  import type { Snippet } from "svelte";
  import { KBD_CLASS } from "./shortcut";
  /**
   * The `+` on "Mensagens diretas". Someone from your rooms opens the DM at
   * once (a click, or Enter on the first match). The `+` on a person's row
   * adds them to a group instead (a chip each, with an x): two or more open a
   * private group conversation (src/rooms.ts openGroup, Thales e4f77560). An
   * email outside them goes as a message request with a first message, opened
   * when they accept. Your requests waiting for an answer sit under
   * "Enviados", with Cancelar.
   */
  let {
    me,
    lang,
    onconnect,
    ondismiss,
    ongroup,
    trigger,
    onroom,
    onbroadcast,
    onthread,
    onconversation,
    shortcut,
    side = "bottom",
    sheet = false,
  }: {
    me: MeResult;
    lang: HomeLanguage;
    /** Another button that opens it (the phone's home `+`), instead of the small `+`. */
    trigger?: Snippet<[{ props: Record<string, unknown> }]>;
    /** A "Nova sala" row on top: the phone's `+` makes a DM or a room (Gui #4572). */
    onroom?: (trigger?: HTMLElement) => void;
    /** A "Novo comunicado" row on top (shared/broadcast.ts): one message to many people, each in their DM with you. */
    onbroadcast?: () => void;
    /** A "Nova thread" row first (NewThreadLauncher, approved mock v2): a thread in a room you pick. */
    onthread?: () => void;
    /** A saved conversation picked from the phone's launcher. */
    onconversation?: (roomId: string) => void;
    /** The keys that open Nova thread too, shown on its row (not in the phone's sheet). */
    shortcut?: string;
    side?: "bottom" | "top";
    /** Phone: a sheet from the bottom, the screen's width, in place of the popover (Gimenes #6146, #6161). */
    sheet?: boolean;
    /** Resolves with the DM's id when it opened, or nothing when it went as a request. */
    onconnect?: (email: string, text?: string) => Promise<string | undefined>;
    ondismiss?: (email: string) => Promise<void>;
    /** Opens a private group conversation with these people (two or more): resolves with its room's id. */
    ongroup?: (emails: string[]) => Promise<string>;
  } = $props();
  const text = (key: Parameters<typeof homeText>[1], vars = {}) =>
    homeText(lang, key, vars);
  const mobileCopy = $derived(
    lang === "en"
      ? {
          title: "New conversation",
          search: "Search rooms or people",
          recent: "Recent",
          rooms: "Conversations",
          people: "People",
          thread: "In one of your rooms",
          message: "A DM or a group conversation",
          room: "With people and agents",
          broadcast: "One message to many people",
        }
      : {
          title: "Nova conversa",
          search: "Buscar sala ou pessoa",
          recent: "Recentes",
          rooms: "Conversas",
          people: "Pessoas",
          thread: "Em uma das suas salas",
          message: "Uma DM ou um grupo",
          room: "Com pessoas e agents",
          broadcast: "Uma mensagem para muitos",
        },
  );
  let open = $state(false),
    query = $state(""),
    draft = $state(""),
    target = $state<string | null>(null),
    busy = $state(false),
    sent = $state(false),
    failed = $state(false),
    picked = $state<Contact[]>([]),
    field = $state<HTMLInputElement | null>(null);
  const all = $derived(contacts(me));
  const found = $derived(
    matchContacts(
      all.filter(
        (person) => !picked.some((chip) => chip.email === person.email),
      ),
      query,
    ),
  );
  const typed = $derived(query.trim().toLowerCase());
  const conversations = $derived.by(() => {
    if (!open || !sheet || !onconversation || picked.length) return [];
    const people = new Map(switcherDms(me).map((dm) => [dm.room.id, dm]));
    const match = fold(typed);
    return me.books
      .filter((room) => !isSmartInboxId(room.id))
      .map((room) => {
        const dm = people.get(room.id);
        return {
          room,
          dm,
          title: dm?.self ? text("you") : (dm?.name ?? room.title ?? room.id),
        };
      })
      .filter(({ room, dm, title }) =>
        fold(`${title} ${dm?.email ?? ""} ${room.folder ?? ""}`).includes(
          match,
        ),
      )
      .sort(
        (a, b) =>
          (b.room.updated_at ?? b.room.opened_at ?? 0) -
          (a.room.updated_at ?? a.room.opened_at ?? 0),
      )
      .slice(0, 6);
  });
  // A message request goes to one email alone: not while you pick people for a conversation.
  const stranger = $derived(
    !picked.length &&
      isEmail(typed) &&
      typed !== me.email &&
      !all.some((person) => person.email === typed),
  );
  const waiting = $derived(me.sent.filter((request) => !request.declined));
  // In the phone's sheet the rows are as tall as the Chats list's, for the thumb.
  const row = $derived(
    navRow({
      class: sheet
        ? "min-h-14 w-full min-w-0 flex-1 text-left"
        : "w-full min-w-0 flex-1 text-left",
    }),
  );
  const avatar = $derived(sheet ? "base" : "sm");
  $effect(() => {
    if (!open) {
      query = draft = "";
      target = null;
      picked = [];
      sent = failed = false;
    }
  });
  function pick(person: Contact) {
    picked = [...picked, person];
    query = "";
    failed = sent = false;
    field?.focus();
  }
  function unpick(email: string) {
    picked = picked.filter((person) => person.email !== email);
    field?.focus();
  }
  async function group() {
    if (busy || !ongroup || picked.length < 2) return;
    busy = true;
    failed = false;
    try {
      await ongroup(picked.map((person) => person.email));
      open = false;
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
  async function go(email: string, first?: string) {
    if (busy || !onconnect) return;
    busy = true;
    failed = false;
    try {
      const id = await onconnect(email, first);
      if (id) open = false;
      else {
        sent = true;
        target = null;
        query = draft = "";
      }
    } catch {
      failed = true;
    } finally {
      busy = false;
    }
  }
  function openConversation(roomId: string) {
    open = false;
    onconversation?.(roomId);
  }
</script>

{#snippet button(props: Record<string, unknown>)}{#if trigger}{@render trigger({
      props,
    })}{:else}<IconButton
      {...props}
      size="icon-xs"
      tooltipSide="bottom"
      label={text("newMessage")}
      data-new-message><Icon icon="plus" /></IconButton
    >{/if}{/snippet}
{#snippet contactField()}
  <Input
    bind:ref={field}
    bind:value={query}
    type="text"
    inputmode="search"
    autocomplete="off"
    aria-label={sheet ? mobileCopy.search : text("newMessageHint")}
    placeholder={picked.length
      ? text("addPeople")
      : sheet
        ? mobileCopy.search
        : text("newMessageHint")}
    onkeydown={(event) => {
      if (event.key === "Backspace" && !query && picked.length) {
        unpick(picked[picked.length - 1]!.email);
        return;
      }
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (found[0]) void go(found[0].email);
      else if (stranger) target = typed;
      else if (!typed && picked.length > 1) void group();
      else if (typed && conversations[0])
        openConversation(conversations[0].room.id);
    }}
  />
{/snippet}
{#snippet actionLabel(label: string, description: string)}
  <span class="min-w-0 flex-1">
    <span class="block truncate">{label}</span>
    {#if sheet}<span class="block text-xs text-muted-foreground"
        >{description}</span
      >{/if}
  </span>
{/snippet}
{#snippet panel()}
  {#if sheet && !target}{@render contactField()}{/if}
  {#if !sheet || (!typed && !target && !picked.length)}
    {#if onthread}<button
        type="button"
        data-new-thread-row
        class={row}
        onclick={() => {
          open = false;
          onthread();
        }}
        >{#if sheet}<span
            class="grid size-10 shrink-0 place-items-center rounded-full bg-muted"
            ><Icon icon="layers-two-01" class="size-5" /></span
          >{:else}<Icon icon="layers-two-01" class="size-5 shrink-0" />{/if}
        {@render actionLabel(text("newThread"), mobileCopy.thread)}
        {#if shortcut && !sheet}<kbd class={KBD_CLASS}>{shortcut}</kbd
          >{/if}</button
      >{/if}
    {#if sheet && onconnect}<button
        type="button"
        class={row}
        onclick={() => field?.focus()}
        ><span
          class="grid size-10 shrink-0 place-items-center rounded-full bg-muted"
          ><Icon icon="message-circle-01" class="size-5" /></span
        >{@render actionLabel(text("newMessage"), mobileCopy.message)}</button
      >{/if}
    {#if onroom}<button
        type="button"
        data-new-room
        class={row}
        onclick={(event) => {
          open = false;
          onroom(event.currentTarget);
        }}
        >{#if sheet}<span
            class="grid size-10 shrink-0 place-items-center rounded-full bg-muted"
            ><Icon icon="plus" class="size-5" /></span
          >{:else}<Icon icon="plus" class="size-5 shrink-0" />{/if}
        {@render actionLabel(text("new"), mobileCopy.room)}</button
      >{/if}
    {#if onbroadcast}<button
        type="button"
        data-new-broadcast
        class={row}
        onclick={() => {
          open = false;
          onbroadcast();
        }}
        >{#if sheet}<span
            class="grid size-10 shrink-0 place-items-center rounded-full bg-muted"
            ><Icon icon="bell-01" class="size-5" /></span
          >{:else}<Icon icon="bell-01" class="size-5 shrink-0" />{/if}
        {@render actionLabel(
          text("newBroadcast"),
          mobileCopy.broadcast,
        )}</button
      >{/if}
  {/if}
  {#if !sheet || target}
    <p class="m-0 px-1 text-sm font-medium">{text("newMessage")}</p>
  {/if}
  {#if target}
    <form
      class="flex flex-col gap-2"
      onsubmit={(event) => {
        event.preventDefault();
        if (target && draft.trim()) void go(target, draft.trim());
      }}
    >
      <p class="m-0 px-1 text-sm break-words">
        {text("writeTo", { email: target })}
      </p>
      <p class="m-0 px-1 text-xs text-muted-foreground">
        {text("requestNote")}
      </p>
      <Textarea
        bind:value={draft}
        rows={3}
        maxlength={2000}
        aria-label={text("firstMessage")}
        placeholder={text("firstMessage")}
        disabled={busy}
      />
      <div class="flex justify-end gap-1">
        <Button
          variant="ghost"
          size="sm"
          type="button"
          disabled={busy}
          onclick={() => (target = null)}>{text("cancel")}</Button
        ><Button
          size="sm"
          type="submit"
          disabled={busy || !draft.trim()}
          aria-busy={busy || undefined}>{text("sendRequest")}</Button
        >
      </div>
    </form>
  {:else}
    {#if picked.length}<ul
        data-new-message-picked
        class="m-0 flex list-none flex-wrap gap-1 p-0"
      >
        {#each picked as person (person.email)}<li>
            <Badge
              variant="outline"
              size="lg"
              class="gap-1 pr-1"
              data-picked={person.email}
              ><Avatar
                subject={{
                  kind: "person",
                  email: person.email,
                  version: person.avatar,
                }}
                size="2xs"
              /><span class="max-w-40 truncate"
                >{person.name || person.email}</span
              ><button
                type="button"
                disabled={busy}
                aria-label={text("removePerson", {
                  name: person.name || person.email,
                })}
                class="flex size-4 cursor-pointer items-center justify-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed"
                onclick={() => unpick(person.email)}
                ><Icon icon="x" class="size-3" /></button
              ></Badge
            >
          </li>{/each}
      </ul>{/if}
    {#if !sheet}{@render contactField()}{/if}
    {#if picked.length && ongroup}<div class="flex flex-col gap-1">
        {#if picked.length === 1}<p
            class="m-0 px-1 text-xs text-muted-foreground"
          >
            {text("groupNote")}
          </p>{/if}
        <Button
          size="sm"
          data-new-message-confirm
          disabled={busy || picked.length < 2}
          aria-busy={busy || undefined}
          onclick={group}
          >{picked.length > 1
            ? text("createGroup", { n: picked.length })
            : text("startGroup")}</Button
        >
      </div>{/if}
    {#if sent}<p role="status" class="m-0 px-1 text-xs text-muted-foreground">
        ✓ {text("requestSent")}
      </p>{/if}
    {#if conversations.length}
      <h3 class="m-0 px-1 pt-2 text-sm font-medium">
        {typed ? mobileCopy.rooms : mobileCopy.recent}
      </h3>
      <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
        {#each conversations as { room, dm, title } (room.id)}
          <li>
            <button
              type="button"
              data-saved-conversation={room.id}
              class={row}
              disabled={busy}
              onclick={() => openConversation(room.id)}
              ><Avatar
                size={avatar}
                subject={dm
                  ? { kind: "person", email: dm.email, version: dm.version }
                  : { kind: "room", title, picture: roomIcon(room) }}
              /><span class="min-w-0 flex-1 truncate">{title}</span></button
            >
          </li>
        {/each}
      </ul>
    {/if}
    {#if sheet && found.length}<h3 class="m-0 px-1 pt-2 text-sm font-medium">
        {mobileCopy.people}
      </h3>{/if}
    <ul
      class={[
        "m-0 flex list-none flex-col gap-0.5 p-0",
        !sheet && "max-h-72 overflow-y-auto",
      ]}
    >
      {#each found as person (person.email)}<li class="flex items-center gap-1">
          <button
            type="button"
            data-contact={person.email}
            class={row}
            disabled={busy}
            onclick={() => go(person.email)}
            ><Avatar
              subject={{
                kind: "person",
                email: person.email,
                version: person.avatar,
              }}
              size={avatar}
            /><span class="min-w-0 flex-1">
              <span class="block truncate">{person.name || person.email}</span
              >{#if person.rooms.length}<span
                  class="block truncate text-xs text-muted-foreground"
                  >{text("inRooms", {
                    rooms: person.rooms.join(", "),
                  })}</span
                >{:else if person.domain}<span
                  class="block truncate text-xs text-muted-foreground"
                  >{text("sameDomain", {
                    domain: person.email.split("@")[1] ?? "",
                  })}</span
                >{/if}</span
            ></button
          >{#if ongroup}<IconButton
              size="icon-xs"
              data-add-to-group={person.email}
              disabled={busy}
              label={text("addToGroup", {
                name: person.name || person.email,
              })}
              onclick={() => pick(person)}><Icon icon="plus" /></IconButton
            >{/if}
        </li>{/each}
      {#if stranger}<li>
          <button
            type="button"
            data-contact-stranger
            class={row}
            disabled={busy}
            onclick={() => (target = typed)}
            ><Avatar
              subject={{ kind: "person", email: typed }}
              size={avatar}
            /><span class="min-w-0 flex-1 truncate"
              >{text("writeTo", { email: typed })}</span
            ></button
          >
        </li>{:else if typed && !found.length && !conversations.length}<li
          class="px-2 py-1 text-xs text-muted-foreground"
        >
          {text("noPeople")}
        </li>{/if}
    </ul>
    {#if waiting.length}<div class="border-t border-border pt-2">
        <p class="m-0 px-1 pb-1 text-xs font-medium text-muted-foreground">
          {text("sentList")}
        </p>
        <ul class="m-0 flex list-none flex-col gap-0.5 p-0">
          {#each waiting as request (request.email)}<li
              data-sent-request={request.email}
              class="flex items-center gap-2 px-2 py-1"
            >
              <Avatar
                subject={{ kind: "person", email: request.email }}
                size="sm"
              /><span class="min-w-0 flex-1"
                ><span class="block truncate text-sm">{request.email}</span
                ><span class="block truncate text-xs text-muted-foreground"
                  >{text("waitingAnswer")}</span
                ></span
              ><Button
                variant="ghost"
                size="xs"
                disabled={busy || !ondismiss}
                onclick={() => ondismiss?.(request.email)}
                >{text("cancel")}</Button
              >
            </li>{/each}
        </ul>
      </div>{/if}
  {/if}
  {#if failed}<p role="alert" class="m-0 px-1 text-xs text-destructive-text">
      {text(picked.length > 1 ? "groupFailed" : "connectFailed")}
    </p>{/if}
{/snippet}
{#if sheet}
  {@render button({
    "aria-haspopup": "dialog",
    "aria-expanded": open,
    onclick: () => (open = true),
  })}
  <Drawer bind:open>
    <DrawerContent
      side="bottom"
      fill="screen"
      closeLabel={text("close")}
      data-new-message-panel
      data-new-message-sheet
      class="font-sans"
    >
      <div
        class="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3 pb-3"
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          class="justify-self-start"
          onclick={() => (open = false)}>{text("cancel")}</Button
        >
        <SheetTitle class="text-base">{mobileCopy.title}</SheetTitle>
      </div>
      <div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-4 pb-3">
        {@render panel()}
      </div>
    </DrawerContent>
  </Drawer>
{:else}
  <Popover bind:open>
    <PopoverTrigger>
      {#snippet child({ props })}{@render button(props)}{/snippet}
    </PopoverTrigger>
    <PopoverContent
      {side}
      align="end"
      sideOffset={6}
      data-new-message-panel
      class="flex w-80 max-w-[calc(100vw-16px)] flex-col gap-2 p-2 font-sans"
    >
      {@render panel()}
    </PopoverContent>
  </Popover>
{/if}
