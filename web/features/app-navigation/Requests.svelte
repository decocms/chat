<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Notice from "../user-center/Notice.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { NavRowVariant } from "../../lib/components/navRow";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import RoomAvatar from "../rooms/RoomAvatar.svelte";
  import { roomIconUrl } from "../../../shared/avatar";
  import { homeText, type HomeLanguage } from "../home/copy";
  import type {
    MeFriendRequest,
    MeInvite,
    OrgRoom,
  } from "../../../shared/schemas";
  /**
   * "Pedidos": what waits for your yes, one row each, built like the rows
   * around it. A room invite: the room's avatar with the inviter's face on
   * its corner, "{who} te convidou" and Entrar (joins and opens it). A message
   * from someone outside your rooms: their face, their first message and
   * Aceitar (opens the DM with it). × declines either; nothing from them
   * reaches you before a yes. `variant` follows the rows around it: the
   * sidebar's small rows or the phone list's bigger ones. `center`: rows of
   * the user center (the sidebar's on desktop, the Chats list's on a phone),
   * like "Your agent", with no section title and the × on hover or always on
   * a touch screen (docs/design.md, "The user center"; Gimenes #5064).
   * Rooms open to your company that you did not join are not here: they
   * wait behind the rail's 2×2 grid (CompanyRooms), out of the list.
   * `title` names the section when it is not "Pedidos": the home Inbox shows
   * it as "Convites e pedidos", on top of its list.
   */
  let {
    invites,
    requests,
    lang,
    variant = "sidebar",
    center = false,
    cards = false,
    title,
    company = [],
    oncompany,
    limit = Infinity,
    onjoin,
    onanswer,
  }: {
    invites: readonly MeInvite[];
    requests: readonly MeFriendRequest[];
    lang: HomeLanguage;
    variant?: NavRowVariant;
    center?: boolean;
    /** With `center`, the phone home's announcements: each one a card with its two answers as buttons, Recusar and
     *  Entrar (or Aceitar), at a thumb's size (Gimenes, df22340d msg 3388). */
    cards?: boolean;
    title?: string;
    /** Rooms open to your company that you did not join, each its own card with Entrar (the phone home's
     *  announcements, Gimenes df22340d msg 3404: "flat nas notifications"). They cannot be declined: they stay until
     *  you join, and the full list is "Salas da empresa" (CompanyRooms). */
    company?: readonly OrgRoom[];
    /** Joins a company room and opens it. */
    oncompany?: (room: string) => Promise<void>;
    /** With `cards`: the most invites and requests drawn (the box stays short, Gimenes msg 3405); "Ver todos (N)"
     *  shows the rest in place. */
    limit?: number;
    onjoin?: (room: string, yes: boolean) => Promise<void>;
    onanswer?: (email: string, accept: boolean) => Promise<void>;
  } = $props();
  type Face = { email: string; version: number | null | undefined };
  /** What stands for a request: a room (with who invited you) or a person. */
  type Cover =
    | { kind: "room"; title: string; icon: string | undefined; by: Face | null }
    | ({ kind: "person" } & Face);
  let busy = $state<string | null>(null),
    failed = $state<string | null>(null);
  const small = $derived(variant === "sidebar");
  const count = $derived(invites.length + requests.length + company.length);
  // The last ones stay drawn while the section leaves (Notice).
  let kept = $state<{
    invites: readonly MeInvite[];
    requests: readonly MeFriendRequest[];
    company: readonly OrgRoom[];
  }>({ invites: [], requests: [], company: [] });
  $effect.pre(() => {
    if (count) kept = { invites, requests, company };
  });
  let all = $state(false);
  const drawn = $derived.by(() => {
    const from = count ? { invites, requests, company } : kept;
    if (all || from.invites.length + from.requests.length <= limit) return from;
    const first = from.invites.slice(0, limit);
    return {
      invites: first,
      requests: from.requests.slice(0, limit - first.length),
      company: from.company,
    };
  });
  const hidden = $derived(
    invites.length +
      requests.length -
      drawn.invites.length -
      drawn.requests.length,
  );
  const shown = $derived(drawn);
  async function run(key: string, task: (() => Promise<void>) | undefined) {
    if (busy || !task) return;
    busy = key;
    failed = null;
    try {
      await task();
    } catch {
      failed = key;
    } finally {
      busy = null;
    }
  }
</script>

{#snippet cover(of: Cover)}
  {#if of.kind === "room"}<span class="relative inline-flex shrink-0"
      ><RoomAvatar
        size={small ? "xs" : "md"}
        title={of.title}
        icon={of.icon}
        {lang}
        surface={small ? "sidebar" : "background"}
      />{#if of.by}<Avatar
          subject={{
            kind: "person",
            email: of.by.email,
            version: of.by.version,
          }}
          size={small ? "3xs" : "2xs"}
          aria-hidden="true"
          class={[
            "absolute -right-1 -bottom-1 rounded-full ring-2",
            small ? "ring-sidebar" : "ring-background",
          ].join(" ")}
        />{/if}</span
    >{:else}<Avatar
      subject={{ kind: "person", email: of.email, version: of.version }}
      size={small ? "xs" : "md"}
      aria-hidden="true"
    />{/if}
{/snippet}

{#snippet row(
  key: string,
  of: Cover,
  title: string,
  meta: string,
  full: string | undefined,
  yesLabel: string,
  answer: ((yes: boolean) => Promise<void>) | undefined,
  declines = true,
)}<li data-request={key}>
    {#if cards}<div
        data-request-card
        class="flex min-h-16 min-w-0 items-center gap-3 rounded-xl border border-border bg-background py-2 pr-2 pl-3 font-sans"
      >
        <!-- One line (Gimenes, df22340d msg 3410): the room, its name and one line under it, then a small ✕ (Recusar,
          not for a company room) and a compact Entrar, 32px tall with a 44px hit area (`after:`). -->
        {@render cover(of)}
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-sm font-medium">{title}</span>
          <span
            class="truncate text-xs leading-4 text-muted-foreground"
            title={full}>{meta}</span
          >
        </span>
        {#if declines}<IconButton
            size="icon-sm"
            label={homeText(lang, "decline")}
            class="relative size-8 shrink-0 text-muted-foreground after:absolute after:-inset-1.5 after:content-[''] hover:text-foreground"
            disabled={!!busy || !answer}
            onclick={() => run(key, answer && (() => answer(false)))}
            ><Icon icon="x" size={16} /></IconButton
          >{/if}<Button
          size="sm"
          class="relative h-8 shrink-0 px-3.5 after:absolute after:-inset-1.5 after:content-['']"
          disabled={!!busy || !answer}
          aria-busy={busy === key || undefined}
          onclick={() => run(key, answer && (() => answer(true)))}
          >{yesLabel}</Button
        >
      </div>{:else}
      <div
        class={[
          "flex min-w-0 items-center font-sans",
          center
            ? "group min-h-12 gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-sidebar-accent"
            : small
              ? "min-h-9 gap-2 px-2 py-1 text-sm"
              : "min-h-12 gap-3 px-2 py-1.5",
        ]}
      >
        {@render cover(of)}
        <span class="flex min-w-0 flex-1 flex-col">
          <span class={["truncate", center && "font-medium"]}>{title}</span>
          <span
            class="truncate text-xs leading-4 text-muted-foreground"
            title={full}>{meta}</span
          >
        </span>
        <span
          class={[
            "flex shrink-0 items-center gap-0.5",
            center && "flex-row-reverse",
          ]}
        >
          <Button
            size="xs"
            disabled={!!busy || !answer}
            aria-busy={busy === key || undefined}
            onclick={() => run(key, answer && (() => answer(true)))}
            >{yesLabel}</Button
          ><IconButton
            size="icon-xs"
            label={homeText(lang, "decline")}
            class={center
              ? "hidden text-muted-foreground group-focus-within:inline-flex group-hover:inline-flex hover:text-foreground [@media(hover:none)]:inline-flex"
              : "text-muted-foreground hover:text-foreground"}
            disabled={!!busy || !answer}
            onclick={() => run(key, answer && (() => answer(false)))}
            ><Icon icon="x" size={14} /></IconButton
          >
        </span>
      </div>
    {/if}
    {#if failed === key}<p
        role="alert"
        class={[
          "m-0 pb-1 text-xs text-destructive-text",
          cards ? "px-3 pt-1" : small ? "pr-2 pl-10" : "pr-2 pl-14",
        ]}
      >
        {homeText(lang, "requestFailed")}
      </p>{/if}
  </li>{/snippet}

<Notice show={!!count}
  ><section data-requests={center ? "center" : ""}>
    {#if !center}<SectionHeader
        level={4}
        title={title ?? homeText(lang, "requests")}
      >
        {#snippet action()}<span
            class="px-1.5 text-xs leading-4 text-muted-foreground tabular-nums"
            >{count}</span
          >{/snippet}
      </SectionHeader>{/if}
    <ul
      class={["m-0 flex list-none flex-col p-0", cards ? "gap-2" : "gap-0.5"]}
    >
      {#each shown.invites as invite (invite.book_id)}{@render row(
          `room:${invite.book_id}`,
          {
            kind: "room",
            title: invite.title,
            icon: roomIconUrl(invite.book_id, invite.icon),
            by: { email: invite.inviter, version: invite.inviter_avatar },
          },
          invite.title,
          homeText(lang, "inviteFrom", {
            who: invite.inviter_name || invite.inviter,
          }),
          undefined,
          homeText(lang, "join"),
          onjoin && ((yes) => onjoin(invite.book_id, yes)),
        )}{/each}
      {#each shown.requests as request (request.email)}{@render row(
          `dm:${request.email}`,
          { kind: "person", email: request.email, version: request.avatar },
          request.name || request.email,
          request.msg ? `“${request.msg}”` : homeText(lang, "wantsToTalk"),
          request.msg ?? undefined,
          homeText(lang, "accept"),
          onanswer && ((yes) => onanswer(request.email, yes)),
        )}{/each}
      {#each shown.company as room (room.id)}{@render row(
          `org:${room.id}`,
          {
            kind: "room",
            title: room.title,
            icon: roomIconUrl(room.id, room.icon),
            by: room.opened_by
              ? { email: room.opened_by, version: null }
              : null,
          },
          room.title,
          room.opened_by_name || room.opened_by
            ? homeText(lang, room.people === 1 ? "openedByOne" : "openedBy", {
                who: room.opened_by_name || room.opened_by || "",
                n: room.people,
              })
            : homeText(lang, "companyRooms"),
          undefined,
          homeText(lang, "join"),
          oncompany &&
            (async (yes) => {
              if (yes) await oncompany(room.id);
            }),
          false,
        )}{/each}
    </ul>
    {#if hidden > 0}<button
        type="button"
        data-requests-all
        class="mt-1 flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent font-sans text-sm font-medium text-foreground hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onclick={() => (all = true)}
        >{homeText(lang, "requestsAll", {
          n: invites.length + requests.length,
        })}</button
      >{/if}
  </section></Notice
>
