<script lang="ts">
  import { errorText } from "../snackbar/errors";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { onDestroy, untrack, type Snippet } from "svelte";
  import {
    canRemove,
    isInvited,
    inviteMessage,
    peopleModel,
    type PeopleRoom,
  } from "./model";
  import { createPeopleRequest, type PeopleRequest } from "./api";
  import {
    closedRoom,
    corporateDomain,
    isSmartInboxId,
  } from "../../../shared/dm";
  import { createPeopleSession } from "./session";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import InviteDialog from "./InviteDialog.svelte";
  import OpenToCompany from "./OpenToCompany.svelte";
  import OpenToOrg from "./OpenToOrg.svelte";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import PresenceDot from "../../lib/components/PresenceDot.svelte";
  import TapTooltip from "../../lib/components/TapTooltip.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import DropdownMenu from "../../lib/studio/DropdownMenu.svelte";
  import DropdownMenuContent from "../../lib/studio/DropdownMenuContent.svelte";
  import DropdownMenuItem from "../../lib/studio/DropdownMenuItem.svelte";
  import DropdownMenuTrigger from "../../lib/studio/DropdownMenuTrigger.svelte";
  import { studioType } from "../../lib/components/type";
  import { cn } from "../../lib/studio/utils";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import BotsSection from "../hooks/BotsSection.svelte";
  import { teamWide } from "../room-layout/teamWide";
  let {
    room,
    friends = [],
    vb,
    agents,
    marks,
    you,
    onself,
    selfHint,
    request,
    hideSelf = false,
    onopen,
    members = false,
    phone = false,
  }: {
    room: PeopleRoom;
    friends?: string[];
    vb: {
      t: (text: string, vars?: Record<string, string | number>) => string;
      name: (email: string) => string;
      ago: (ts: number) => string;
      avatarVersion: (email: string) => number | null | undefined;
      /** The room's notice at the foot of the screen ("Convite enviado"). */
      notice?: (text: string) => void;
    };
    /** Under a person's row (the sidebar: their agents; Equipe: "Conectar agent" under yours). */
    agents?: Snippet<[string]>;
    /** On the right of a person's row (Equipe): their agents' chip (AgentMarks). */
    marks?: Snippet<[string]>;
    /** The word after your own name in the members pane ("você"). */
    you?: string;
    /** The members pane: a click or tap on your own row opens your agents with their switches (`anchor`: the row). */
    onself?: (anchor: HTMLElement) => void;
    /** The short hint on your row's hover ("Seus agents"). */
    selfHint?: string;
    request?: PeopleRequest;
    /** Desktop sidebar: you sit at its foot, not in the list. */
    hideSelf?: boolean;
    /** Opens your DM with this person (the app's `connect`): their name is a link to it. */
    onopen?: (email: string) => Promise<unknown>;
    /** The pane beside the chat, like Discord's member list: Online / Offline / Invited with counts, bigger
     * faces, offline people dimmed. */
    members?: boolean;
    /** A phone (members pane): ⋮ on each row with "Abrir conversa" and "Remover da sala". */
    phone?: boolean;
  } = $props();
  const session = untrack(() => createPeopleSession(room.id));
  /** "Aberta pra @<domain>": a member with a company email opens the room to that domain (never a DM). */
  const domain = $derived(
    closedRoom(room.id) || !room.members.includes(room.me)
      ? null
      : corporateDomain(room.me),
  );
  /** A member of an open-able room: "Aberta para membros da organização" shows when the room has an organization.
   *  Only with ?preview=orgs (web/features/orgs/flag.ts). */
  const inRoom = $derived(
    ORGS_PREVIEW && !closedRoom(room.id) && room.members.includes(room.me),
  );
  /** A smart Inbox is only for its owner: nobody to invite. */
  const solo = $derived(isSmartInboxId(room.id));
  const http = untrack(() => createPeopleRequest(room.id));
  const view = session.state;
  const model = $derived(peopleModel(room, friends));
  let dialogOpen = $state(false),
    deletion = $state<{ email: string; action: "remove" | "deny" } | null>(
      null,
    );
  /** The person whose DM is opening: one at a time, so a double click opens it once. */
  let opening = $state<string | null>(null);
  async function open(email: string) {
    if (!onopen || opening) return;
    opening = email;
    try {
      await onopen(email);
    } catch {
      // The DM didn't open: the row stays, and a new click tries again.
    } finally {
      opening = null;
    }
  }
  let trigger = $state<HTMLElement | null>(null),
    root = $state<HTMLElement | null>(null);
  /** "Convidar pessoas" opens the invite modal (Discord's pattern, Pamela, thread 9fea5a73). */
  let inviting = $state(false),
    toggle = $state<HTMLButtonElement | null>(null);
  const origin = typeof location === "undefined" ? "" : location.origin;
  const label = (email: string) => room.names?.[email] || vb.name(email);
  const everyone = $derived(
    [...model.online, ...model.offline].filter(
      (email) => !hideSelf || email !== room.me,
    ),
  );
  /** You are always online to yourself: the page you are looking at is connected. */
  const isOnline = (email: string) =>
    room.online.includes(email) || email === room.me;
  /** Never the server's text (snackbar/errors.ts): a known issue, else the action's line. */
  const issueText = (
    issue: string,
    action = "Não deu para atualizar a equipe.",
  ) =>
    issue === "invalid-email"
      ? vb.t("Email inválido.")
      : issue === "already-member"
        ? vb.t("Esta pessoa já está na sala.")
        : issue === "unconfirmed"
          ? vb.t(
              "Ainda não recebi a confirmação. Confira antes de tentar de novo.",
            )
          : vb.t(errorText(issue, action));
  $effect(() => {
    session.sync(room);
    if (
      deletion &&
      (deletion.action === "remove"
        ? !canRemove(room, deletion.email)
        : !room.requests?.some((r) => r.email === deletion!.email))
    ) {
      dialogOpen = false;
      deletion = null;
    }
  });
  onDestroy(() => {
    session.dispose();
  });
  function copy(email: string) {
    const text = inviteMessage(room, email, origin, vb.t);
    void session.copy(
      email,
      () =>
        navigator.clipboard?.writeText(text) ??
        Promise.reject(new Error("clipboard unavailable")),
    );
  }
  function openInvite(event: MouseEvent) {
    if (event.currentTarget instanceof HTMLButtonElement)
      toggle = event.currentTarget;
    inviting = true;
  }
  function confirm(
    email: string,
    action: "remove" | "deny",
    element: HTMLElement,
  ) {
    deletion = { email, action };
    trigger = element;
    dialogOpen = true;
  }
  async function remove() {
    const selected = deletion;
    if (!selected) return;
    const success = await session.mutate(
      selected.action,
      selected.email,
      request || http,
    );
    if (success && deletion === selected && !$view.pending[selected.email])
      dialogOpen = false;
  }
  const row =
    "group/member flex h-9 min-w-0 items-center gap-2 rounded-lg pr-1 pl-2 transition-colors duration-150 hover:bg-sidebar-accent focus-within:bg-sidebar-accent";
  // Actions on a person's row wait behind hover (always shown on touch screens).
  const quiet =
    "hidden group-hover/member:inline-flex group-focus-within/member:inline-flex [@media(hover:none)]:inline-flex";
</script>

{#snippet openToCompany()}{#if domain}<OpenToCompany
      roomId={room.id}
      {domain}
      t={vb.t}
      class={members ? "px-3" : "px-2 pt-3"}
    />{/if}{#if inRoom}<OpenToOrg
      roomId={room.id}
      t={vb.t}
      class={members ? "px-3" : "px-2 pt-3"}
    />{/if}{/snippet}
{#snippet outcomes()}
  {#each Object.entries($view.pending) as [email]}{#if $view.issues[email] !== "unconfirmed"}<p
        role="status"
        class="m-0 px-2 break-words text-xs text-muted-foreground"
      >
        {email} · {vb.t("Aguardando confirmação…")}
      </p>{/if}{/each}
  {#each Object.entries($view.issues) as [email, issue]}<p
      role="alert"
      class="m-0 px-2 whitespace-pre-wrap break-words text-xs text-destructive"
    >
      {email} · {issueText(issue)}
    </p>{/each}
  <!-- A sent invite needs no line of its own: the person shows up in Invited, "waiting". -->
  {#if $view.clipboard}<p
      role={$view.clipboard.status === "failed" ? "alert" : "status"}
      class="m-0 px-2 break-words text-xs text-muted-foreground"
      data-invite-clipboard={$view.clipboard.status}
    >
      {$view.clipboard.status === "failed"
        ? vb.t(
            'Não consegui copiar. Use "copiar" ao lado de {email} em Equipe.',
            { email: $view.clipboard.email },
          )
        : vb.t(
            "Copiei a mensagem com o link da sala e o setup do agent para {name}: cola no WhatsApp.",
            { name: vb.name($view.clipboard.email) },
          )}
    </p>{/if}
{/snippet}
{#snippet member(email: string)}
  {@const declined =
    !room.pending?.includes(email) && !!room.declined?.includes(email)}
  {@const pending = declined || (room.pending?.includes(email) ?? false)}
  {@const here = isOnline(email)}
  {@const self = members && !!onself && email === room.me}
  <!-- Your row opens your agents: the row itself takes the click (its own buttons keep theirs), and the hint or the
       chevron is the keyboard's way in. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    class={cn(
      row,
      members && "h-11 gap-3",
      self && "cursor-pointer",
      !here &&
        (members ? "opacity-50 hover:opacity-100" : "text-muted-foreground"),
    )}
    data-person={email}
    data-self-row={self ? "" : undefined}
    onclick={self
      ? (event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("button, a, input") &&
            !event.target.closest("[data-self-agents]")
          )
            return;
          onself?.(event.currentTarget);
        }
      : undefined}
  >
    {#if pending}<span class="flex shrink-0"
        ><Avatar
          subject={{ kind: "person", email, version: vb.avatarVersion(email) }}
          size="xs"
          class={members ? "size-8" : "size-5"}
        /></span
      >{:else}
      {#snippet face(props: Record<string, unknown>)}<button
          {...props}
          type="button"
          aria-label={`${label(email)} · ${here ? vb.t("Online") : vb.t("Offline")}`}
          data-presence={here ? "online" : "offline"}
          class="relative flex shrink-0 cursor-default rounded-full border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          ><Avatar
            subject={{
              kind: "person",
              email,
              version: vb.avatarVersion(email),
            }}
            size="xs"
            class={members ? "size-8" : "size-5"}
          /><PresenceDot
            online={here}
            class={members
              ? "size-2.5 ring-background group-hover/member:ring-accent"
              : "ring-sidebar group-hover/member:ring-sidebar-accent"}
          /></button
        >{/snippet}
      <TapTooltip
        label={here ? vb.t("Online") : vb.t("Offline")}
        trigger={face}
      />{/if}
    <span class={cn("flex min-w-0 flex-col", !members && "flex-1")}
      >{#if onopen && !pending}<button
          type="button"
          data-open-dm={email}
          title={email}
          aria-label={vb.t("Abrir conversa com {name}", { name: label(email) })}
          aria-busy={opening === email}
          class={cn(
            "min-w-0 flex-1 cursor-pointer truncate rounded-sm border-0 bg-transparent p-0 text-left font-sans text-sm leading-5 text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            members && "text-[0.9375rem]",
          )}
          onclick={() => {
            void open(email);
          }}>{label(email)}</button
        >{:else}<span
          class={cn("min-w-0 flex-1 truncate", members && "text-[0.9375rem]")}
          title={email}>{label(email)}</span
        >{/if}{#if label(email) !== email}<!-- The email is the identity: anyone can set any name and photo (Gui #7256). In the members pane it shows on hover or focus only (Pamela, mock v3). --><span
          class={cn(
            "block truncate text-xs text-muted-foreground",
            members &&
              "hidden group-hover/member:block group-focus-within/member:block",
          )}
          data-person-email>{email}</span
        >{/if}</span
    >{#if members && you && email === room.me}<span
        data-person-you
        class="-ml-1 shrink-0 text-xs text-muted-foreground">{you}</span
      >{/if}{#if members}<span class="flex-1"></span>{/if}
    {#if self}<button
        type="button"
        data-self-agents="hint"
        aria-haspopup="dialog"
        class="hidden shrink-0 cursor-pointer items-center gap-0.5 rounded-sm border-0 bg-transparent p-0 font-sans text-xs text-muted-foreground group-hover/member:inline-flex group-focus-within/member:inline-flex focus-visible:outline-2 focus-visible:outline-ring max-md:hidden!"
        >{selfHint}<Icon icon="chevron-right" class="size-3.5" /></button
      >{/if}
    {@render marks?.(email)}
    {#if self}<button
        type="button"
        data-self-agents="chevron"
        aria-label={selfHint}
        aria-haspopup="dialog"
        class="hidden shrink-0 cursor-pointer items-center rounded-sm border-0 bg-transparent p-0 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring max-md:inline-flex"
        ><Icon icon="chevron-right" class="size-4" /></button
      >{/if}
    {#if pending}
      <Badge
        variant="muted"
        data-invite-state={declined ? "declined" : "waiting"}
        title={declined
          ? vb.t("Recusou o convite")
          : vb.t("Convidada(o), ainda não respondeu")}
        >{declined ? vb.t("recusou") : vb.t("aguardando")}</Badge
      >
      {#if !declined}<Button
          variant="ghost"
          size="xs"
          class={cn(quiet, "px-1.5")}
          data-copyinv={email}
          title={vb.t(
            "Copiar a mensagem de convite (link da sala + setup do agent) para mandar no WhatsApp",
          )}
          onclick={() => copy(email)}>{vb.t("copiar")}</Button
        >
        <Button
          variant="ghost"
          size="xs"
          class={cn(quiet, "px-1.5")}
          data-resend={email}
          disabled={!!$view.pending[email]}
          onclick={() => {
            void session.mutate("resend", email, request || http);
          }}>{vb.t("reenviar")}</Button
        >{/if}
    {/if}
    {#if members && !pending && phone}{#if email !== room.me && (onopen || canRemove(room, email))}<!-- A phone: ⋮ with the row's two actions, as on iOS and Android (Pamela, mock "B" v3). -->
        <DropdownMenu>
          <DropdownMenuTrigger>
            {#snippet child({ props })}<IconButton
                {...props}
                size="icon-sm"
                class="shrink-0 text-muted-foreground"
                data-person-menu={email}
                label={vb.t("Mais ações para {name}", { name: label(email) })}
                ><Icon icon="dots-vertical" /></IconButton
              >{/snippet}
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={4}
            data-person-actions={email}
            class={cn(studioType, "w-60")}
          >
            {#if onopen}<DropdownMenuItem onSelect={() => void open(email)}
                ><Icon icon="message-circle-01" />{vb.t(
                  "Abrir conversa com {name}",
                  { name: label(email) },
                )}</DropdownMenuItem
              >{/if}
            {#if canRemove(room, email)}<DropdownMenuItem
                variant="destructive"
                data-remove={email}
                disabled={!!$view.pending[email]}
                onSelect={() => {
                  const button = root?.querySelector<HTMLElement>(
                    `[data-person-menu="${CSS.escape(email)}"]`,
                  );
                  if (button) confirm(email, "remove", button);
                }}
                ><Icon icon="user-minus-01" />{vb.t(
                  "Remover da sala",
                )}</DropdownMenuItem
              >{/if}
          </DropdownMenuContent>
        </DropdownMenu>{/if}{:else if members && !pending}<!-- The remove button keeps its place on every row, so the
         row does not move on hover; never on your own row (Pamela, mock "B" v3). -->
      <span data-remove-slot class="flex size-6 shrink-0"
        >{#if canRemove(room, email)}<IconButton
            variant="ghost-destructive"
            size="icon-xs"
            class="invisible group-hover/member:visible group-focus-within/member:visible focus-visible:visible [@media(hover:none)]:visible"
            data-remove={email}
            label={vb.t("Remover da sala")}
            tooltipSide="bottom"
            disabled={!!$view.pending[email]}
            onclick={(event) => confirm(email, "remove", event.currentTarget)}
            ><Icon icon="user-minus-01" /></IconButton
          >{/if}</span
      >{:else if canRemove(room, email)}<IconButton
        variant="ghost-destructive"
        size="icon-xs"
        class={quiet}
        data-remove={email}
        label={pending
          ? vb.t("Cancelar convite")
          : vb.t("Remover {email}", { email })}
        disabled={!!$view.pending[email]}
        onclick={(event) => confirm(email, "remove", event.currentTarget)}
        ><Icon icon="x" /></IconButton
      >{/if}
  </div>
  {@render agents?.(email)}
{/snippet}
<section
  bind:this={root}
  tabindex="-1"
  data-people-panel
  class="@container mt-auto shrink-0 space-y-0.5 font-sans text-sm leading-5 text-sidebar-foreground outline-none"
>
  {#if room.requests?.length}<div class="mb-6 space-y-0.5">
      <SectionHeader title={vb.t("Pedindo pra entrar")} level={4} />
      {#each room.requests as access (access.email)}<div
          class={cn(row, "h-auto min-h-9 py-1")}
          data-access-request={access.email}
          title={`${access.email} · ${vb.t("pediu {ago}", { ago: vb.ago(access.ts) })}`}
        >
          <Avatar
            subject={{
              kind: "person",
              email: access.email,
              version: vb.avatarVersion(access.email),
            }}
            size="xs"
            class="size-5"
          />
          <span class="min-w-0 flex-1">
            <span class="block truncate">{access.name || access.email}</span>
            <span class="block truncate text-xs text-muted-foreground"
              >{access.email} · {vb.t("pediu {ago}", {
                ago: vb.ago(access.ts),
              })}</span
            >
          </span>
          <Button
            size="xs"
            variant="secondary"
            data-ask={access.email}
            data-ok="1"
            disabled={!!$view.pending[access.email]}
            onclick={() => {
              void session.mutate("approve", access.email, request || http);
            }}>{vb.t("liberar")}</Button
          >
          <IconButton
            size="icon-xs"
            data-ask={access.email}
            data-ok=""
            label={vb.t("Recusar {email}", { email: access.email })}
            disabled={!!$view.pending[access.email]}
            onclick={(event) =>
              confirm(access.email, "deny", event.currentTarget)}
            ><Icon icon="x" /></IconButton
          >
        </div>{/each}
    </div>{/if}
  {#if solo}{:else if members}<!-- Inviting and who may walk in, one card of rows like the account settings. -->
    <div
      data-people-access
      class="mb-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card"
    >
      <Button
        variant="ghost"
        class="h-10 w-full justify-start rounded-none px-3 font-normal has-[>svg]:px-3"
        data-invite-toggle
        aria-haspopup="dialog"
        onclick={openInvite}
        ><Icon
          icon="user-plus-01"
          size={16}
          class="text-muted-foreground"
        />{vb.t("Convidar pessoas")}</Button
      >{@render openToCompany()}
    </div>{:else}
    <SectionHeader title={vb.t("Equipe")}>
      {#snippet action()}<IconButton
          size="icon-xs"
          tooltipSide="bottom"
          label={vb.t("Convidar pessoas")}
          data-invite-toggle
          aria-haspopup="dialog"
          onclick={openInvite}><Icon icon="plus" /></IconButton
        >{/snippet}
    </SectionHeader>
  {/if}
  {#if members}{@const groups = [
      {
        key: "online",
        title: vb.t("Online"),
        list: model.online.filter((e) => !hideSelf || e !== room.me),
      },
      {
        key: "offline",
        title: vb.t("Offline"),
        list: model.offline.filter((e) => !hideSelf || e !== room.me),
      },
      { key: "invited", title: vb.t("Convidados"), list: model.invited },
    ].filter((group) => group.list.length)}
    {#each groups as group (group.key)}<h4
        data-member-group={group.key}
        class="m-0 px-2 pt-4 pb-1 text-xs font-semibold text-muted-foreground first-of-type:pt-1"
      >
        {group.title} — {group.list.length}
      </h4>
      {#if $teamWide === "b"}<!-- Preview option B (`?team=b`): in a wide column, one card per person in a grid; a narrow one keeps the list. -->
        <div
          data-member-grid
          class="space-y-0.5 @xl:grid @xl:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] @xl:gap-2 @xl:space-y-0"
        >
          {#each group.list as email (email)}<div
              data-member-card
              class={cn(
                "min-w-0 @xl:rounded-xl @xl:border @xl:border-border @xl:bg-card @xl:p-1",
                // Your own card holds your agents and their setup: the whole row.
                email === room.me && "@xl:col-span-full",
              )}
            >
              {@render member(email)}
            </div>{/each}
        </div>{:else}{#each group.list as email (email)}{@render member(
            email,
          )}{/each}{/if}{/each}
  {:else}
    {#each everyone as email (email)}{@render member(email)}{/each}
    {#if model.invited.length}<SectionHeader
        title={vb.t("Convidados")}
        level={4}
      />
      {#each model.invited as email (email)}{@render member(email)}{/each}{/if}
  {/if}
  <!-- Only you here: invite someone, like Pinned's and Epics' empty rows. -->
  {#if !everyone.length && !solo}<button
      type="button"
      data-people-empty
      aria-haspopup="dialog"
      class="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-transparent px-2 text-left font-sans text-sm leading-5 text-muted-foreground transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
      onclick={openInvite}
    >
      <span class="flex size-5 shrink-0 items-center justify-center"
        ><Icon icon="user-plus-01" size={16} /></span
      >
      <span class="min-w-0 truncate">{vb.t("Convidar alguém pra sala")}</span>
    </button>{/if}
  {#if !members}{@render openToCompany()}{/if}
  {#if !closedRoom(room.id)}<BotsSection roomId={room.id} t={vb.t} />{/if}
  {@render outcomes()}
</section>
<InviteDialog
  bind:open={inviting}
  {room}
  {friends}
  vb={{
    t: vb.t,
    name: vb.name,
    avatarVersion: vb.avatarVersion,
    notice: vb.notice,
  }}
  {request}
  returnFocus={() => (toggle?.isConnected ? toggle : root)}
/>
<ConfirmDialog
  bind:open={dialogOpen}
  title={deletion?.action === "deny"
    ? vb.t("Recusar o pedido de {email}?", { email: deletion.email })
    : isInvited(room, deletion?.email || "")
      ? vb.t("Cancelar o convite de {email}?", { email: deletion?.email || "" })
      : vb.t("Remover {email} desta sala?", {
          email: deletion?.email || "",
        })}
  description={deletion?.email}
  confirmLabel={deletion?.action === "deny"
    ? vb.t("Recusar")
    : vb.t("Remover da sala")}
  cancelLabel={vb.t("Cancelar")}
  busy={!!(
    deletion &&
    $view.pending[deletion.email] &&
    $view.issues[deletion.email] !== "unconfirmed"
  )}
  confirmDisabled={!!(deletion && $view.pending[deletion.email])}
  error={deletion && $view.issues[deletion.email]
    ? issueText($view.issues[deletion.email], "Não deu para remover da sala.")
    : ""}
  onconfirm={() => {
    void remove();
  }}
  returnFocus={() => (trigger?.isConnected ? trigger : root)}
/>
