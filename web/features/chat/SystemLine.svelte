<script lang="ts">
  import { onDestroy } from "svelte";
  import type { Room } from "../../../shared/room";
  import type {
    ChatActions,
    ChatBridge,
    ChatMessage,
  } from "../../app/chatTypes";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import RichContent from "../rich-text/RichContent.svelte";
  import ReaderFace from "./ReaderFace.svelte";
  import {
    agentOf,
    footerFaces,
    prettyModel,
    reminderParts,
    systemParts,
    systemSummary,
    type MessageFooter,
    type MessageStatus,
  } from "./model";

  /** A run of system lines (presence lines and @vibe's reminders, model.ts isSystemLine) as one small centered line
   *  (Gimenes, "C + B" with a popover): a summary, the time span and the faces of the agents the lines woke. A hover,
   *  a tap, or Enter opens a popover with each line, its time and, for a reminder, who ran it and how it ended; the
   *  reminder's own text opens under it. A single presence line with no faces stays plain text. */
  let {
    lines,
    footer,
    statuses,
    vb,
    room,
    actions,
  }: {
    lines: readonly ChatMessage[];
    footer?: MessageFooter;
    /** Each message's agents and how their work on it ended (model.ts ackStatuses). */
    statuses: ReadonlyMap<number, readonly MessageStatus[]>;
    vb: ChatBridge;
    room: Room;
    actions: ChatActions;
  } = $props();
  const first = $derived(lines[0]!);
  const last = $derived(lines.at(-1)!);
  const summary = $derived(systemSummary(lines));
  const reminders = $derived(summary.kinds.some((k) => k.kind === "reminder"));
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
  const plain = $derived(lines.length === 1 && !reminders && !faces.length);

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

{#snippet text(line: ChatMessage)}{#if line.tag === "reminder"}{@const parts =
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
      <span class="min-w-0 md:truncate"
        >{#if summary.same}{@render text(first)}{#if lines.length > 1}<span
              data-system-count={lines.length}
              class="ml-1 font-medium tabular-nums">×{lines.length}</span
            >{/if}{:else}{people}{#each summary.kinds as k (k.kind)}{" · "}{kindLabel(
              k.kind,
            )}<span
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
        class="w-80 max-w-[calc(100vw-16px)] p-0 font-sans text-xs"
      >
        <ol
          class="m-0 flex max-h-80 list-none flex-col overflow-y-auto overscroll-contain p-1.5"
        >
          {#each lines as line (line.id)}{@const kind = systemParts(line).kind}
            <li data-system-event={line.id} data-system-kind={kind}>
              {#if kind === "reminder"}{@const runs =
                  statuses.get(line.id) ?? []}{@const body =
                  reminderParts(line).body}
                <details class="group/event">
                  <summary
                    class="flex cursor-pointer list-none items-start gap-2 rounded-control px-1.5 py-1 text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-fine:hover:bg-accent [&::-webkit-details-marker]:hidden"
                    ><Icon
                      icon="chevron-right"
                      size={12}
                      class="mt-0.5 shrink-0 transition-transform group-open/event:rotate-90 motion-reduce:transition-none"
                    /><span class="min-w-0 flex-1"
                      >{@render text(line)}{#if runs.length}<span
                          class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1"
                          >{#each runs as run (`${agentOf(run.ack)}|${run.ack.email}`)}<span
                              data-system-run={run.kind}
                              title={agentName(run.ack)}
                              class="inline-flex items-center gap-1"
                              ><ReaderFace
                                face={{
                                  kind: run.ack.kind || run.ack.who,
                                  email: run.ack.email,
                                  person: false,
                                }}
                                {vb}
                              /><span class="sr-only">{agentName(run.ack)}</span
                              >{stateLabel(run)}</span
                            >{/each}</span
                        >{/if}</span
                    ><time
                      class="shrink-0 tabular-nums"
                      datetime={new Date(line.ts).toISOString()}
                      >{vb.hhmm(line.ts)}</time
                    ></summary
                  >{#if body}<div
                      data-system-prompt
                      class="mx-1.5 mb-1 max-h-60 overflow-y-auto rounded-control bg-muted/50 px-2.5 py-2 text-xs text-foreground"
                    >
                      <RichContent
                        text={body}
                        mode="markdown"
                        {room}
                        {actions}
                        names={vb.knownNames}
                        pageUrl={vb.pageUrl}
                        fileLabel={vb.t("arquivo")}
                        t={vb.t}
                      />
                    </div>{/if}
                </details>{:else}<div
                  class="flex items-start gap-2 px-1.5 py-1 text-muted-foreground"
                >
                  <span aria-hidden="true" class="size-3 shrink-0"></span><span
                    class="min-w-0 flex-1">{line.text}</span
                  ><time
                    class="shrink-0 tabular-nums"
                    datetime={new Date(line.ts).toISOString()}
                    >{vb.hhmm(line.ts)}</time
                  >
                </div>{/if}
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
