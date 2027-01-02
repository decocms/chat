<script lang="ts">
  import { untrack } from "svelte";
  import type { MeData } from "../../../shared/schemas";
  import type { ApplicationLanguage } from "../application/copy";
  import type { ComposerDrafts } from "../composer/drafts";
  import { createCompany } from "./conversation/company.svelte";
  import type { Listener } from "./conversation/speech";
  import WelcomeDm from "./conversation/WelcomeDm.svelte";
  import WelcomeRun from "./conversation/WelcomeRun.svelte";
  import { welcomeText } from "./copy";
  import { factsOf, script, type WelcomeReveal } from "./model";
  import type { WelcomeSession } from "./session";
  import WelcomeHeader from "./WelcomeHeader.svelte";
  /**
   * The welcome conversation (a preview behind `?preview=welcome`): the guide's script in the chat's shape. The first
   * run opens with only this column, at the top of the page; the product comes in around it (AppShell, `onreveal`).
   * Real data where the product has it: your rooms and their last line, the rooms open to your company and joining
   * them, your computers' runner and agents, a first @ to your agent in your own DM, making a room. The guide itself is
   * a script (model.ts). Quiet on purpose (Rafael, msg 394): few boxes, a card only where there is something to do.
   * The lines are the chat's own messages (chat/Message.svelte, `still`: no actions), so the face, the name, the time
   * and the gap between groups are the room's (Rafael, msg 425); one speaker's lines are 10px apart. No "pensando…"
   * between the guide's lines: the reading pause shows nothing, the next line fades in. A card sits in a message's
   * body column.
   */
  const props: {
    session: WelcomeSession;
    /** The app's drafts: the DM keeps there what you write (WelcomeDm). */
    drafts: ComposerDrafts;
    me: MeData;
    lang: ApplicationLanguage;
    /** Open a room (its id). */
    onopen: (room: string) => void;
    /** Open the Inbox (the smart Inbox's room). */
    oninbox: () => void;
    /** A room was made or joined: read your rooms again. */
    onrooms: () => void;
    /** How much of the product shows around the conversation (AppShell draws it). */
    onreveal?: (reveal: WelcomeReveal) => void;
    /** The conversation turned into your DM with @chat (or back): the sidebar's row follows it. */
    onover?: (over: boolean) => void;
    /** A phone: the conversation alone. */
    phone?: boolean;
  } = $props();
  const view = untrack(() => props.session.state);
  // A conversation that was over when the page opened is your DM with @chat from the start, with what was said kept as
  // its first messages. The first run itself ends in a room, not here.
  const over = untrack(() => view.current.progress.finished);
  const company = createCompany(() => props.onrooms());
  const progress = $derived(view.current.progress),
    live = $derived(view.current.live);
  const listener: Listener = {
    start: Date.now(),
    get lang() {
      return props.lang;
    },
    get me() {
      return props.me;
    },
    get progress() {
      return progress;
    },
    get live() {
      return live;
    },
  };
  const facts = () => factsOf(props.me.books, progress, company);
  const skip = () => welcomeText(props.lang, "skip");
  const lines = $derived(script(progress, live, skip(), facts()));
  $effect(() => {
    // The DM shows with the whole product around it.
    if (over) props.onreveal?.("all");
    props.onover?.(over);
  });
</script>

<section
  data-welcome
  class="flex h-full min-h-0 flex-col md:my-2 md:mr-2 md:rounded-r-surface md:bg-background"
>
  {#if over}<WelcomeHeader
      lang={props.lang}
      hidden={false}
      over
      oninbox={props.phone ? props.oninbox : undefined}
    />{#key props.me.email}<WelcomeDm
        {listener}
        {lines}
        {company}
        drafts={props.drafts}
        toInbox={props.session.toInbox}
        oninbox={props.oninbox}
      />{/key}{:else}<WelcomeRun
      {listener}
      {lines}
      {company}
      session={props.session}
      onopen={props.onopen}
      onrooms={props.onrooms}
      onreveal={props.onreveal}
    />{/if}
</section>
