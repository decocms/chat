<script lang="ts">
  import { untrack } from "svelte";
  import Avatar from "../../lib/components/Avatar.svelte";
  import FilterChip from "../../lib/components/FilterChip.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import { studioType } from "../../lib/components/type";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import TooltipProvider from "../../lib/studio/TooltipProvider.svelte";
  import { cn } from "../../lib/studio/utils";
  import RailButton from "../app-navigation/RailButton.svelte";
  import RailRoom from "../app-navigation/RailRoom.svelte";
  import RoomRow from "../app-navigation/RoomRow.svelte";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import type { ApplicationLanguage } from "../application/copy";
  import { orgsText, type OrgsCopyKey } from "./copy";
  import ExternalBadge from "./ExternalBadge.svelte";
  import {
    GUEST_ORGS,
    ME,
    MESSAGES,
    ONE_ORG,
    ORGS,
    PEOPLE,
    ROOMS,
    railBook,
  } from "./fixtures";
  import InviteExternalNotice from "./InviteExternalNotice.svelte";
  import {
    defaultOrgId,
    externalsIn,
    isExternal,
    orgOf,
    roomsOfOrg,
    showsOrgs,
    splitInvites,
    studioOrgUrl,
    type Org,
    type OrgRoom,
  } from "./model";
  import NewRoomOrgFields from "./NewRoomOrgFields.svelte";
  import OrgFilter from "./OrgFilter.svelte";
  import OrgMark from "./OrgMark.svelte";
  import YourOrgs from "./YourOrgs.svelte";

  /**
   * The orgs preview (`?preview=orgs`, Rafael): the chat's navigation, a room, Equipe and the dialogs that change
   * with orgs, drawn from fixtures.ts with the app's own parts. Nothing is saved. URL params pick a state for the
   * screens (scripts/orgs-preview-browser.ts): `scenario=one`, `room=<id>`, `view=list|room|team` (phone),
   * `open=create|invite|orgs|filter|card`, `theme=light|dark`, `lang=pt|en`.
   */
  let {
    lang: initialLang,
    studioOrigin,
  }: { lang: ApplicationLanguage; studioOrigin: string } = $props();
  const params = new URLSearchParams(location.search);
  let lang = $state<ApplicationLanguage>(
    params.get("lang") === "en"
      ? "en"
      : params.get("lang") === "pt"
        ? "pt"
        : untrack(() => initialLang),
  );
  const text = (key: OrgsCopyKey, vars?: Record<string, string | number>) =>
    orgsText(lang, key, vars);

  let scenario = $state<"many" | "one">(
    params.get("scenario") === "one" ? "one" : "many",
  );
  let rooms = $state<OrgRoom[]>(ROOMS.map((room) => ({ ...room })));
  const orgs = $derived(scenario === "one" ? ONE_ORG : ORGS);
  /** Your orgs and the orgs where you are only a guest: every room's org can be named. */
  const known = $derived([...orgs, ...GUEST_ORGS]);
  const visible = $derived(
    scenario === "one"
      ? rooms.filter((room) => room.orgId === "org-deco")
      : rooms,
  );
  const multi = $derived(showsOrgs(orgs));
  let filter = $state<string | null>(null);
  const shown = $derived(roomsOfOrg(visible, multi ? filter : null));
  let currentId = $state(params.get("room") ?? "r-aurora-site");
  const current = $derived(
    visible.find((room) => room.id === currentId) ?? visible[0]!,
  );
  const org = $derived(orgOf(known, current));
  const orgName = (o: Org | null) =>
    !o ? "" : o.personal ? text("personal") : o.name;
  const external = (email: string, room: OrgRoom = current) =>
    isExternal(email, room, orgOf(known, room), PEOPLE);
  const externals = $derived(externalsIn(current, org, PEOPLE));
  const meExternal = $derived(external(ME));
  const nameOf = (email: string) =>
    PEOPLE.find((p) => p.email === email)?.name ?? email;
  const counts = $derived(
    Object.fromEntries(
      known.map((o) => [
        o.id,
        visible.filter((room) => room.orgId === o.id).length,
      ]),
    ),
  );
  /** The filter lists your orgs, then the orgs where you are a guest, when you have rooms there. */
  const filterOrgs = $derived(known.filter((o) => (counts[o.id] ?? 0) > 0));

  let view = $state<"list" | "room" | "team">(
    params.get("view") === "room"
      ? "room"
      : params.get("view") === "team"
        ? "team"
        : "list",
  );
  const opening = params.get("open");
  let createOpen = $state(opening === "create"),
    inviteOpen = $state(opening === "invite"),
    orgsOpen = $state(opening === "orgs"),
    filterOpen = $state(opening === "filter"),
    card = $state<number | null>(opening === "card" ? 2 : null);

  let theme = $state<"light" | "dark">(
    params.get("theme") === "dark"
      ? "dark"
      : params.get("theme") === "light"
        ? "light"
        : matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light",
  );
  $effect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = lang === "en" ? "en" : "pt-BR";
  });

  function openRoom(id: string) {
    currentId = id;
    view = "room";
    card = null;
  }
  function openMain(o: Org) {
    if (o.mainRoomId) openRoom(o.mainRoomId);
  }

  // Nova sala: the org starts on the open room's org (defaultOrgId).
  let draftName = $state(""),
    draftOrg = $state(""),
    draftOpen = $state(true);
  $effect(() => {
    if (createOpen) {
      draftOrg =
        defaultOrgId(orgs, visible, orgs.includes(org!) ? current : null) ??
        orgs[0]!.id;
      draftOpen = !orgs.find((o) => o.id === draftOrg)?.personal;
    }
  });
  function create(event: SubmitEvent) {
    event.preventDefault();
    const title = draftName.trim() || text("namePlaceholder");
    const id = `r-new-${rooms.length}`;
    rooms.push({
      id,
      title,
      orgId: multi ? draftOrg : "org-deco",
      openToOrg: draftOpen,
      members: [ME],
    });
    draftName = "";
    createOpen = false;
    openRoom(id);
  }

  // Convidar: the chips, as the real invite dialog draws them, with the room's org deciding who is external.
  let invites = $state<string[]>(["eva@aurora.test", "nina@agencia.test"]),
    inviteDraft = $state("");
  const split = $derived(splitInvites(invites, current, org, PEOPLE));
  function addInvite() {
    for (const part of inviteDraft.split(/[,\s]+/)) {
      const email = part.trim().toLowerCase();
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !invites.includes(email))
        invites.push(email);
    }
    inviteDraft = "";
  }
  function send() {
    const room = rooms.find((r) => r.id === current.id);
    if (room) room.members = [...room.members, ...invites];
    invites = [];
    inviteOpen = false;
  }

  const messages = $derived(MESSAGES[current.id] ?? []);
  const members = $derived(current.members.filter((e) => !external(e)));
  const railOrg = (room: OrgRoom) => {
    if (!multi) return null;
    const o = orgOf(known, room);
    if (!o) return null;
    const parts = [orgName(o)];
    if (o.mainRoomId === room.id) parts.push(text("mainRoom"));
    if (external(ME, room)) parts.push(text("externalYou"));
    return { org: { name: orgName(o), logo: o.logo }, line: parts.join(" · ") };
  };
  const externalHint = $derived(text("externalHint", { org: orgName(org) }));
</script>

{#snippet person(email: string)}<li
    class="flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm"
    data-team-member={email}
  >
    <Avatar subject={{ kind: "person", email }} size="xs" class="size-6" />
    <span class="min-w-0 truncate">{nameOf(email)}</span>
    {#if email === ME}<span class="-ml-1 text-xs text-muted-foreground"
        >{text("you")}</span
      >{/if}
    <span class="flex-1"></span>
    {#if external(email)}<ExternalBadge
        label={text("external")}
        hint={externalHint}
      />{/if}
  </li>{/snippet}

{#snippet orgCrumb()}{#if multi && org}<span
      class="flex min-w-0 shrink items-center gap-1 font-normal text-muted-foreground"
      data-room-org-crumb
      ><OrgMark org={{ name: orgName(org), logo: org.logo }} /><Icon
        icon="chevron-right"
        size={14}
        class="shrink-0 text-subtle-foreground"
      /></span
    >{/if}{/snippet}

<TooltipProvider>
  <div
    class={cn(
      studioType,
      "flex h-dvh flex-col bg-background text-sm text-foreground",
    )}
    data-orgs-preview
  >
    <!-- The preview's own bar: not part of the design. -->
    <div
      class="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3"
    >
      <Badge variant="brand">Preview</Badge>
      <span class="min-w-0 truncate font-semibold max-md:hidden"
        >{text("previewTitle")}</span
      >
      <span class="min-w-0 truncate text-xs text-muted-foreground max-md:hidden"
        >{text("previewHint")}</span
      >
      <span class="flex-1"></span>
      <div role="tablist" class="flex items-center gap-1" data-scenario>
        <FilterChip
          active={scenario === "many"}
          onclick={() => {
            scenario = "many";
            currentId = "r-aurora-site";
          }}>{text("scenarioMany")}</FilterChip
        >
        <FilterChip
          active={scenario === "one"}
          onclick={() => {
            scenario = "one";
            filter = null;
            currentId = "r-deco-design";
          }}>{text("scenarioOne")}</FilterChip
        >
      </div>
      <IconButton
        label={text("theme")}
        tooltipSide="bottom"
        onclick={() => (theme = theme === "dark" ? "light" : "dark")}
        ><Icon icon={theme === "dark" ? "sun" : "moon-01"} /></IconButton
      >
      <Button
        variant="ghost"
        size="xs"
        aria-label={text("language")}
        onclick={() => (lang = lang === "en" ? "pt" : "en")}
        ><Icon icon="globe-02" />{lang === "en" ? "PT" : "EN"}</Button
      >
    </div>

    <div class="flex min-h-0 flex-1">
      <!-- Desktop: the rail, every room you can open, in your order, whatever its org. -->
      <nav
        aria-label={text("rooms")}
        data-orgs-rail
        class="flex w-14 shrink-0 flex-col items-center gap-2.5 bg-sidebar px-2 py-2 max-md:hidden"
      >
        <RailButton label="Inbox"
          ><Icon icon="inbox-01" class="size-5" /></RailButton
        >
        {#if multi}<OrgFilter
            orgs={filterOrgs}
            {counts}
            bind:value={filter}
            bind:open={filterOpen}
            {text}
            onmain={openMain}
          />{/if}
        <span aria-hidden="true" class="h-px w-6 shrink-0 bg-sidebar-border"
        ></span>
        <div
          role="list"
          class="flex min-h-0 flex-1 flex-col items-center gap-2.5 overflow-y-auto py-0.5"
        >
          {#each shown as room, index (room.id)}<RailRoom
              room={railBook(room, index)}
              {lang}
              now={0}
              selected={room.id === current.id}
              org={railOrg(room)}
              onnavigate={({ roomId }) => openRoom(roomId)}
            />{/each}
        </div>
        <RailButton
          icon="plus"
          label={text("newRoom")}
          data-orgs-new
          onclick={() => (createOpen = true)}
        />
        <span aria-hidden="true" class="h-px w-6 shrink-0 bg-sidebar-border"
        ></span>
        <RailButton
          label={text("yourOrgs")}
          data-orgs-account
          onclick={() => (orgsOpen = true)}
          ><Avatar
            subject={{ kind: "person", email: ME }}
            size="sm"
            aria-hidden="true"
          /></RailButton
        >
      </nav>

      <!-- Phone: Salas, the same rooms, with the org filter as the sidebar's pills. -->
      <section
        class={cn(
          "flex min-w-0 flex-1 flex-col md:hidden",
          view !== "list" && "hidden",
        )}
        data-orgs-phone-list
      >
        <div class="flex h-13 shrink-0 items-center gap-2 px-3">
          <h1 class="m-0 min-w-0 flex-1 truncate text-lg font-semibold">
            {text("rooms")}
          </h1>
          <IconButton
            label={text("newRoom")}
            onclick={() => (createOpen = true)}><Icon icon="plus" /></IconButton
          >
          <IconButton label={text("yourOrgs")} onclick={() => (orgsOpen = true)}
            ><Avatar
              subject={{ kind: "person", email: ME }}
              size="xs"
              aria-hidden="true"
            /></IconButton
          >
        </div>
        {#if multi}<div
            role="tablist"
            aria-label={text("filterOrgs")}
            class="flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-2"
          >
            <FilterChip active={!filter} onclick={() => (filter = null)}
              >{text("allOrgs")}</FilterChip
            >
            {#each filterOrgs as o (o.id)}<FilterChip
                active={filter === o.id}
                class="gap-1 pl-1"
                onclick={() => (filter = o.id)}
                ><OrgMark
                  org={{ name: orgName(o), logo: o.logo }}
                /></FilterChip
              >{/each}
          </div>{/if}
        <ul
          class="m-0 min-h-0 flex-1 list-none space-y-0.5 overflow-y-auto p-0 px-1"
        >
          {#each shown as room (room.id)}{@const o = orgOf(known, room)}
            <li>
              <RoomRow
                href={`?preview=orgs&room=${room.id}`}
                label={room.title}
                meta={multi && o
                  ? [
                      orgName(o),
                      ...(external(ME, room) ? [text("externalYou")] : []),
                    ].join(" · ")
                  : (MESSAGES[room.id]?.at(-1)?.text ?? "")}
                variant="list"
                selected={room.id === current.id}
                onopen={() => openRoom(room.id)}
                >{#snippet leading()}<RoomAvatar
                    title={room.title}
                    {lang}
                    size="base"
                    surface="background"
                  />{/snippet}</RoomRow
              >
            </li>{/each}
        </ul>
      </section>

      <!-- The room: the org in the top bar's crumb, the externals' chip, and the notice under the bar. -->
      <main
        class={cn(
          "flex min-w-0 flex-1 flex-col",
          view !== "room" && "max-md:hidden",
        )}
        data-orgs-room={current.id}
      >
        <header
          class="flex h-13 shrink-0 items-center gap-2 border-b border-border px-3"
        >
          <IconButton
            label={text("back")}
            class="md:hidden"
            onclick={() => (view = "list")}
            ><Icon icon="arrow-left" /></IconButton
          >
          <div class="flex min-w-0 flex-1 flex-col">
            <div
              class="flex min-w-0 items-center gap-1 text-base leading-5 font-semibold max-md:hidden"
            >
              {@render orgCrumb()}<span class="min-w-0 truncate"
                >{current.title}</span
              >
              {#if org?.mainRoomId === current.id}<Badge
                  variant="muted"
                  size="sm"
                  class="ml-1"><Icon icon="home-02" />{text("mainRoom")}</Badge
                >{/if}
            </div>
            <span
              class="min-w-0 truncate text-base leading-5 font-semibold md:hidden"
              >{current.title}</span
            >
            {#if multi && org}<span
                class="min-w-0 truncate text-xs leading-4 text-muted-foreground md:hidden"
                >{orgName(org)}{meExternal
                  ? ` · ${text("externalYou")}`
                  : ""}</span
              >{/if}
          </div>
          {#if externals.length}<Button
              variant="outline"
              size="xs"
              data-room-externals
              onclick={() => (view = "team")}
              ><Icon icon="globe-01" />{externals.length === 1
                ? text("externalHere")
                : text("externalsHere", { n: externals.length })}</Button
            >{/if}
          <Button
            variant="outline"
            size="xs"
            class="md:hidden"
            onclick={() => (view = "team")}
            ><Icon icon="users-01" />{text("team")}</Button
          >
          <IconButton
            label={text("invite", { room: current.title })}
            onclick={() => (inviteOpen = true)}
            ><Icon icon="user-plus-01" /></IconButton
          >
        </header>
        {#if meExternal && org}<p
            class="m-0 flex shrink-0 items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground"
            data-room-you-external
          >
            <Icon icon="globe-01" size={14} class="shrink-0" />{text(
              "externalYouHint",
              { org: orgName(org) },
            )}
          </p>{:else if externals.length && org}<p
            class="m-0 flex shrink-0 items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground"
            data-room-external-notice
          >
            <Icon icon="globe-01" size={14} class="shrink-0" />{text(
              "externalsNotice",
              { org: orgName(org) },
            )}
          </p>{/if}
        <ol
          class="m-0 flex min-h-0 flex-1 list-none flex-col justify-end gap-1 overflow-y-auto p-0 py-3"
        >
          {#each messages as m (m.id)}<li class="flex gap-3 px-4 py-1.5">
              <span class="relative flex shrink-0 self-start">
                {#if m.agent}<Avatar
                    subject={{ kind: "agent", via: m.agent }}
                    size="base"
                  /><Avatar
                    subject={{ kind: "person", email: m.author }}
                    size="xs"
                    class="absolute -right-1.5 -bottom-1.5 size-5 ring-2 ring-background"
                  />{:else}<Avatar
                    subject={{ kind: "person", email: m.author }}
                    size="base"
                  />{/if}
              </span>
              <div class="min-w-0 flex-1">
                <div
                  class="flex min-h-5 flex-wrap items-center gap-x-2 text-xs text-muted-foreground"
                  data-message-author={m.author}
                >
                  <Popover
                    open={card === m.id}
                    onOpenChange={(open) => (card = open ? m.id : null)}
                  >
                    <PopoverTrigger>
                      {#snippet child({ props })}<button
                          {...props}
                          type="button"
                          aria-label={text("card", { name: nameOf(m.author) })}
                          class="cursor-pointer border-0 bg-transparent p-0 font-sans text-sm font-semibold text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                          >{m.agent ? `@${m.agent}` : nameOf(m.author)}</button
                        >{/snippet}
                    </PopoverTrigger>
                    <PopoverContent
                      side="bottom"
                      align="start"
                      data-person-card={m.author}
                      class={cn(studioType, "flex w-72 flex-col gap-3 p-4")}
                    >
                      {@const theirs = PEOPLE.find(
                        (p) => p.email === m.author,
                      )?.orgIds.map((id) => known.find((o) => o.id === id))}
                      <div class="flex items-center gap-3">
                        <Avatar
                          subject={{ kind: "person", email: m.author }}
                          size="lg"
                        />
                        <div class="flex min-w-0 flex-col">
                          <span class="truncate text-base font-semibold"
                            >{nameOf(m.author)}</span
                          >
                          <span class="truncate text-xs text-muted-foreground"
                            >{m.author}</span
                          >
                        </div>
                      </div>
                      <ul
                        class="m-0 flex list-none flex-col gap-1.5 p-0 text-xs"
                      >
                        {#each theirs ?? [] as o (o?.id)}{#if o}<li
                              class="flex items-center gap-2 text-muted-foreground"
                            >
                              <OrgMark
                                org={{ name: orgName(o), logo: o.logo }}
                              />
                              <span class="truncate"
                                >· {text("memberOf", { org: orgName(o) })}</span
                              >
                            </li>{/if}{/each}
                        {#if external(m.author)}<li
                            class="flex items-center gap-2 text-muted-foreground"
                          >
                            <ExternalBadge label={text("external")} />
                            <span class="truncate">{text("externalIn")}</span>
                          </li>{/if}
                      </ul>
                    </PopoverContent>
                  </Popover>
                  {#if m.agent}<span>{text("agent")} · {nameOf(m.author)}</span
                    >{/if}
                  {#if external(m.author)}<ExternalBadge
                      label={text("external")}
                      hint={externalHint}
                    />{/if}
                  <time>{m.time}</time>
                </div>
                <p class="m-0 text-sm leading-5 break-words">{m.text}</p>
              </div>
            </li>{/each}
        </ol>
        <div class="shrink-0 px-3 pb-3">
          <Textarea
            rows={2}
            disabled
            placeholder={text("composer", { room: current.title })}
            class="resize-none"
          />
        </div>
      </main>

      <!-- Equipe: the room's org members first, then the externals, each with the badge. -->
      <aside
        aria-label={text("team")}
        data-orgs-team
        class={cn(
          "w-80 shrink-0 flex-col gap-1 overflow-y-auto border-l border-border bg-sidebar p-2 max-md:w-full max-md:border-l-0",
          view === "team" ? "flex" : "hidden md:flex",
        )}
      >
        <div class="flex h-9 items-center gap-1 md:hidden">
          <IconButton label={text("back")} onclick={() => (view = "room")}
            ><Icon icon="arrow-left" /></IconButton
          >
          <span class="truncate font-semibold">{text("team")}</span>
        </div>
        <SectionHeader
          title={org && !org.personal
            ? text("members", { org: orgName(org) })
            : text("team")}
        >
          {#snippet action()}<IconButton
              label={text("invite", { room: current.title })}
              onclick={() => (inviteOpen = true)}
              ><Icon icon="plus" /></IconButton
            >{/snippet}
        </SectionHeader>
        <ul class="m-0 list-none space-y-0.5 p-0">
          {#each members as email (email)}{@render person(email)}{/each}
        </ul>
        {#if externals.length}<div class="mt-3">
            <SectionHeader
              title={`${text("externals")} · ${externals.length}`}
            />
          </div>
          <ul class="m-0 list-none space-y-0.5 p-0">
            {#each externals as email (email)}{@render person(email)}{/each}
          </ul>{/if}
        {#if multi && org && !org.personal && !meExternal}<div
            class="mt-auto pt-3"
          >
            <Button
              variant="ghost"
              size="sm"
              class="w-full justify-start text-muted-foreground"
              href={studioOrgUrl(studioOrigin, org)}
              target="_blank"
              rel="noopener"
              ><OrgMark
                org={{ name: orgName(org), logo: org.logo }}
                bare
              />{text("manageInStudio")}<Icon
                icon="link-external-01"
                class="ml-auto"
              /></Button
            >
          </div>{/if}
      </aside>
    </div>
  </div>

  <TitledDialog
    bind:open={createOpen}
    title={text("newRoom")}
    description={multi ? text("newRoomHint") : undefined}
    closeLabel={text("close")}
  >
    <form class="flex flex-col gap-3" data-orgs-create onsubmit={create}>
      <div class="flex flex-col gap-1.5">
        <Label for="orgs-room-name">{text("name")}</Label>
        <Input
          id="orgs-room-name"
          bind:value={draftName}
          placeholder={text("namePlaceholder")}
          maxlength={120}
        />
      </div>
      {#if draftOrg}<NewRoomOrgFields
          {orgs}
          bind:orgId={draftOrg}
          bind:open={draftOpen}
          pick={multi}
          {text}
        />{/if}
      <div class="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onclick={() => (createOpen = false)}
          >{text("cancel")}</Button
        ><Button type="submit">{text("create")}</Button>
      </div>
    </form>
  </TitledDialog>

  <TitledDialog
    bind:open={inviteOpen}
    title={text("invite", { room: current.title })}
    description={text("inviteHint")}
    closeLabel={text("close")}
  >
    <div class="flex flex-col gap-3" data-orgs-invite>
      <div class="flex flex-col gap-1.5">
        <Label for="orgs-invite">{text("people")}</Label>
        <div
          class="flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5"
        >
          {#each invites as email (email)}<span
              data-invite-chip={email}
              class="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-muted pr-1 pl-0.5 text-xs"
              ><Avatar
                subject={{ kind: "person", email }}
                size="xs"
                class="size-5.5"
              /><span class="truncate">{email}</span
              >{#if split.externals.includes(email)}<ExternalBadge
                  label={text("external")}
                />{/if}<IconButton
                label={text("remove", { email })}
                size="icon-xs"
                class="size-5 rounded-full text-muted-foreground"
                onclick={() => (invites = invites.filter((e) => e !== email))}
                ><Icon icon="x" class="size-3" /></IconButton
              ></span
            >{/each}
          <input
            id="orgs-invite"
            type="text"
            inputmode="email"
            autocomplete="off"
            bind:value={inviteDraft}
            class="h-7 min-w-36 flex-1 border-0 bg-transparent px-1 font-sans text-sm text-foreground outline-none"
            onkeydown={(event) => {
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                addInvite();
              }
            }}
            onblur={addInvite}
          />
        </div>
      </div>
      <InviteExternalNotice
        externals={split.externals}
        org={orgName(org)}
        {text}
      />
      <div class="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onclick={() => (inviteOpen = false)}
          >{text("cancel")}</Button
        ><Button disabled={!invites.length} onclick={send}
          >{text("sendInvites")}</Button
        >
      </div>
    </div>
  </TitledDialog>

  <TitledDialog
    bind:open={orgsOpen}
    title={text("yourOrgs")}
    description={text("yourOrgsHint")}
    closeLabel={text("close")}
  >
    <YourOrgs
      {orgs}
      {studioOrigin}
      {text}
      onmain={(o) => {
        orgsOpen = false;
        openMain(o);
      }}
    />
  </TitledDialog>
</TooltipProvider>
