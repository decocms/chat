<script lang="ts">
  import { MediaQuery } from "svelte/reactivity";
  import type { Message } from "../../../shared/room";
  import type { InboxBrief } from "../../../shared/inboxBrief";
  import type { ChatBridge } from "../../app/chatTypes";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import { claimKeys } from "./brief";
  import BriefBoxes from "./day/BriefBoxes.svelte";
  import BriefEndCard from "./day/BriefEndCard.svelte";
  import BriefEndLine from "./day/BriefEndLine.svelte";
  import BriefHeadline from "./day/BriefHeadline.svelte";
  import BriefStart from "./day/BriefStart.svelte";
  import { BriefDay } from "./day/day.svelte";
  import type { RowLook } from "./day/look";
  import { RowPress } from "./day/press.svelte";
  import RowSheet from "./day/RowSheet.svelte";
  import type { BriefPort, BriefSource } from "./day/summary.svelte";
  import { briefWords } from "./day/words";
  import TriageFocus from "./TriageFocus.svelte";
  import UndoBar from "./UndoBar.svelte";
  /**
   * chat's summary of the day in the smart Inbox (shared/inboxBrief.ts; approved mock v5, Pamela m7690, deco.chat
   * thread 2ab5c1c0): the greeting with the counts, "Triar agora" on top (optional), then every box at once, each one
   * short ("Precisa de você" 3 rows, "Parecem concluídas" and "Paradas" 2, each with its own "+N mais"). Each row is one
   * title and "what · since"; a click opens its thread. On a computer, hover or focus shows its actions: Concluir (E),
   * Adiar (S) and Dispensar (D) on what needs you, ✓ and "Não fechar" (M) on what looks done, "Lembrar" on what is
   * stuck. On a phone a long press opens them in a sheet. "Dispensar N paradas…" (deco.chat thread 732daf8a, C) opens a
   * list to review. Every action goes to the server at once; a refused one comes back with its error. Concluir, Adiar,
   * Dispensar and Manter aberta have 5 s of "Desfazer" (UndoBar, Z or ⌘Z; deco.chat thread 1bc9d93e). "N dispensadas ·
   * ver" lists what you dismissed today, with "Trazer de volta".
   * "Triar agora" (T) is a focus mode (TriageFocus), a continuous queue (thread 1bc9d93e, direction B): what gets a new
   * answer while you triage joins it, next, with "voltou"; the top says "Feito hoje: N · N esperando". Esc goes back to
   * the summary, where it says "Continuar triagem". It ends when nothing is waiting: "Tudo em dia" (Dex, the counts, what
   * comes next; one line once seen). No agent needed.
   */
  const props: {
    brief: InboxBrief;
    message: Message;
    roomId: string;
    port: BriefPort;
    vb: ChatBridge;
  } = $props();
  const words = briefWords(
    (pt, vars) => props.vb.t(pt, vars),
    (ts) => props.vb.ago(ts),
  );
  const t = words.t;
  // Computer or phone: the app's one breakpoint (MOBILE_QUERY, Tailwind's md).
  const phone = new MediaQuery(MOBILE_QUERY);
  const id = $derived(`${props.roomId}:${props.message.id}`);
  // Each part is read on its own: a new brief does not start the triage's timer again.
  const source: BriefSource = {
    get id() {
      return id;
    },
    get brief() {
      return props.brief;
    },
    get port() {
      return props.port;
    },
    t,
  };
  const day = new BriefDay(() => source);
  const { summary, triage, undo, dismissed } = day;
  const look: RowLook = {
    words,
    get lang() {
      return props.vb.locale?.startsWith("en") ? "en" : "pt";
    },
    get wide() {
      return !phone.current;
    },
    icon: (book) => props.port.icon?.(book) ?? null,
    press: new RowPress(() => !phone.current, summary.open),
  };
  const counts = $derived(words.counts(summary.counts));
  const hello = () => {
    const { name } = props.brief;
    return `${words.hello(props.message.ts)}${name ? `, ${name}` : ""}`;
  };
  const triageState = () => {
    if (triage.on) return "on";
    return summary.allDone ? "end" : undefined;
  };
  $effect(() => claimKeys(props.message.id));
  const onkey = (event: KeyboardEvent) => day.key(event, props.message.id);
</script>

<!-- T opens the triage; while it is open, TriageFocus takes the keys (capture, before the sidebar's lists see them). -->
<svelte:window onkeydowncapture={onkey} />

<div
  data-smart-brief={props.brief.day}
  data-triage={triageState()}
  class="flex max-w-[40rem] flex-col gap-2.5 font-sans text-sm"
>
  <BriefHeadline
    hello={hello()}
    parts={words.headline(summary.groups.total)}
    allDone={summary.allDone}
    {t}
  />
  {#if summary.allDone && summary.local.endSeen}<BriefEndLine
      {counts}
      {t}
      onback={summary.back}
    />{:else if summary.allDone}<BriefEndCard
      done={summary.done}
      {counts}
      next={words.next(summary.counts)}
      {t}
      onback={summary.back}
      ondismissed={dismissed.any ? day.seeDismissed : undefined}
    />{:else}{#if summary.queue.length}<BriefStart
        waiting={summary.queue.length}
        done={summary.done}
        {t}
        onstart={day.startTriage}
      />{/if}<BriefBoxes {day} {look} handled={counts} />{/if}
  {#if summary.error}<p role="alert" class="m-0 text-sm text-destructive-text">
      {summary.error}
    </p>{/if}
</div>

{#if phone.current}<RowSheet {look} {summary} />{/if}

{#if undo.current}<UndoBar
    did={undo.current.did}
    title={undo.current.row.title}
    state={undo.current.state}
    wide={look.wide}
    triage={triage.on}
    {t}
    onundo={undo.run}
    onclose={undo.close}
  />{/if}

{#if triage.on && triage.items.length}<TriageFocus
    items={triage.items}
    at={triage.at}
    done={summary.done}
    waiting={summary.queue.length}
    actions={triage.actions}
    {t}
    lang={look.lang}
    icon={look.icon}
    age={words.age}
    verb={words.verb}
    proof={words.proof}
    back={words.back}
    remindText={words.remind}
    peeks={triage.reads.peeks}
    threads={triage.reads.threads}
    rooms={triage.reads.rooms}
    vb={props.vb}
    error={triage.error}
    saving={triage.saving}
  />{/if}
