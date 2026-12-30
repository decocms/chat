<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { AgentKind } from "../../../shared/agentKinds";
  import type {
    AgentsResult,
    RoomAgentRemoving,
    RoomAgentRow,
  } from "../../../shared/schemas";
  import type { RoomAgentSession } from "./room";
  import { callableOf, usageMeters } from "./model";
  import { agentStopped, stoppedAgents } from "../chat/stopped";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import AgentLogo from "./AgentLogo.svelte";
  import AgentGauge from "./AgentGauge.svelte";
  import CardPopover from "../profile/CardPopover.svelte";
  import { agentLive, agentRoom, provideAgentRoom } from "../profile/agentLive";
  import { prettyModel } from "../chat/model";
  import { agentAvatarUrl } from "../../../shared/avatar";
  import { KIND_NAME, machineLabel } from "./wizard";
  import { agentStage, type AgentStage } from "../../../shared/agentStage";
  import {
    agentStatus as statusOf,
    type AgentStatusAction,
    type AgentStatusTone,
  } from "../../../shared/agentStatus";
  import {
    agentStatusButton,
    agentStatusCommand,
    agentStatusCopies,
    agentStatusText,
    agentStatusWord,
  } from "../../../shared/agentStageText";
  /**
   * Your agents in this room (Gimenes #6283, #6288), one flat list in the "Seus agents" accordion: each agent like a
   * person, with its kind's logo, its name (its @ in this room) with its status in one word, its model, computer and
   * CLI or app under it (or what it needs from you, shared/agentStatus.ts, with at most one button), and how much of
   * its plan's week it used (AgentGauge). With the mouse over it, the gauge is its switch for this room, and edit and
   * remove take the status's place; a click opens its card (Gimenes, thread 0d4fa0f9 msgs 11528, 11545, 11569, 11579).
   * An agent you turned off is muted and its logo black and white.
   * The switch is your intent only (Pamela, thread 7320b629): a drop never turns it off (#1589). Every agent of yours
   * here (owner, Dec 2026): the ones your machines' runners open and the ones a session opened by hand, each with edit
   * and remove; then your cloud sandboxes. Every pencil opens the agent dialog (`onedit`: picture and name, and the repo
   * folder for an agent on this computer). `fresh` is the agent just added: it grows into the list.
   */
  let {
    owner,
    data,
    lang = "pt",
    fresh = null,
    phone = false,
    ago,
    onretry,
    onedit,
  }: {
    owner: RoomAgentSession;
    data: AgentsResult;
    lang?: "pt" | "en";
    /** The name of the agent just added in the wizard. */
    fresh?: string | null;
    /** A phone: a status about the computer names it. */
    phone?: boolean;
    /** "há 3 h": when an agent's offline computer was last seen. */
    ago?: (ts: number) => string;
    /** "Tentar de novo": turn the agent off and on again (a new launch). */
    onretry?: (agent: string) => void;
    /** The pencil of your agent: open the agent dialog (AgentAddWizard `edit`) for this agent id. */
    onedit: (id: string) => void;
  } = $props();
  /** The room's clock (it ticks every 10 s): the opening stages' time limits read it. */
  const view = untrack(() => owner.state);
  const now = $derived($view.now);
  /** The agents that stopped at a question, from the room (chat/stopped.ts). */
  const stopped = $derived(
    $view.room ? stoppedAgents($view.room, now) : new Map(),
  );
  const text = (key: RoomAgentCopyKey, vars?: Record<string, string>) =>
    roomAgentText(lang, key).replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? "");
  /** Your rows in the room's list (shared/callable.ts): this list, the @ list and the sidebar read the same ones. */
  const rows = $derived(
    callableOf(data, owner.account).filter(
      (row) => row.email === owner.account,
    ),
  );
  const machines = $derived(data.machines ?? []);
  /** Your agents as their rows say (name, kind, switch, listening), with their computer from `mine`. An agent whose
   *  name a sandbox of this room already has is no row (one row per name): it is still listed, with a hint to rename
   *  it, so it does not vanish. */
  const agents = $derived.by(() => {
    const all = data.mine ?? [];
    const listed = rows.flatMap((row) => {
      const p =
        row.source === "agent" ? all.find((x) => x.id === row.id) : undefined;
      return p
        ? [
            {
              ...p,
              name: row.name,
              kind: row.kind,
              on: row.on,
              listening: row.listening,
              taken: false,
            },
          ]
        : [];
    });
    return [
      ...listed,
      ...all
        .filter((p) => !listed.some((x) => x.id === p.id))
        .map((p) => ({ ...p, taken: true })),
    ];
  });
  /** Your cloud sandboxes in this room, with their machine's switch and state. */
  const sandboxes = $derived(
    rows.flatMap((row) => {
      if (row.source !== "sandbox") return [];
      const m = machines.find((x) => x.id === row.machine);
      return [{ ...row, paused: m ? !m.online : false }];
    }),
  );
  const name = (raw: string | null) =>
    machineLabel(raw ?? text("computer"), lang);
  // Its card reads the room's own roster (RoomScene). In the smart Inbox there is no room around it: this list's.
  const room =
    agentRoom() ??
    provideAgentRoom({
      live: (email, agent) =>
        agentLive({ presence: data, me: owner.account, now }, email, agent),
      get me() {
        return owner.account;
      },
      toggle: (agent, on) => deliver({ agent }, on),
      ago: (ts) => ago?.(ts) ?? "",
    });

  type Tone = AgentStatusTone;
  /** The line is muted while the app handles it alone; strong only when it needs you. Its dot carries the tone. */
  const STATUS_TONE: Record<Tone, string> = {
    on: "text-muted-foreground",
    wait: "text-muted-foreground",
    off: "text-muted-foreground",
    bad: "font-medium text-foreground",
  };
  const DOT_TONE: Record<Tone, string> = {
    on: "bg-brand",
    wait: "bg-warning",
    off: "bg-muted-foreground",
    bad: "bg-destructive",
  };
  /** A status about the computer names it only when you have more than one, or on a phone (Pamela, thread 7320b629). */
  const named = $derived(
    phone ||
      new Set((data.mine ?? []).map((p) => p.machine).filter(Boolean)).size > 1,
  );
  /** How the agent is here (shared/agentStatus.ts): its stage now (shared/agentStage.ts) and the server's relaunches.
   *  The switch is your intent: a failed stage is a line next to it, never a switch that looks off. */
  const agentStatus = (
    p: RoomAgentRow & { taken: boolean },
  ): {
    word: string;
    label: string;
    tone: Tone;
    asleep: boolean;
    stage: AgentStage;
    spin: boolean;
    action?: AgentStatusAction;
    /** Opened by hand, its session gone: no switch can bring it back (owner, msg 7481), only edit and remove. */
    down: boolean;
  } => {
    const at = statusOf(
      { ...p, stopped: agentStopped(stopped, owner.account, p) },
      now,
    );
    // It listens (its runner does that all the time) and took a request: it works, as its card says.
    const st =
      at.kind === "listening" && room.live(owner.account, p.name)?.task
        ? { ...at, kind: "working" as const }
        : at;
    return {
      word: agentStatusWord(lang, st.kind),
      asleep: st.kind === "asleep",
      label: agentStatusText(lang, st.kind, {
        agent: KIND_NAME[p.kind],
        ...(named ? { machine: name(p.machine_name) } : {}),
      }),
      tone: st.tone,
      stage: agentStage(p, now).stage,
      spin: st.kind === "starting" || st.kind === "retrying",
      action: st.action,
      down: st.kind === "closed",
    };
  };
  /** Under its name: its model (its client while no session of it runs), its computer, and what runs it there: the
   *  desktop app, the CLI, or a session opened by hand. An offline computer says when it was last seen instead. */
  const line = (p: RoomAgentRow & { taken: boolean }, asleep: boolean) => {
    if (p.taken) return [text("agentSandboxName")];
    const at = rows.find((row) => row.id === p.id)?.process;
    const who = data.agents.find((a) => at && a.id === at)?.who;
    const machine = machines.find((m) => m.id === p.machine);
    const seen = asleep ? (p.down_at ?? machine?.seen_at) : null;
    return [
      who && who !== p.kind
        ? prettyModel(who).replace(/^Claude /, "")
        : KIND_NAME[p.kind],
      name(p.machine_name),
      seen && ago
        ? ago(seen)
        : !p.managed
          ? text("rowSession")
          : machine?.kind === "herdr-app"
            ? "app"
            : "CLI",
    ];
  };
  /** How much of its plan's week it used, as its card says; null = its runner did not say. */
  const week = (p: RoomAgentRow) => {
    const u = usageMeters(p.usage, lang, now || undefined);
    const m = u?.meters.find((x) => x.key === "seven_day");
    return u && m ? { pct: m.pct, stale: u.stale } : null;
  };
  /** The one button of a row: start it again, or copy the command its computer needs. */
  let copiedId = $state<string | null>(null),
    copyTimer: ReturnType<typeof setTimeout> | undefined;
  const command = (p: RoomAgentRow, action: "update" | "install") =>
    agentStatusCommand(action, p.kind, p.fail_detail);
  async function act(p: RoomAgentRow, action: AgentStatusAction) {
    if (!owner.current()) return;
    error = "";
    if (action === "retry") return onretry?.(p.id);
    try {
      await navigator.clipboard.writeText(command(p, action));
      if (!active) return;
      copiedId = p.id;
    } catch {
      if (active) error = text("copyFailed");
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copiedId = null), 1500);
  }

  let busy = $state(false),
    error = $state(""),
    active = true;
  /** The picture of an agent: its tile shows it, else its kind's mark. */
  const picture = (p: Pick<RoomAgentRow, "id" | "avatar">) =>
    p.avatar ? agentAvatarUrl(owner.roomId, p.id, p.avatar) : undefined;
  async function remove(p: Pick<RoomAgentRow, "id">) {
    if (busy) return;
    busy = true;
    error = "";
    notice = "";
    const status = await owner.removeAgent(p.id);
    if (!active) return;
    busy = false;
    if (status !== null) error = text("agentRemoveFailed");
  }
  const deliver = (
    target: { agent: string } | { machine: string },
    on: boolean,
  ) => {
    if (owner.current()) void owner.delivery(target, on);
  };
  /**
   * The trash (product owner, Dec 2026): a runner's agent you removed stays as "encerrando…" until its runner reports
   * that it killed the agent's processes (`data.removing`, src/desiredState.ts), then its row leaves. It leaves anyway
   * after REMOVE_WAIT, or at once when its machine is offline, and the line under the list says so.
   */
  const REMOVE_WAIT = 30_000;
  /** The row's leave motion (grid rows to 0, fade), as the Inbox's rows. */
  const LEAVE_MS = 200;
  type Closing = RoomAgentRemoving & { deadline: number };
  let closing = $state<Record<string, Closing>>({}),
    leaving = $state<Record<string, true>>({}),
    notice = $state("");
  /** Rows that left already: a later read that still lists one does not bring it back. */
  const left = new Set<string>();
  const removeTimers = new Map<string, ReturnType<typeof setTimeout>>();
  function leave(id: string, why: "done" | "late" | "offline") {
    const r = closing[id];
    if (!r || leaving[id] || left.has(id)) return;
    // Its kill failed (even SIGKILL left a pid): the row stays with the reason until its runner reports it killed.
    if (r.error && why !== "done") return;
    left.add(id);
    clearTimeout(removeTimers.get(id));
    leaving[id] = true;
    if (why !== "done")
      notice = text(why === "late" ? "removeLate" : "removeOffline", {
        name: r.name,
        machine: name(r.machine_name),
      });
    removeTimers.set(
      id,
      setTimeout(() => {
        removeTimers.delete(id);
        delete closing[id];
        delete leaving[id];
      }, LEAVE_MS),
    );
  }
  $effect(() => {
    const removing = data.removing ?? [];
    untrack(() => {
      for (const r of removing) {
        // A kill that failed brings its row back, also after it left (late or offline): the error must show.
        if (r.error && left.has(r.id)) {
          left.delete(r.id);
          clearTimeout(removeTimers.get(r.id));
          delete leaving[r.id];
        }
        if (left.has(r.id)) continue;
        if (!closing[r.id]) {
          // Its age by the server's clock: a client clock behind the server's does not wait longer.
          const deadline =
            Date.now() + REMOVE_WAIT - Math.max(0, r.server_now - r.removed_at);
          closing[r.id] = { ...r, deadline };
          removeTimers.set(
            r.id,
            setTimeout(
              () => leave(r.id, "late"),
              Math.max(0, deadline - Date.now()),
            ),
          );
        } else closing[r.id] = { ...closing[r.id], ...r };
        if (r.error) clearTimeout(removeTimers.get(r.id));
        if (!r.online) leave(r.id, "offline");
      }
      // Gone from the server's list: its runner reported it killed.
      for (const id of Object.keys(closing))
        if (!removing.some((r) => r.id === id)) leave(id, "done");
    });
  });
  const closingRows = $derived(
    Object.values(closing).filter((r) => !agents.some((p) => p.id === r.id)),
  );
  onDestroy(() => {
    active = false;
    for (const t of removeTimers.values()) clearTimeout(t);
    clearTimeout(copyTimer);
  });
  const ROW =
    "flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-lg border-0 bg-transparent py-1.5 pl-1 text-left font-sans text-sm text-foreground";
</script>

{#snippet tile(
  kind: AgentKind | "cloud",
  tone: Tone,
  dim: boolean,
  url?: string,
)}
  <span class="relative flex shrink-0"
    ><span class={cn("flex", dim && "grayscale")}
      ><AgentLogo {kind} {url} size="md" {dim} /></span
    >{#if !dim}<span
        class={cn(
          "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
          DOT_TONE[tone],
        )}
      ></span>{/if}</span
  >
{/snippet}
<!-- Its status beside its name, one word: muted, a spinner while it opens or reconnects. Its full text on hover. -->
{#snippet status(word: string, label: string, spin: boolean)}
  <span
    data-agent-status
    title={label}
    class="flex shrink-0 items-center gap-1 text-xs leading-5 text-muted-foreground"
    >{#if spin}<Spinner size="2xs" />{/if}{word}</span
  >
{/snippet}

<section data-agent-rows class="grid grid-cols-[minmax(0,1fr)] gap-px">
  {#each agents as p (p.id)}
    {@const s = agentStatus(p)}
    {@const isFresh = p.name === fresh}
    {@const meta = !p.taken && s.tone === "bad" ? [s.label] : line(p, s.asleep)}
    {@const usage = week(p)}
    {@const used = usage
      ? text("rowWeek", { pct: String(Math.round(usage.pct)) })
      : ""}
    <div
      data-agent-row-wrap={p.id}
      data-agent-stage={s.stage}
      data-agent-down={s.down ? "" : undefined}
      class={cn(
        "grid grid-cols-[minmax(0,1fr)]",
        isFresh && "animate-row-arrive motion-reduce:animate-none",
      )}
    >
      <!-- The whole row opens its card: the button lies under the row's content, and the switch, edit, remove and the
           one button are over it. -->
      <div
        data-agent={p.id}
        data-agent-on={p.on}
        data-agent-tone={s.tone}
        class={cn(
          "group relative grid min-h-12 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg py-1.5 pr-1.5 pl-2.5 font-sans text-sm text-foreground hover:bg-sidebar-accent",
          (!p.on || s.asleep) && "text-muted-foreground",
          isFresh && "animate-row-flash motion-reduce:animate-none",
        )}
      >
        <CardPopover
          email={owner.account}
          agent={{ name: p.name, kind: p.kind }}
          {lang}
          side="right"
          label={[`@${p.name}`, s.label, used].filter(Boolean).join(", ")}
          title={[s.label, ...meta].join(" · ")}
          class="absolute inset-0 rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >{#snippet children()}{/snippet}</CardPopover
        >
        <span class="pointer-events-none relative"
          >{@render tile(p.kind, s.tone, !p.on, picture(p))}</span
        ><span class="pointer-events-none relative grid min-w-0"
          ><!-- As tall as the name: its 28 px buttons overflow into the row's padding, so the row stays two lines high. -->
          <span class="flex h-5 min-w-0 items-center gap-1.5">
            <span class="truncate text-sm font-medium">@{p.name}</span>
            <span
              class={cn(
                "flex shrink-0",
                !s.down &&
                  "[@media(hover:hover)]:group-hover:hidden [@media(hover:hover)]:group-has-focus-visible:hidden",
              )}>{@render status(s.word, s.label, s.spin)}</span
            >
            <!-- Edit and remove on hover or focus, no ⋮ (Gimenes #6487); always shown where there is no hover. -->
            <span
              class={cn(
                "pointer-events-auto ml-auto shrink-0 items-center",
                s.down
                  ? "flex"
                  : "hidden group-hover:flex group-has-focus-visible:flex [@media(hover:none)]:flex",
              )}
            >
              <IconButton
                variant="ghost"
                size="icon-sm"
                label={`${text("agentEdit")} @${p.name}`}
                data-agent-edit={p.id}
                onclick={() => {
                  error = "";
                  onedit(p.id);
                }}><Icon icon="pencil-01" /></IconButton
              ><IconButton
                variant="ghost"
                size="icon-sm"
                label={`${text("agentRemove")} @${p.name}`}
                data-agent-remove={p.id}
                disabled={busy}
                class="hover:text-destructive-text"
                onclick={() => void remove(p)}
                ><Icon icon="trash-01" /></IconButton
              >
            </span></span
          ><!-- Its model and where it runs; strong words in their place when it needs you. In a narrow sidebar the computer's name is cut, not what follows it. -->
          <span
            data-agent-line
            class={cn(
              "flex min-w-0 text-xs leading-4 whitespace-pre",
              p.taken
                ? "text-foreground"
                : STATUS_TONE[s.tone === "bad" ? "bad" : "off"],
            )}
            >{#each meta as part, i (i)}<span
                class={meta.length === 1 || i === 1 ? "truncate" : "shrink-0"}
                >{i > 1 ? " · " : ""}{part}{!i && meta.length > 1
                  ? " · "
                  : ""}</span
              >{/each}</span
          ></span
        >{#if !s.down}<!-- One place: the gauge, and the switch over it with the mouse or the keyboard on the row. With no
             usage known, the switch alone. No hover (a phone): the gauge, and the switch is in the card. -->
          <span
            class="pointer-events-none relative grid size-9 place-items-center"
            >{#if usage}<AgentGauge
                pct={usage.pct}
                quiet={!p.on || s.asleep}
                label={used}
                class={cn(
                  "col-start-1 row-start-1 transition-opacity duration-100 motion-reduce:transition-none [@media(hover:hover)]:group-hover:opacity-0 [@media(hover:hover)]:group-has-focus-visible:opacity-0",
                  (!p.on || usage.stale) && "opacity-60",
                )}
              />{/if}<span
              class={cn(
                "pointer-events-auto col-start-1 row-start-1 flex",
                usage &&
                  "opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-has-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:none)]:hidden",
              )}
              ><Switch
                checked={p.on}
                onCheckedChange={(on) => deliver({ agent: p.id }, on)}
                aria-label={text("agentSwitch", { name: `@${p.name}` })}
              /></span
            ></span
          >{/if}{#if !p.taken && s.action}{@const action = s.action}<span
            class="pointer-events-none relative col-span-2 col-start-2 pt-1"
            ><Button
              variant="outline"
              size="xs"
              data-agent-action={action}
              class="pointer-events-auto"
              title={action === "retry"
                ? undefined
                : agentStatusCopies(lang, command(p, action))}
              onclick={() => void act(p, action)}
              >{copiedId === p.id
                ? text("copied")
                : agentStatusButton(lang, action)}</Button
            ></span
          >{/if}
      </div>
    </div>
  {/each}

  {#each closingRows as r (r.id)}
    <!-- Removed, its runner kills its processes: "encerrando…" until it reports so, then the row leaves. -->
    <div
      data-agent-row-wrap={r.id}
      data-agent-closing={r.id}
      data-leaving={leaving[r.id] || undefined}
      data-agent-kill-failed={r.error ? r.id : undefined}
      aria-busy={!r.error}
      class={cn(
        "grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
        leaving[r.id]
          ? "pointer-events-none grid-rows-[0fr] opacity-0"
          : "grid-rows-[1fr] opacity-100",
      )}
    >
      <div class="min-h-0 overflow-hidden">
        <div
          data-agent={r.id}
          class="flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5"
        >
          <div class={cn(ROW, "text-muted-foreground")}>
            {@render tile(r.kind, r.error ? "bad" : "wait", true)}<span
              class="grid min-w-0 flex-1"
              ><span class="truncate text-sm font-medium">@{r.name}</span><span
                class="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground"
                >{#if !r.error}<Spinner size="2xs" />{/if}<span
                  data-agent-closing-label
                  class={STATUS_TONE[r.error ? "bad" : "wait"]}
                  >{text(r.error ? "stopKill" : "rowClosing")}</span
                ><span class="truncate"
                  >· {KIND_NAME[r.kind]} · {name(r.machine_name)}</span
                ></span
              ></span
            >
          </div>
          <IconButton
            variant="ghost"
            size="icon-sm"
            label={`${text("agentRemove")} @${r.name}`}
            data-agent-remove={r.id}
            disabled><Icon icon="trash-01" /></IconButton
          >
          <Switch
            checked={false}
            disabled
            aria-label={text("agentSwitch", { name: `@${r.name}` })}
          />
        </div>
        {#if r.error}<div
            data-agent-kill-error={r.id}
            role="alert"
            class="mx-1.5 mb-1 flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 text-xs text-foreground"
          >
            <Icon
              icon="alert-circle"
              class="size-3.5 shrink-0 text-destructive-text"
            /><span class="min-w-0 flex-1 break-words"
              >{text("stopKillDetail", {
                agent: `@${r.name}`,
                machine: name(r.machine_name),
              })}</span
            >
          </div>{/if}
      </div>
    </div>
  {/each}

  {#each sandboxes as b (b.id)}
    {@const state = !b.on
      ? text("rowOff")
      : b.listening
        ? text("rowListening")
        : b.paused
          ? text("footPaused")
          : text("rowOpening")}
    <div
      data-agent-machine={b.machine}
      data-agent-sandbox={b.id}
      class="flex min-w-0 items-center gap-1 rounded-lg pr-1.5 pl-1.5 hover:bg-sidebar-accent"
    >
      <div class={cn(ROW, !b.on && "text-muted-foreground")}>
        {@render tile(
          "cloud",
          b.listening ? "on" : b.on && !b.paused ? "wait" : "off",
          !b.on,
        )}<span class="grid min-w-0 flex-1"
          ><span class="flex h-5 min-w-0 items-center gap-1.5"
            ><span class="truncate text-sm font-medium">@{b.name}</span
            >{@render status(state, state, false)}</span
          ><span class="truncate text-xs leading-4 text-muted-foreground"
            >{text("rowCloud")}</span
          ></span
        >
      </div>
      <span class="grid size-9 shrink-0 place-items-center"
        ><Switch
          checked={b.on}
          onCheckedChange={(on) =>
            b.machine && deliver({ machine: b.machine }, on)}
          aria-label={text("agentSwitch", { name: `@${b.name}` })}
        /></span
      >
    </div>
  {/each}

  {#if error}<p class="m-0 px-2 text-xs text-destructive-text" role="alert">
      {error}
    </p>{/if}
  {#if notice}<p
      data-agent-remove-notice
      class="m-0 px-2 text-xs text-muted-foreground"
      role="status"
    >
      {notice}
    </p>{/if}
</section>
