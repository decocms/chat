<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { cn } from "../../lib/studio/utils";
  import { prettyModel } from "../chat/model";
  import type { AgentKind } from "../../../shared/agentKinds";
  import type {
    AgentsResult,
    RoomMachine,
    RoomPersona,
  } from "../../../shared/schemas";
  import type { RoomAgentSession } from "./room";
  import { callableOf } from "./model";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import AgentLogo from "./AgentLogo.svelte";
  import { KIND_NAME, machineLabel } from "./wizard";
  import { agentStage, type AgentStage } from "../../../shared/agentStage";
  /**
   * Your agents in this room (Gimenes #6283, #6288), one flat list in the "Seus agents" accordion: each agent like a
   * person, with its kind's logo, its name (its @ in every room), how it is (ouvindo, abrindo…, desligado), its kind
   * and machine, and its switch for this room. Your agents (personas) first, then the sessions you opened by hand,
   * then your cloud sandboxes. With no agent yet (an older app), your computers are listed with their switch.
   * `fresh` is the agent just added: it grows into the list, and after a minute without listening it says why.
   */
  let {
    owner,
    data,
    lang = "pt",
    runner = false,
    ago = (ts: number) => new Date(ts).toLocaleTimeString(),
    fresh = null,
    late = false,
    onretry,
    oncopyfix,
    fixLabel,
  }: {
    owner: RoomAgentSession;
    data: AgentsResult;
    lang?: "pt" | "en";
    /** This computer's runner can show an agent's terminal. */
    runner?: boolean;
    ago?: (ts: number) => string;
    /** The name of the agent just added in the wizard. */
    fresh?: string | null;
    /** The agent just added did not listen in time. */
    late?: boolean;
    onretry?: (persona: string) => void;
    oncopyfix?: () => void;
    fixLabel?: string;
  } = $props();
  /** The room's clock (it ticks every 10 s): the opening stages' time limits read it. */
  const view = untrack(() => owner.state);
  const now = $derived($view.now);
  const text = (key: RoomAgentCopyKey, vars?: Record<string, string>) =>
    roomAgentText(lang, key).replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? "");
  /** Your rows in the room's list (shared/callable.ts): this list, the @ list and the sidebar read the same ones. */
  const rows = $derived(
    callableOf(data, owner.account).filter(
      (row) => row.email === owner.account,
    ),
  );
  const machines = $derived(data.machines ?? []);
  /** Your agents as their rows say (name, kind, switch, listening), with their computer from `personas`. An agent
   *  whose name a sandbox of this room already has is no row (one row per name): it is still listed, with a hint to
   *  rename it, so it does not vanish. */
  const personas = $derived.by(() => {
    const all = data.personas ?? [];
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
  /** Sessions of yours that listen here and are no agent's process (opened by hand with /deco-chat:listen) (Gimenes
   *  #6444, #6453). */
  const sessions = $derived(rows.filter((row) => row.source === "session"));
  /** Your cloud sandboxes in this room, with their machine's switch and state. */
  const sandboxes = $derived(
    rows.flatMap((row) => {
      if (row.source !== "sandbox") return [];
      const m = machines.find((x) => x.id === row.machine);
      return [{ ...row, paused: m ? !m.online : false }];
    }),
  );
  /** Before agents (an older app), a computer was the row: with no agent of yours, your computers keep theirs. */
  const legacy = $derived(
    (data.personas?.length ?? 0) > 0
      ? []
      : machines.filter((m) => m.kind !== "sandbox"),
  );
  const name = (raw: string) => machineLabel(raw, lang);
  const machineOf = (id: string | null) =>
    name(machines.find((m) => m.id === id)?.name ?? text("computer"));

  type Tone = "on" | "warn" | "off" | "bad";
  const STATUS_TONE: Record<Tone, string> = {
    on: "font-medium text-success",
    warn: "text-warning",
    off: "text-muted-foreground",
    bad: "font-medium text-destructive",
  };
  const DOT_TONE: Record<Tone, string> = {
    on: "bg-brand",
    warn: "bg-warning",
    off: "bg-muted-foreground",
    bad: "bg-destructive",
  };
  /** How the agent is here: off, listening, or where it is in its opening stages (shared/agentStage.ts), and why it
   *  stopped when a stage took too long. */
  const personaStatus = (
    p: RoomPersona & { taken: boolean },
  ): { label: string; tone: Tone; stage: AgentStage } => {
    const s = agentStage(p, now);
    const vars = {
      machine: name(p.machine_name),
      agent: KIND_NAME[p.kind],
    };
    switch (s.stage) {
      case "off":
        return { label: text("rowOff"), tone: "off", stage: s.stage };
      case "listening":
        return { label: text("rowListening"), tone: "on", stage: s.stage };
      case "failed":
        return s.reason === "offline"
          ? { label: text("stageOffline"), tone: "off", stage: s.stage }
          : {
              label: text(
                s.reason === "runner" ? "stageRunner" : "stageListen",
                vars,
              ),
              tone: "bad",
              stage: s.stage,
            };
      default:
        // The agent just added in the wizard that did not listen in a minute says so (AgentFoot OPEN_WAIT).
        if (late && p.name === fresh)
          return { label: text("rowFailed"), tone: "bad", stage: "failed" };
        return {
          label: text(
            s.stage === "sending"
              ? "stageSending"
              : s.stage === "opening"
                ? "stageOpening"
                : "stageStarting",
            vars,
          ),
          tone: "warn",
          stage: s.stage,
        };
    }
  };
  const line = (p: RoomPersona & { taken: boolean }) =>
    p.taken
      ? text("personaSandboxName")
      : [KIND_NAME[p.kind], name(p.machine_name)].join(" · ");

  let renaming = $state(""),
    newName = $state(""),
    busy = $state(false),
    error = $state(""),
    active = true;
  const errorText = (status: number) =>
    status === 409
      ? text("personaNameTaken")
      : status === 400
        ? text("personaNameBad")
        : text("personaFailed");
  async function rename(p: Pick<RoomPersona, "id" | "name">) {
    if (busy) return;
    if (!newName.trim() || newName.trim() === p.name) {
      renaming = "";
      return;
    }
    busy = true;
    error = "";
    const status = await owner.renamePersona(p.id, newName.trim());
    if (!active) return;
    busy = false;
    if (status === null) renaming = "";
    else error = errorText(status);
  }
  async function remove(p: Pick<RoomPersona, "id">) {
    if (busy) return;
    busy = true;
    error = "";
    const status = await owner.removePersona(p.id);
    if (!active) return;
    busy = false;
    if (status !== null) error = errorText(status);
  }
  const deliver = (
    target: { persona: string } | { agent: string } | { machine: string },
    on: boolean,
  ) => {
    if (owner.current()) void owner.delivery(target, on);
  };
  /** Your agent's terminal, when this computer's runner can show it (nothing to open otherwise). */
  function goTo() {
    if (owner.current() && runner) void owner.runner.focus(owner.roomId);
  }
  const legacyLine = (m: RoomMachine) => {
    const live = (data.agents ?? []).filter(
      (a) => a.email === owner.account && a.machine === m.id && a.listening,
    );
    if (!m.on) return { label: text("rowOff"), tone: "off" as Tone, rest: "" };
    if (!m.online)
      return {
        label: text("personaOffline"),
        tone: "off" as Tone,
        rest: m.seen_at ? text("wizSeen", { ago: ago(m.seen_at) }) : "",
      };
    if (live.length)
      return {
        label: text("rowListening"),
        tone: "on" as Tone,
        rest: live
          .map(
            (a) =>
              `${(prettyModel(a.who) || "Agent").replace(/^Claude\s+/i, "")}${a.name ? ` @${a.name}` : ""}`,
          )
          .join(", "),
      };
    return { label: text("noneOpen"), tone: "warn" as Tone, rest: "" };
  };
  onDestroy(() => (active = false));
  const ROW =
    "flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-lg border-0 bg-transparent py-1.5 pl-1 text-left font-sans text-sm text-foreground";
</script>

{#snippet tile(
  kind: AgentKind | "cloud" | "computer",
  tone: Tone,
  dim: boolean,
)}
  <span class="relative shrink-0"
    ><AgentLogo {kind} size="md" {dim} /><span
      class={cn(
        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
        DOT_TONE[tone],
      )}
    ></span></span
  >
{/snippet}
{#snippet sub(label: string, tone: Tone, rest: string)}
  <span class="truncate text-xs text-muted-foreground"
    ><span class={STATUS_TONE[tone]}>{label}</span>{rest
      ? ` · ${rest}`
      : ""}</span
  >
{/snippet}

<section data-agent-personas class="grid grid-cols-[minmax(0,1fr)] gap-px">
  {#each personas as p (p.id)}
    {@const s = personaStatus(p)}
    {@const isFresh = p.name === fresh}
    <div
      data-agent-row-wrap={p.id}
      data-agent-stage={s.stage}
      class={cn(
        "grid grid-cols-[minmax(0,1fr)]",
        isFresh && "animate-row-arrive motion-reduce:animate-none",
      )}
    >
      <div class="min-h-0">
        {#if renaming === p.id}
          <form
            data-agent-persona-rename={p.id}
            class="flex items-center gap-1.5 py-1 pr-1 pl-1"
            onsubmit={(event) => {
              event.preventDefault();
              void rename(p);
            }}
          >
            <AgentLogo kind={p.kind} size="md" />
            <Input
              bind:value={newName}
              aria-label={text("personaName")}
              autocomplete="off"
              spellcheck={false}
              class="h-8 min-w-0 flex-1"
            />
            <Button type="submit" size="xs" disabled={busy}
              >{text("personaRenameSave")}</Button
            >
          </form>
        {:else}
          <div
            data-agent-persona={p.id}
            data-agent-persona-on={p.on}
            data-agent-row-status={isFresh && late && !p.listening && p.on
              ? "failed"
              : undefined}
            class={cn(
              "group flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5 hover:bg-sidebar-accent",
              isFresh && "animate-row-flash motion-reduce:animate-none",
            )}
          >
            <div class={cn(ROW, !p.on && "text-muted-foreground")}>
              {@render tile(p.kind, s.tone, !p.on)}<span
                class="grid min-w-0 flex-1"
                ><span class="truncate text-sm font-medium">@{p.name}</span
                >{#if p.taken}<span class="truncate text-xs text-warning"
                    >{line(p)}</span
                  >{:else}{@render sub(s.label, s.tone, line(p))}{/if}</span
              >
            </div>
            <!-- Rename and remove on hover or focus, no ⋮ (Gimenes #6487); always shown where there is no hover. -->
            <span
              class="hidden shrink-0 items-center group-hover:flex group-has-focus-visible:flex [@media(hover:none)]:flex"
            >
              <IconButton
                variant="ghost"
                size="icon-sm"
                label={`${text("personaRename")} @${p.name}`}
                data-agent-persona-rename-button={p.id}
                onclick={() => {
                  error = "";
                  newName = p.name;
                  renaming = p.id;
                }}><Icon icon="pencil-01" /></IconButton
              ><IconButton
                variant="ghost"
                size="icon-sm"
                label={`${text("personaRemove")} @${p.name}`}
                data-agent-persona-remove={p.id}
                disabled={busy}
                class="hover:text-destructive"
                onclick={() => void remove(p)}
                ><Icon icon="trash-01" /></IconButton
              >
            </span>
            <Switch
              checked={p.on}
              onCheckedChange={(on) => deliver({ persona: p.id }, on)}
              aria-label={text("personaSwitch", { name: `@${p.name}` })}
            />
          </div>
          {#if isFresh && late && p.on && !p.listening}<div
              data-agent-row-error={p.id}
              role="alert"
              class="mx-1.5 mb-1 flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 text-xs text-foreground"
            >
              <Icon
                icon="alert-circle"
                class="size-3.5 shrink-0 text-destructive"
              /><span class="min-w-0 flex-1"
                >{text(p.online ? "rowFailedOnline" : "rowFailedOffline", {
                  machine: name(p.machine_name),
                })}</span
              ><Button
                variant="ghost"
                size="xs"
                data-agent-row-retry={p.id}
                onclick={() => onretry?.(p.id)}>{text("rowRetry")}</Button
              >
            </div>{/if}
        {/if}
      </div>
    </div>
  {/each}

  {#each sessions as a (a.id)}
    <div
      data-agent-session={a.id}
      data-agent-session-on={a.on}
      class="flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5 hover:bg-sidebar-accent"
    >
      <div class={cn(ROW, !a.on && "text-muted-foreground")}>
        {@render tile(a.kind, a.listening ? "on" : "off", !a.on)}<span
          class="grid min-w-0 flex-1"
          ><span class="truncate text-sm font-medium">@{a.name}</span
          >{@render sub(
            a.on ? text("rowListening") : text("rowOff"),
            a.listening ? "on" : "off",
            [text("rowSession"), machineOf(a.machine)].join(" · "),
          )}</span
        >
      </div>
      <!-- Nothing to rename or remove: a session opened by hand ends with its terminal. -->
      <Switch
        checked={a.on}
        onCheckedChange={(on) => deliver({ agent: a.id }, on)}
        aria-label={text("personaSwitch", { name: `@${a.name}` })}
      />
    </div>
  {/each}

  {#each sandboxes as b (b.id)}
    <div
      data-agent-machine={b.machine}
      data-agent-sandbox={b.id}
      class="flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5 hover:bg-sidebar-accent"
    >
      <div class={cn(ROW, !b.on && "text-muted-foreground")}>
        {@render tile(
          "cloud",
          b.listening ? "on" : b.on && !b.paused ? "warn" : "off",
          !b.on,
        )}<span class="grid min-w-0 flex-1"
          ><span class="truncate text-sm font-medium">@{b.name}</span
          >{@render sub(
            !b.on
              ? text("rowOff")
              : b.listening
                ? text("rowListening")
                : b.paused
                  ? text("footPaused")
                  : text("rowOpening"),
            b.listening ? "on" : b.on && !b.paused ? "warn" : "off",
            !b.on && b.paused
              ? `${text("rowCloud")} · ${text("footPaused")}`
              : text("rowCloud"),
          )}</span
        >
      </div>
      <Switch
        checked={b.on}
        onCheckedChange={(on) =>
          b.machine && deliver({ machine: b.machine }, on)}
        aria-label={text("personaSwitch", { name: `@${b.name}` })}
      />
    </div>
  {/each}

  {#each legacy as m (m.id)}
    {@const l = legacyLine(m)}
    <div
      data-agent-machine={m.id}
      class="flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5 hover:bg-sidebar-accent"
    >
      <button
        type="button"
        title={text("footGoTerminal", { name: name(m.name) })}
        class={cn(
          ROW,
          runner ? "cursor-pointer" : "cursor-default",
          !m.on && "text-muted-foreground",
        )}
        onclick={goTo}
        >{@render tile("computer", l.tone, !m.on)}<span
          class="grid min-w-0 flex-1"
          ><span class="truncate text-sm font-medium">{name(m.name)}</span
          >{@render sub(l.label, l.tone, l.rest)}</span
        ></button
      ><Switch
        checked={m.on}
        onCheckedChange={(on) => deliver({ machine: m.id }, on)}
        aria-label={text("footMachineSwitch", { name: name(m.name) })}
      />
    </div>
    {#if !m.online && m.on}<button
        type="button"
        data-agent-cli-down
        title={text("offlineFix")}
        class="mx-1.5 mb-1 flex h-8 cursor-pointer items-center justify-between gap-2 rounded-lg border-0 bg-muted px-2.5 font-mono text-xs text-foreground hover:bg-accent"
        onclick={() => oncopyfix?.()}
        >deco-chat herdr<span class="font-sans text-muted-foreground"
          >{fixLabel ?? text("copyCmd")}</span
        ></button
      >{/if}
  {/each}

  {#if error}<p class="m-0 px-2 text-xs text-destructive" role="alert">
      {error}
    </p>{/if}
</section>
