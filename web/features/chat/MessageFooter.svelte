<script module lang="ts">
  // One seen popover in the room at a time: hovering another message's faces while one is still closing (the hover
  // intent's delay) hands it over at once instead of showing two.
  const open = $state({ id: "" });
</script>

<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import type { ChatBridge } from "../../app/chatTypes";
  import type { ChatActions } from "../../app/chatTypes";
  import type { MessageFooter, MessageStatus } from "./model";
  import {
    RESUME_TRIES,
    agentOf,
    agentOfPerson,
    footerFaces,
    isBotOwner,
    prettyModel,
  } from "./model";
  import { agentMark } from "../../lib/components/agent";
  import AvatarStack from "../../lib/components/AvatarStack.svelte";
  import ReaderFace from "./ReaderFace.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { onDestroy } from "svelte";
  let {
    footer,
    vb,
    onresume,
    agentSwitch,
    onopen,
    onanswer,
    fresh,
  }: {
    footer: MessageFooter;
    vb: ChatBridge;
    /** "Pedir de novo": replies to the message with "@<agent> retoma isto?" (Message). Resolves false when it did not go. */
    onresume?: (status: MessageStatus) => Promise<boolean>;
    agentSwitch?: ChatActions["agentSwitch"];
    /** Opens the thread that an agent took a message to. */
    onopen?: (thread: string) => void;
    /** "Responder": goes to the question your agent asked in the room. */
    onanswer?: (ask: NonNullable<MessageStatus["ask"]>) => void;
    /** The faces (`agent|email`) that came after the first draw: they fade in. */
    fresh?: (face: string) => boolean;
  } = $props();
  const doing = $derived(footer.statuses.filter((s) => s.kind === "doing"));
  const others = $derived(
    footer.statuses.filter((s) => s.kind !== "doing" && s.kind !== "blocked"),
  );
  // The notice (stopped.ts): one line, yours first; the others are a number. Why it stopped is only in your title.
  const paused = $derived.by(() => {
    const all = footer.statuses
      .filter((s) => s.kind === "blocked")
      .map((status) => ({ status, own: agentSwitch?.stopped?.(status.ack) }))
      .sort((a, b) => Number(!!b.own) - Number(!!a.own));
    const [first] = all;
    if (!first) return null;
    const { status, own } = first;
    const agent = status.ack.name || prettyModel(status.ack.who);
    return {
      status,
      says: status.ask
        ? vb.t("Seu agent fez uma pergunta pra você")
        : !own
          ? vb.t("{who} está em pausa", { who: who(status.ack) })
          : own.machine
            ? vb.t(
                "Seu agent @{agent} precisa de você na tela dele, em {machine}",
                { agent, machine: own.machine },
              )
            : vb.t("Seu agent @{agent} precisa de você na tela dele", {
                agent,
              }),
      retry: status.ask ? undefined : own?.retry,
      more: all.length - 1,
    };
  });
  // What the working line says, on one line: one agent by its name; more are a number, their names are in the list.
  const work = $derived.by(() => {
    const [one] = doing;
    if (!one) return null;
    const alone = doing.length === 1,
      epic = doing.every((s) => s.work?.epic?.id === one.work?.epic?.id)
        ? one.work?.epic
        : undefined,
      task = epic ? undefined : one.work?.task,
      nth = alone ? one.on?.nth : undefined;
    const says = epic
      ? vb.t(alone ? "está trabalhando em" : "estão trabalhando em")
      : nth
        ? `${vb.t("está fazendo a {n}ª mensagem", { n: nth })}${task ? ":" : ""}`
        : task
          ? vb.t(alone ? "está fazendo:" : "estão fazendo:")
          : doing.every((s) => s.work?.elsewhere)
            ? vb.t(alone ? "está trabalhando nisso" : "estão trabalhando nisso")
            : alone
              ? vb.t("está fazendo isso")
              : vb.t("estão fazendo isso");
    return {
      who: alone ? who(one.ack) : vb.t("{n} agentes", { n: doing.length }),
      mark: agentMark(one.ack.kind || one.ack.who),
      says,
      epic,
      task,
      ts: alone && !epic && !task ? one.ack.ts : 0,
    };
  });
  // One try at a time: the button waits for the room's answer; the room's copy of the reply then turns the line to
  // "está fazendo isso" (model.ts resumeStatuses).
  let asking = $state(false);
  async function resume(status: MessageStatus) {
    if (asking || !onresume) return;
    asking = true;
    try {
      await onresume(status);
    } finally {
      asking = false;
    }
  }
  let opened = $state(false),
    hovered = $state(false),
    focused = $state(false),
    dismissed = $state(false);
  const ids = $props.id();
  const shown = $derived(
    !dismissed && open.id === ids && (opened || hovered || focused),
  );
  const claim = () => {
    open.id = ids;
  };
  // Hover intent: leaving the stack closes the popover only after a short delay, which entering the popover (or the
  // stack again) cancels, so the pointer can travel to it and scroll the list. The popover's bridge covers the gap.
  const CLOSE_DELAY = 180;
  let closing: ReturnType<typeof setTimeout> | undefined;
  const stay = () => {
    clearTimeout(closing);
    closing = undefined;
  };
  const leave = () => {
    stay();
    closing = setTimeout(() => {
      closing = undefined;
      hovered = false;
    }, CLOSE_DELAY);
  };
  onDestroy(stay);
  // Where the popover opens: above the faces, 8px off; below them when the room above (the scrolling list's top, or
  // the window's) is too short for it. Measured each time it opens, before it is seen.
  let group = $state<HTMLElement>();
  let popover = $state<HTMLElement>();
  let below = $state(false);
  const scrollTop = (el: HTMLElement) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const y = getComputedStyle(p).overflowY;
      if (y === "auto" || y === "scroll") return p.getBoundingClientRect().top;
    }
    return 0;
  };
  $effect.pre(() => {
    if (!shown) below = false;
  });
  $effect(() => {
    if (!shown || !group || !popover) return;
    const room =
      group.getBoundingClientRect().top - Math.max(0, scrollTop(group));
    below = room < popover.offsetHeight;
  });
  // The popover's two groups, people first; their labels show only when both are there.
  const people = $derived(footer.readers.filter((r) => r.receipt.person));
  // An agent at work on a message of this run has its own row.
  const agentReaders = $derived(
    footer.readers.filter(
      ({ receipt }) =>
        !receipt.person &&
        !doing.some(
          ({ ack }) =>
            agentOf(ack) === agentOf(receipt) && ack.email === receipt.email,
        ),
    ),
  );
  const agentCount = $derived(
    agentReaders.length + footer.passed.length + doing.length,
  );
  type AgentRow = {
    name?: string | null;
    who: string;
    kind?: string | null;
    email: string;
  };
  /** An agent's name as its parts, in the language's order ("claude-3 de Ana", "Ana's claude-3"): the app's
   *  "{via} de {who}" with the agent cut out, so the person's part can be muted. */
  const agentName = (row: AgentRow) => {
    // A bot has no person part (agentOfPerson).
    if (isBotOwner(row.email))
      return { before: "", agent: row.name || prettyModel(row.who), after: "" };
    const [before = "", after = ""] = vb
      .t("{via} de {who}", { via: "\u0000", who: vb.name(row.email) })
      .split("\u0000");
    return { before, agent: row.name || prettyModel(row.who), after };
  };
  const read = $derived(footer.readers.filter((r) => r.read).length);
  // Readers and the agents that looked and passed, one face each.
  // Two or more at work: their faces too, so the list that names them opens.
  const faces = $derived(footerFaces(footer, doing.length > 1));
  const STACK = 3;
  const stack = $derived(faces.slice(0, STACK));
  const more = $derived(Math.max(0, faces.length - STACK));
  const count = $derived(
    !footer.readers.length
      ? vb.t("Agents que olharam")
      : read === footer.readers.length
        ? vb.t("visto por {n}", { n: read })
        : vb.t("visto por {n} de {m}", { n: read, m: footer.readers.length }),
  );
  /** An agent with its person, as its messages sign: "claude-3 de Ana" (its @name here), or the model on older rows. */
  const who = (row: { name?: string | null; who: string; email: string }) =>
    agentOfPerson(vb, row.name || prettyModel(row.who), row.email);
  /** A reader's name: a person's own ("Ana"), an agent's with its person ("claude-3 de Ana"). */
  const readerName = (reader: MessageFooter["readers"][number]) =>
    reader.receipt.person ? vb.name(reader.receipt.email) : who(reader.receipt);
  // "Visto por Ana, Bia e Claude de Ana": who read it, people first (the model's order), in the app's language. The
  // stack's accessible name (a screen reader hears the names); the popover's title is only "Visto por", its rows name them.
  const seenBy = $derived.by(() => {
    const names = footer.readers.filter((r) => r.read).map(readerName);
    if (!names.length) return "";
    let list: string;
    try {
      list = new Intl.ListFormat(vb.locale, { type: "conjunction" }).format(
        names,
      );
    } catch {
      list = names.join(", ");
    }
    return vb.t("Visto por {names}", { names: list });
  });
  const partial = $derived(
    footer.readers
      .filter((r) => r.upTo)
      .map((r) => `${readerName(r)} ${readState(r)}`),
  );
  const label = $derived(
    [
      seenBy && read < footer.readers.length
        ? `${seenBy} · ${count}`
        : seenBy || count,
      ...partial,
    ].join(" · "),
  );
  /** Whether a reader read it, or how far in the run. */
  function readState(reader: MessageFooter["readers"][number]) {
    if (reader.read) return vb.t("leu");
    if (reader.upTo)
      return reader.upTo === 1
        ? vb.t("leu só a 1ª")
        : vb.t("leu até a {n}ª", { n: reader.upTo });
    return vb.t(reader.receipt.person ? "leu em parte" : "recebeu");
  }
</script>

<!-- A row's face in the popover, 20px: a person's own avatar, or an agent's ✻ tile with its person in the corner, as
     the messages draw them. -->
{#snippet rowAvatar(email: string, agent?: AgentRow)}{#if !agent}<Avatar
      subject={{ kind: "person", email, version: vb.avatarVersion(email) }}
      size="xs"
      data-avatar="person"
      class="size-5 shrink-0"
    />{:else}<span class="relative size-5 shrink-0"
      ><Avatar
        subject={{ kind: "agent", via: agent.kind || agent.who }}
        size="xs"
        tint
        class="size-5 text-[10px]"
      /><Avatar
        subject={{ kind: "person", email, version: vb.avatarVersion(email) }}
        size="3xs"
        data-avatar="person"
        class="absolute -right-1 -bottom-1 size-3 ring-[1.5px] ring-popover"
      /></span
    >{/if}{/snippet}

<!-- A row's name: a person's own; an agent's, and whose agent it is, muted ("claude-3 de Ana", "Ana's claude-3"). -->
{#snippet rowName(email: string, agent?: AgentRow)}<span
    class="min-w-0 flex-1 break-words"
    >{#if !agent}{vb.name(email)}{:else}{@const name =
        agentName(agent)}{#if name.before.trim()}<span
          data-reader-owner
          class="text-muted-foreground">{name.before}</span
        >{/if}{name.agent}{#if name.after.trim()}<span
          data-reader-owner
          class="text-muted-foreground">{name.after}</span
        >{/if}{/if}</span
  >{/snippet}

<!-- A group's label: the same 8px to its first row in both groups (the group's gap); it stays at the top of the list
     while its group scrolls under it. -->
{#snippet groupLabel(text: string)}<p
    data-readers-label
    class="sticky top-0 z-10 -mx-3 m-0 bg-popover px-3 text-xs leading-4 text-muted-foreground"
  >
    {text}
  </p>{/snippet}

<!-- A reader's row: face, name, and whether they read it. -->
{#snippet readerRow(reader: MessageFooter["readers"][number])}<div
    data-reader-row={reader.receipt.person ? "person" : "agent"}
    class="flex items-center gap-2"
  >
    {@render rowAvatar(
      reader.receipt.email,
      reader.receipt.person ? undefined : reader.receipt,
    )}{@render rowName(
      reader.receipt.email,
      reader.receipt.person ? undefined : reader.receipt,
    )}<span>{readState(reader)}</span>
  </div>{/snippet}

<!-- Esc closes it also when only the pointer opened it (the stack has no focus then). -->
<svelte:window
  onkeydown={(event) => {
    if (event.key === "Escape" && shown && !focused) {
      stay();
      dismissed = true;
      opened = false;
    }
  }}
/>

{#snippet oneFace(face: (typeof faces)[number])}<ReaderFace
    {face}
    {vb}
    fresh={fresh?.(`${face.who}|${face.email}`)}
  />{/snippet}

<!-- The agents at work: always one line, cut with "…", so it never makes the row taller. The task's place stays whole. -->
{#snippet doingLine()}{#if work}<span
      data-ack-state="doing"
      class="flex min-w-0 items-center gap-1"
      title={[work.who, work.says, work.epic?.title ?? work.task?.title]
        .filter(Boolean)
        .join(" ")}
      ><span
        aria-hidden="true"
        data-ack-mark
        class="inline-block shrink-0 animate-spin motion-reduce:animate-none"
        >{work.mark}</span
      ><span
        class={[
          "min-w-8 truncate",
          // On a narrow screen the name is cut before what it does ("está fazendo a 1ª mensagem").
          !work.epic && !work.task && "shrink-[999]",
        ]}>{work.who}</span
      ><span class="min-w-0 truncate"
        >{work.says}{#if work.epic}{@const epic = work.epic}{" "}<button
            type="button"
            data-working-epic={epic.id}
            class="cursor-pointer border-0 bg-transparent p-0 font-sans font-medium text-inherit underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            onclick={() => onopen?.(epic.id)}>{epic.title}</button
          >{:else if work.task}{" "}<span data-working-task class="font-medium"
            >{work.task.title}</span
          >{/if}{#if work.ts}<span class="max-md:hidden"
            >{" "}·
            <time title={vb.dateTime?.(work.ts)}>{vb.ago(work.ts)}</time></span
          >{/if}</span
      >{#if work.task}<span class="shrink-0"
          >· {vb.t("{i} de {n}", { i: work.task.k, n: work.task.n })}</span
        >{/if}</span
    >{/if}{/snippet}

<!-- An agent that stopped at a question: one line too, cut with "…"; its button is never cut. A phone draws "Tentar de
     novo" as its icon, so the words have the place. -->
{#snippet pausedLine()}{#if paused}{@const ask =
      paused.status.ask}{@const retry = paused.retry}<span
      data-ack-state="blocked"
      data-agent-notice={ask
        ? "asked"
        : retry || paused.status.ack.note
          ? "needs"
          : "paused"}
      class="flex min-w-0 items-center gap-2"
      ><span
        class={[
          // A phone has room for the words only in two short lines: both fit in the line's 24 px.
          "min-w-0 max-md:line-clamp-2 max-md:text-[11px] max-md:leading-3 md:truncate",
          (ask || retry) && "text-warning",
        ]}
        title={[paused.says, paused.status.ack.note].filter(Boolean).join(": ")}
        >{ask ? "❓" : "⏸"} {paused.says}</span
      >{#if paused.more}<span class="shrink-0">+{paused.more}</span
        >{/if}{#if ask && onanswer}<Button
          variant="outline"
          size="xs"
          class="shrink-0"
          data-agent-notice-answer
          onclick={() => onanswer(ask)}>{vb.t("Responder")}</Button
        >{:else if retry}<Button
          variant="outline"
          size="xs"
          class="shrink-0"
          data-agent-notice-retry
          aria-label={vb.t("Tentar de novo")}
          title={vb.t("Fecha e abre o agent de novo")}
          onclick={() => void retry()}
          ><Icon icon="refresh-cw-01" size={12} /><span class="max-md:hidden"
            >{vb.t("Tentar de novo")}</span
          ></Button
        >{/if}</span
    >{/if}{/snippet}

{#snippet check()}<span
    aria-hidden="true"
    data-readers-check
    class="inline-flex h-3 min-w-3 shrink-0 items-center justify-center rounded-full bg-muted pr-[3px] pl-[4px] text-[7px] font-bold leading-none tracking-[-0.25em] text-muted-foreground ring-2 ring-background"
    >{read ? "✓✓" : "✓"}</span
  >{/snippet}

<div
  data-message-footer
  class={[
    "flex items-center justify-end gap-2 text-xs text-muted-foreground",
    // "Pedir de novo" is never cut: it may take a second line.
    others.length > 0 && "flex-wrap",
  ]}
>
  {#if doing.length}{@render doingLine()}{/if}{@render pausedLine()}
  {#each others as status (`${agentOf(status.ack)}|${status.ack.email}|${status.on?.id ?? 0}`)}
    <span
      data-ack-state={status.kind}
      class={status.kind === "waiting"
        ? "min-w-0 truncate"
        : "whitespace-pre-wrap break-words"}
      title={status.kind === "waiting"
        ? vb.t("aguardando {who}", {
            who: status.owners.map(vb.name).join(", "),
          })
        : undefined}
    >
      {#if status.kind === "waiting"}⏳ {vb.t("aguardando {who}", {
          who: status.owners.map(vb.name).join(", "),
        })}
      {:else}– {vb.t("{who} parou", {
          who: who(status.ack),
        })}{/if}{#if status.on}{` · ${vb.t("{n}ª mensagem", { n: status.on.nth })}`}{/if}
      {#if status.resume && status.resume.tries >= RESUME_TRIES}
        · <span data-resume-unanswered>{vb.t("sem resposta")}</span
        >{:else if status.kind !== "waiting"}
        · <time title={vb.dateTime?.(status.ack.ts)}
          >{vb.ago(status.ack.ts)}</time
        >{/if}
    </span>
    <!-- Only under your own request (resumeStatuses): ask the agent again, or turn it on when it is yours and off. -->
    {#if status.resume && onresume}{#if agentSwitch?.off(status.ack)}<Button
          variant="outline"
          size="xs"
          data-resume="turn-on"
          onclick={() => agentSwitch?.turnOn(status.ack)}
          >{vb.t("Ligar {agent}", {
            agent: status.ack.name || prettyModel(status.ack.who),
          })}</Button
        >{:else}<Button
          variant="outline"
          size="xs"
          data-resume="ask"
          disabled={asking}
          onclick={() => resume(status)}
          ><Icon icon="refresh-cw-01" size={12} />{vb.t(
            "Pedir de novo",
          )}</Button
        >{/if}{/if}
  {/each}
  {#if faces.length}
    <div
      role="group"
      aria-label={label}
      class="relative shrink-0"
      bind:this={group}
      onpointerenter={() => {
        stay();
        claim();
        hovered = true;
        dismissed = false;
      }}
      onpointerleave={leave}
    >
      <Button
        variant="ghost"
        size="sm"
        class="h-auto gap-1 px-1 py-1"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={`${ids}-readers`}
        aria-describedby={shown ? `${ids}-readers` : undefined}
        onfocus={() => {
          claim();
          focused = true;
          dismissed = false;
        }}
        onblur={() => {
          focused = false;
          opened = false;
        }}
        onclick={() => {
          claim();
          opened = !opened;
          dismissed = !opened;
        }}
        onkeydown={(event) => {
          if (event.key === "Escape") {
            dismissed = true;
            opened = false;
            event.stopPropagation();
          }
        }}
      >
        <!-- The same stack as the phone's room bar: at most three faces, each on
             top of the one to its left, then +X, then the ✓✓ on top, tucked into
             the last one's bottom-right. Each face's agent badge sits at its
             bottom-left, so the face to its right never covers it. -->
        <!-- On a phone, one face and "+N": less to cover on a narrow screen. 16px faces (xs): alone under a message, they are a 16px line (Message). -->
        <AvatarStack
          size="xs"
          class="max-md:hidden"
          items={stack}
          key={(face) => `${face.who}|${face.email}`}
          {more}
          after={footer.readers.length ? check : undefined}
          face={oneFace}
        /><AvatarStack
          size="xs"
          class="md:hidden"
          items={faces.slice(0, 1)}
          key={(face) => `${face.who}|${face.email}`}
          more={faces.length - 1}
          after={footer.readers.length ? check : undefined}
          face={oneFace}
        />
      </Button>
      {#if shown}<div
          id={`${ids}-readers`}
          data-readers-popover
          role="tooltip"
          data-placement={below ? "below" : "above"}
          bind:this={popover}
          class={[
            // Anchored to the faces: its right edge on the stack's, as wide as its rows need (240–320px, never wider
            // than the screen).
            "absolute right-0 z-20 w-max max-w-[min(20rem,calc(100vw-2rem))] min-w-60",
            below ? "top-full pt-2" : "bottom-full pb-2",
          ]}
        >
          <!-- The wrapper's pb-2 (pt-2 below) is the 8px off the faces and the hover bridge over it. The box clips at its rounded edge: the
               list scrolls right to the box's bottom and sides, and its own bottom padding scrolls with it, so a cut
               row runs under the edge and the last row still has room under it. -->
          <div
            data-readers-box
            class="flex flex-col overflow-hidden rounded-surface border border-border bg-popover text-popover-foreground shadow-md"
          >
            <!-- Always the title, also when nobody has read it yet (only "recebeu", or agents that stopped). -->
            <p data-readers-seen-by class="m-0 px-3 pt-3 pb-2 font-medium">
              {vb.t("Visto por")}
            </p>
            <!-- About five and a half rows, then the whole list scrolls inside (the cut row shows there is more). Groups
               are 12px apart; in each, the label and the rows are 8px apart. -->
            <div
              data-readers-list
              class="max-h-44 overflow-y-auto overscroll-contain"
            >
              <div class="flex flex-col gap-3 px-3 pb-3">
                {#if people.length}<div
                    data-readers-group="people"
                    class="flex flex-col gap-2"
                  >
                    {#if agentCount}{@render groupLabel(
                        vb.t("Pessoas"),
                      )}{/if}{#each people as reader (`${agentOf(reader.receipt)}|${reader.receipt.email}`)}{@render readerRow(
                        reader,
                      )}{/each}
                  </div>{/if}{#if agentCount}<div
                    data-readers-group="agents"
                    class="flex flex-col gap-2"
                  >
                    {#if people.length}{@render groupLabel(
                        vb.t("Agents"),
                      )}{/if}{#each agentReaders as reader (`${agentOf(reader.receipt)}|${reader.receipt.email}`)}{@render readerRow(
                        reader,
                      )}{/each}{#each doing as status, i (i)}<div
                        data-ack-state="doing"
                        data-reader-row="agent"
                        class="flex items-center gap-2"
                      >
                        {@render rowAvatar(
                          status.ack.email,
                          status.ack,
                        )}{@render rowName(status.ack.email, status.ack)}<span
                          >{status.on
                            ? vb.t("fazendo a {n}ª", { n: status.on.nth })
                            : vb.t("fazendo")}{#if status.ack.ts}{" "}·
                            <time title={vb.dateTime?.(status.ack.ts)}
                              >{vb.ago(status.ack.ts)}</time
                            >{/if}</span
                        >
                      </div>{/each}{#each footer.passed as status (`${agentOf(status.ack)}|${status.ack.email}`)}<div
                        data-ack-state={status.kind}
                        data-reader-row="agent"
                        class="flex items-center gap-2"
                      >
                        {@render rowAvatar(
                          status.ack.email,
                          status.ack,
                        )}{@render rowName(status.ack.email, status.ack)}<span
                          >{vb.t(status.kind === "done" ? "terminou" : "parou")} ·
                          <time title={vb.dateTime?.(status.ack.ts)}
                            >{vb.ago(status.ack.ts)}</time
                          ></span
                        >
                      </div>{/each}
                  </div>{/if}
              </div>
            </div>
          </div>
        </div>{/if}
    </div>
  {/if}
</div>
