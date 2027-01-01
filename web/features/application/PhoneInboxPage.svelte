<script lang="ts" module>
  import type { MeResult } from "../../../shared/schemas";
  import { inboxTarget, type ThreadInboxRow } from "./threadInbox";

  const nameOf = (email: string) => email.split("@")[0] ?? email;
  const firstName = (me: MeResult | null) => me?.name?.split(" ")[0] ?? "";
  const asked = (me: MeResult | null) =>
    (me?.invites?.length ?? 0) + (me?.requests.length ?? 0);
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import Requests from "../app-navigation/Requests.svelte";
  import { homeText } from "../home/copy";
  import { personVersion, roomIconById } from "../home/model";
  import { rowAgo } from "../room-sidebar/inbox";
  import type { BrowserApplicationServices } from "./browser";
  import { inboxFoot, type ApplicationInbox, type InboxBinding } from "./inbox";
  import InboxZero from "./InboxZero.svelte";
  import ThreadInbox from "./ThreadInbox.svelte";
  import { EMPTY_INBOX, inboxRows } from "./threadInbox";
  /** The Inbox's page on a phone: your invites and message requests, then the threads for you. A tap opens the thread in
   *  its room, which reads it; inbox zero is the reward (InboxZero). */
  const props: {
    owner: ApplicationInbox;
    services: BrowserApplicationServices;
  } = $props();
  const { inbox, t, personal, facts, callbacks } = untrack(() => ({
    inbox: props.owner.state,
    t: props.services.t,
    personal: props.services.personal.state,
    facts: props.services.personal.facts,
    callbacks: props.services.navigation.callbacks,
  }));
  const view = $derived($inbox);
  const me = () => personal.current.me ?? null;
  const lang = () => (props.services.language === "en" ? "en" : "pt");
  // Zero: no thread for you and no invite or message request, once this
  // binding has read it (a later refresh keeps the cube up), and nothing failed.
  let loaded = $state.raw<InboxBinding | null>(null);
  $effect(() => {
    if (view.phase === "ready" && view.binding) loaded = view.binding;
  });
  const rows = $derived(inboxRows(facts.current, view.threads, me()));
  const left = () => rows.length + asked(me());
  const zero = () =>
    !!view.binding && loaded === view.binding && !view.error && left() === 0;
  const ago = (ts: number) => rowAgo(ts, Date.now(), t("agora"));
  const versionOf = (email: string) => personVersion(me(), email);
  const open = (row: ThreadInboxRow) =>
    props.services.actions.navigate(inboxTarget(row));
  const retry = () => {
    const { binding } = view;
    if (binding && props.owner.owns(binding)) props.owner.retry(binding);
  };
</script>

{#if zero()}<InboxZero first={firstName(me())} {t} />
{:else if view.binding}<section
    data-home-phone-inbox
    aria-label={t("Caixa de entrada")}
    class="h-full min-h-0 flex-1 overflow-auto bg-background px-2 pt-2 pb-16 font-sans text-foreground"
  >
    <div data-home-invites>
      <Requests
        invites={me()?.invites ?? []}
        requests={me()?.requests ?? []}
        title={homeText(lang(), "invitesAndRequests")}
        lang={lang()}
        variant="list"
        onjoin={callbacks.answerInvite}
        onanswer={callbacks.answerRequest}
      />
    </div>
    {#if view.error}<ErrorState
        title={t("Não deu para carregar a caixa de entrada.")}
        compact
        onretry={retry}
        retryLabel={t("Tentar de novo")}
      />{/if}
    {#if !view.error || (view.loaded && rows.length)}<ThreadInbox
        {rows}
        me={me()?.email ?? ""}
        loading={!view.loaded}
        holding={view.phase === "loading"}
        {t}
        {ago}
        name={nameOf}
        avatarVersion={versionOf}
        lang={lang()}
        roomIcon={roomIconById(me())}
        onopen={open}
        {...inboxFoot(props.owner, view.error ? undefined : view)}
        empty={left() ? "" : t(EMPTY_INBOX.all)}
        menuOwner={props.owner}
      />{/if}
  </section>{/if}
