<script lang="ts">
  import { onDestroy } from "svelte";
  import type { ChatBridge, ChatMessage } from "../../app/chatTypes";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import ReaderFace from "./ReaderFace.svelte";
  import { askView, type AskDone } from "../composer/asks";
  import {
    agentOf,
    footerFaces,
    prettyModel,
    deployParts,
    reminderParts,
    systemParts,
    systemSummary,
    type MessageFooter,
    type MessageStatus,
  } from "./model";

  /** A run of system lines (presence lines, @vibe's reminders, deploy banners and your Claude's answered questions, model.ts isSystemLine) as one small centered line
   *  (Gimenes, "C + B" with a popover): a summary, the time span and the faces of the agents the lines woke. A hover,
   *  a tap, or Enter opens a popover with each line, its time and, for a reminder, who ran it and how it ended, one flat
   *  row per line (Gimenes: a list, no accordion). A reminder's own text is the tooltip of its row. A single presence line with no faces stays plain text. */
  let {
    lines,
    footer,
    statuses,
    ask,
    vb,
  }: {
    lines: readonly ChatMessage[];
    footer?: MessageFooter;
    /** Each message's agents and how their work on it ended (model.ts ackStatuses). */
    statuses: ReadonlyMap<number, readonly MessageStatus[]>;
    /** An answered question of your Claude: how it ended (composer/asks.ts askDone). */
    ask?: (line: ChatMessage) => AskDone | null;
    vb: ChatBridge;
  } = $props();
  const first = $derived(lines[0]!);
  const last = $derived(lines.at(-1)!);
  const summary = $derived(systemSummary(lines));
  const reminders = $derived(summary.kinds.some((k) => k.kind === "reminder"));
  const deploys = $derived(summary.kinds.some((k) => k.kind === "deploy"));
  const asked = $derived(summary.kinds.some((k) => k.kind === "ask"));
  /** An answered question's answer, as its compact line (AskLine) says it, and what was asked. */
  const askParts = (line: ChatMessage) => {
    const done = ask?.(line);
    if (!done) return null;
    const view = askView(line);
    return {
      done,
      answer:
        done.state === "approved"
          ? vb.t("Aprovado")
          : done.state === "denied"
            ? done.label
              ? `${vb.t("Negado")}: ${done.label}`
              : vb.t("Negado")
            : done.state === "terminal"
              ? vb.t("foi pro terminal")
              : done.label,
      subject:
        view.header ||
        (view.kind === "plan"
          ? vb.t("Plano")
          : view.kind === "permission"
            ? vb.t("Permissão")
            : vb.t("Pergunta")),
      icon: (done.state === "denied"
        ? "x"
        : done.state === "terminal"
          ? "clock"
          : "check") as "x" | "clock" | "check",
    };
  };
  const faces = $derived(footer ? footerFaces(footer, true) : []);
  const STACK = 3;
  const span = $derived(
    vb.hhmm(first.ts) === vb.hhmm(last.ts)
      ? vb.hhmm(last.ts)
      : `${vb.hhmm(first.ts)}–${vb.hhmm(last.ts)}`,
  );
  const people = $derived.by(() => {
    const [a, b, c] = summary.people;
    if (summary.people.length > 3)
      return vb.t("{a}, {b} e mais {n}", {
        a: a!,
        b: b!,
        n: summary.people.length - 2,
      });
    if (summary.people.length === 3)
      return vb.t("{a}, {b} e {c}", { a: a!, b: b!, c: c! });
    if (summary.people.length === 2) return vb.t("{a} e {b}", { a: a!, b: b! });
    return a ?? "";
  });
  const kindLabel = (kind: string) =>
    kind === "reminder"
      ? vb.t("lembretes")
      : kind === "deploy"
        ? vb.t("no ar")
        : kind === "ask"
          ? vb.t("perguntas")
          : kind === "start"
            ? vb.t("começaram a ouvir")
            : kind === "stop"
              ? vb.t("pararam de ouvir")
              : kind === "join"
                ? vb.t("entraram na sala")
                : vb.t("outros avisos");
  /** How an agent's run of a reminder ended, in a word ("fez", "parou"). */
  const stateLabel = (status: MessageStatus) =>
    status.kind === "done"
      ? vb.t("fez")
      : status.kind === "idle"
        ? vb.t("parou")
        : status.kind === "doing"
          ? vb.t("fazendo")
          : status.kind === "blocked"
            ? vb.t("espera você")
            : vb.t("aguardando");
  const agentName = (row: {
    name?: string | null;
    who: string;
    email: string;
  }) =>
    vb.t("{via} de {who}", {
      via: row.name || prettyModel(row.who),
      who: vb.name(row.email),
    });
  const seenBy = $derived.by(() => {
    const names = (footer?.readers ?? []).map((r) =>
      r.receipt.person ? vb.name(r.receipt.email) : agentName(r.receipt),
    );
    if (!names.length) return "";
    try {
      return new Intl.ListFormat(vb.locale, { type: "conjunction" }).format(
        names,
      );
    } catch {
      return names.join(", ");
    }
  });
  // Plain text when there is nothing more to show: one presence line that woke nobody.
  const plain = $derived(
    lines.length === 1 && !reminders && !deploys && !asked && !faces.length,
  );

  // The popover: a hover (with intent, so the pointer can travel into it), a tap or a click (which pins it), Enter.
  let open = $state(false),
    pinned = false,
    keyboard = false,
    anchor = $state<HTMLElement | null>(null),
    opening: ReturnType<typeof setTimeout> | undefined,
    closing: ReturnType<typeof setTimeout> | undefined;
  const OPEN_DELAY = 150,
    CLOSE_DELAY = 180;
  const stay = () => {
    clearTimeout(closing);
    closing = undefined;
  };
  const enter = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    stay();
    if (open) return;
    clearTimeout(opening);
    opening = setTimeout(() => {
      keyboard = false;
      open = true;
    }, OPEN_DELAY);
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    clearTimeout(opening);
    if (pinned || !open) return;
    stay();
    closing = setTimeout(() => {
      open = false;
    }, CLOSE_DELAY);
  };
  function toggle(event: MouseEvent) {
    clearTimeout(opening);
    stay();
    // A click (or Enter: no pointer, detail 0) pins an open popover, or closes a pinned one.
    keyboard = event.detail === 0;
    if (open && pinned) {
      open = false;
      pinned = false;
    } else {
      open = true;
      pinned = true;
    }
  }
  onDestroy(() => {
    clearTimeout(opening);
    stay();
  });
  const ids = $props.id();
</script>

{#snippet text(line: ChatMessage)}{@const asking =
    systemParts(line).kind === "ask" ? askParts(line) : null}{@const deploy =
    deployParts(line)}{#if asking}<b class="font-medium text-foreground"
      >{asking.answer}</b
    >{" · "}{asking.subject}{:else if deploy}<b
      class="font-medium text-foreground">{deploy.title}</b
    >{:else if line.tag === "reminder"}{@const parts =
      reminderParts(line)}{#if parts.name}<b class="font-medium text-foreground"
        >{parts.name}</b
      >{" "}{/if}{parts.head}{:else}{line.text}{/if}{/snippet}

{#snippet stack()}{#if faces.length}<AvatarStack
      size="xs"
      class="shrink-0"
      items={faces.slice(0, STACK)}
      key={(face) => `${face.who}|${face.email}`}
      more={Math.max(0, faces.length - STACK)}
      >{#snippet face(face)}<ReaderFace {face} {vb} />{/snippet}</AvatarStack
    >{/if}{/snippet}

<div
  id={`m${first.id}`}
  data-chat-message={first.id}
  data-system-row
  data-system-line={lines.length}
  class="m-0 mt-3 flex justify-center px-3 py-1 text-center font-sans text-xs text-muted-foreground [[data-chat-row]:has(>*>[data-system-row])+[data-chat-row]>*>&:first-child]:mt-0"
>
  {#if plain}<p class="m-0">
      {first.text}
      <time datetime={new Date(first.ts).toISOString()}>{span}</time>
    </p>{:else}<button
      type="button"
      bind:this={anchor}
      data-system-trigger
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? `${ids}-events` : undefined}
      class="inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-control border-0 bg-transparent px-1.5 py-0.5 font-sans text-xs text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring aria-expanded:bg-accent/55 aria-expanded:text-foreground pointer-fine:hover:bg-accent/55 pointer-fine:hover:text-foreground"
      onpointerenter={enter}
      onpointerleave={leave}
      onclick={toggle}
    >
      {#if reminders}<Icon icon="bell-01" size={12} class="shrink-0" />{/if}
      {#if deploys}<Icon icon="rocket-01" size={12} class="shrink-0" />{/if}
      {#if asked}<Icon icon="check" size={12} class="shrink-0" />{/if}
      <span class="min-w-0 md:truncate"
        >{#if summary.same}{@render text(first)}{#if lines.length > 1}<span
              data-system-count={lines.length}
              class="ml-1 font-medium tabular-nums">×{lines.length}</span
            >{/if}{:else}{people}{#each summary.kinds as k, i (k.kind)}{i ||
            people
              ? " · "
              : ""}{kindLabel(k.kind)}<span
              data-system-count={k.n}
              class="ml-1 font-medium tabular-nums">×{k.n}</span
            >{/each}{/if}</span
      >
      <time class="shrink-0" datetime={new Date(last.ts).toISOString()}
        >{span}</time
      >
      {@render stack()}
    </button>{/if}
</div>
{#if !plain}<Popover
    bind:open={
      () => open,
      (value) => {
        open = value;
        if (!value) pinned = false;
      }
    }
    >{#if open}<PopoverContent
        id={`${ids}-events`}
        customAnchor={anchor}
        side="bottom"
        align="center"
        sideOffset={4}
        collisionPadding={8}
        trapFocus={false}
        data-system-popover
        onOpenAutoFocus={(event) => {
          if (!keyboard) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (keyboard) anchor?.focus();
        }}
        onInteractOutside={(event) => {
          if (event.target instanceof Node && anchor?.contains(event.target))
            event.preventDefault();
        }}
        onpointerenter={(event: PointerEvent) => {
          if (event.pointerType === "mouse") stay();
        }}
        onpointerleave={leave}
        class="w-96 max-w-[calc(100vw-16px)] p-0 font-sans text-xs"
      >
        <ol
          class="m-0 flex max-h-80 list-none flex-col overflow-y-auto overscroll-contain p-1.5"
        >
          {#each lines as line (line.id)}{@const kind =
              systemParts(line).kind}{@const runs =
              kind === "reminder"
                ? (statuses.get(line.id) ?? [])
                : []}{@const asking = kind === "ask" ? askParts(line) : null}
            <li
              data-system-event={line.id}
              data-system-kind={kind}
              class="flex items-center gap-2 rounded-control px-1.5 py-1 text-muted-foreground"
            >
              {#if kind === "reminder" || kind === "deploy" || asking}<Icon
                  icon={asking
                    ? asking.icon
                    : kind === "deploy"
                      ? "rocket-01"
                      : "bell-01"}
                  size={12}
                  class="shrink-0"
                />{:else}<span aria-hidden="true" class="size-3 shrink-0"
                ></span>{/if}<span
                class="min-w-0 flex-1 truncate"
                title={kind === "reminder"
                  ? reminderParts(line).body || undefined
                  : undefined}>{@render text(line)}</span
              >{#if kind === "deploy"}{@const link =
                  deployParts(line)?.link}{#if link}<a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-system-link
                    class="max-w-24 shrink-0 truncate text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
                    >{link.label || new URL(link.url).hostname}</a
                  >{/if}{/if}{#if asking}<span
                  data-system-asker
                  title={agentName({
                    name: line.agent_name,
                    who: line.via || "claude",
                    email: line.author,
                  })}
                  class="inline-flex shrink-0"
                  ><ReaderFace
                    face={{
                      kind: line.agent_kind || line.via || "claude",
                      email: line.author,
                      person: false,
                    }}
                    {vb}
                  /></span
                >{/if}{#each runs as run (`${agentOf(run.ack)}|${run.ack.email}`)}<span
                  data-system-run={run.kind}
                  title={agentName(run.ack)}
                  class="inline-flex shrink-0 items-center gap-1"
                  ><ReaderFace
                    face={{
                      kind: run.ack.kind || run.ack.who,
                      email: run.ack.email,
                      person: false,
                    }}
                    {vb}
                  /><span class="sr-only">{agentName(run.ack)}</span
                  >{stateLabel(run)}</span
                >{/each}<time
                class="shrink-0 tabular-nums"
                datetime={new Date(asking?.done.ts ?? line.ts).toISOString()}
                >{vb.hhmm(asking?.done.ts ?? line.ts)}</time
              >
            </li>{/each}
        </ol>
        {#if seenBy}<p
            data-system-seen
            class="m-0 border-t border-border px-3 py-2 text-muted-foreground"
          >
            {vb.t("Visto por {names}", { names: seenBy })}
          </p>{/if}
      </PopoverContent>{/if}</Popover
  >{/if}
