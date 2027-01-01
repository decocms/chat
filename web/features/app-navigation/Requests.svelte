<script lang="ts">
  import type { NavRowVariant } from "../../lib/components/navRow";
  import type {
    MeFriendRequest,
    MeInvite,
    OrgRoom,
  } from "../../../shared/schemas";
  import { homeText, type HomeLanguage } from "../home/copy";
  import SectionHeader from "../room-sidebar/SectionHeader.svelte";
  import Notice from "../user-center/Notice.svelte";
  import { createAnswering } from "./requests/answering.svelte";
  import { createDrawnRequests } from "./requests/drawn.svelte";
  import { requestEntries, seeAllRequests } from "./requests/entries";
  import RequestCard from "./requests/RequestCard.svelte";
  import RequestRow from "./requests/RequestRow.svelte";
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
  const props: {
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
  const small = $derived((props.variant ?? "sidebar") === "sidebar");
  const center = $derived(props.center ?? false);
  const drawn = createDrawnRequests(
    () => ({
      invites: props.invites,
      requests: props.requests,
      company: props.company ?? [],
    }),
    () => props.limit ?? Infinity,
  );
  const entries = $derived(requestEntries(drawn.shown, props, props.lang));
  const answering = createAnswering();
  const seeAll = () =>
    seeAllRequests(props.invites.length + props.requests.length, props.lang);
</script>

<Notice show={!!drawn.count}
  ><section data-requests={center ? "center" : ""}>
    {#if !center}<SectionHeader
        level={4}
        title={props.title ?? homeText(props.lang, "requests")}
      >
        {#snippet action()}<span
            class="px-1.5 text-xs leading-4 text-muted-foreground tabular-nums"
            >{drawn.count}</span
          >{/snippet}
      </SectionHeader>{/if}
    <ul
      class={[
        "m-0 flex list-none flex-col p-0",
        props.cards ? "gap-2" : "gap-0.5",
      ]}
    >
      {#each entries as entry (entry.key)}<li data-request={entry.key}>
          {#if props.cards}<RequestCard
              {entry}
              {small}
              busy={answering.busy}
              lang={props.lang}
              onanswer={answering.answer}
            />{:else}<RequestRow
              {entry}
              {small}
              {center}
              busy={answering.busy}
              lang={props.lang}
              onanswer={answering.answer}
            />{/if}
          {#if answering.failed === entry.key}<p
              role="alert"
              class={[
                "m-0 pb-1 text-xs text-destructive-text",
                props.cards ? "px-3 pt-1" : small ? "pr-2 pl-10" : "pr-2 pl-14",
              ]}
            >
              {homeText(props.lang, "requestFailed")}
            </p>{/if}
        </li>{/each}
    </ul>
    {#if drawn.hidden > 0}<button
        type="button"
        data-requests-all
        class="mt-1 flex h-10 w-full cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent font-sans text-sm font-medium text-foreground hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        onclick={drawn.showAll}>{seeAll()}</button
      >{/if}
  </section></Notice
>
