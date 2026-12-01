<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import { cn } from "../../lib/studio/utils";
  import type { AgentKind } from "../../../shared/agentKinds";
  import type { AgentsResult, RoomAgentRow } from "../../../shared/schemas";
  import type { RoomAgentSession } from "./room";
  import { callableOf } from "./model";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import AgentLogo from "./AgentLogo.svelte";
  import { KIND_NAME, machineLabel } from "./wizard";
  import {
    agentStage,
    stopStage,
    type AgentStage,
  } from "../../../shared/agentStage";
  import type { StoppingAgent } from "../../../shared/schemas";
  /**
   * Your agents in this room (Gimenes #6283, #6288), one flat list in the "Seus agents" accordion: each agent like a
   * person, with its kind's logo, its name (its @ in this room), how it is (ouvindo, abrindo…, desligado), its kind
   * and machine, and its switch for this room. Every agent of yours here (owner, Dec 2026): the ones your machines'
   * runners open and the ones a session opened by hand, each with rename and remove; then your cloud sandboxes.
   * `fresh` is the agent just added: it grows into the list, and after a minute without listening it says why.
   */
  let {
    owner,
    data,
    lang = "pt",
    fresh = null,
    late = false,
    onretry,
    oncopyfix,
    fixLabel,
  }: {
    owner: RoomAgentSession;
    data: AgentsResult;
    lang?: "pt" | "en";
    /** The name of the agent just added in the wizard. */
    fresh?: string | null;
    /** The agent just added did not listen in time. */
    late?: boolean;
    onretry?: (agent: string) => void;
    /** Copy the command that starts this computer's runner (`deco-chat watch`). */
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
  const agentStatus = (
    p: RoomAgentRow & { taken: boolean },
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
      case "idle":
        return { label: text("rowIdle"), tone: "off", stage: s.stage };
      case "failed":
        return s.reason === "offline"
          ? { label: text("stageOffline"), tone: "off", stage: s.stage }
          : {
              label: text(
                s.reason === "runner"
                  ? "stageRunner"
                  : s.reason === "cli"
                    ? "stageCli"
                    : s.reason === "bind"
                      ? "stageBind"
                      : "stageListen",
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
  /** Your agents removed here that its runner has not confirmed stopped (shared/agentStage.ts stopStage): the row says
   *  stopping, and why when even kill -9 did not end it. A row leaves when its runner confirms it gone. */
  const stopping = $derived(data.stopping ?? []);
  const stopStatus = (
    p: StoppingAgent,
  ): { label: string; tone: Tone; stage: string } => {
    const s = stopStage(p, now);
    const vars = { machine: name(p.machine_name) };
    if (s.stage === "failed")
      return {
        label: text(s.reason === "kill" ? "stopKill" : "stopRunner", vars),
        tone: "bad",
        stage: "stop-failed",
      };
    return {
      label: text(
        s.reason === "offline" ? "stopOffline" : "stopStopping",
        vars,
      ),
      tone: "warn",
      stage: "stopping",
    };
  };
  /** Its kind and machine; a session opened by hand says so. */
  const line = (p: RoomAgentRow & { taken: boolean }) =>
    p.taken
      ? text("agentSandboxName")
      : [
          KIND_NAME[p.kind],
          ...(p.managed ? [] : [text("rowSession")]),
          name(p.machine_name),
        ].join(" · ");

  let renaming = $state(""),
    newName = $state(""),
    busy = $state(false),
    error = $state(""),
    active = true;
  const errorText = (status: number) =>
    status === 409
      ? text("agentNameTaken")
      : status === 400
        ? text("agentNameBad")
        : text("agentFailed");
  async function rename(p: Pick<RoomAgentRow, "id" | "name">) {
    if (busy) return;
    if (!newName.trim() || newName.trim() === p.name) {
      renaming = "";
      return;
    }
    busy = true;
    error = "";
    const status = await owner.renameAgent(p.id, newName.trim());
    if (!active) return;
    busy = false;
    if (status === null) renaming = "";
    else error = errorText(status);
  }
  async function remove(p: Pick<RoomAgentRow, "id">) {
    if (busy) return;
    busy = true;
    error = "";
    const status = await owner.removeAgent(p.id);
    if (!active) return;
    busy = false;
    if (status !== null) error = errorText(status);
  }
  const deliver = (
    target: { agent: string } | { machine: string },
    on: boolean,
  ) => {
    if (owner.current()) void owner.delivery(target, on);
  };
  onDestroy(() => (active = false));
  const ROW =
    "flex min-h-11 w-full min-w-0 items-center gap-2.5 rounded-lg border-0 bg-transparent py-1.5 pl-1 text-left font-sans text-sm text-foreground";
</script>

{#snippet tile(kind: AgentKind | "cloud", tone: Tone, dim: boolean)}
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

<section data-agent-rows class="grid grid-cols-[minmax(0,1fr)] gap-px">
  {#each agents as p (p.id)}
    {@const s = agentStatus(p)}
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
            data-agent-rename={p.id}
            class="flex items-center gap-1.5 py-1 pr-1 pl-1"
            onsubmit={(event) => {
              event.preventDefault();
              void rename(p);
            }}
          >
            <AgentLogo kind={p.kind} size="md" />
            <Input
              bind:value={newName}
              aria-label={text("agentName")}
              autocomplete="off"
              spellcheck={false}
              class="h-8 min-w-0 flex-1"
            />
            <Button type="submit" size="xs" disabled={busy}
              >{text("agentRenameSave")}</Button
            >
          </form>
        {:else}
          <div
            data-agent={p.id}
            data-agent-on={p.on}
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
                label={`${text("agentRename")} @${p.name}`}
                data-agent-rename-button={p.id}
                onclick={() => {
                  error = "";
                  newName = p.name;
                  renaming = p.id;
                }}><Icon icon="pencil-01" /></IconButton
              ><IconButton
                variant="ghost"
                size="icon-sm"
                label={`${text("agentRemove")} @${p.name}`}
                data-agent-remove={p.id}
                disabled={busy}
                class="hover:text-destructive"
                onclick={() => void remove(p)}
                ><Icon icon="trash-01" /></IconButton
              >
            </span>
            <Switch
              checked={p.on}
              onCheckedChange={(on) => deliver({ agent: p.id }, on)}
              aria-label={text("agentSwitch", { name: `@${p.name}` })}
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
          {#if p.managed && p.on && !p.online && !p.listening}<button
              type="button"
              data-agent-cli-down={p.id}
              title={text("offlineFix")}
              class="mx-1.5 mb-1 flex h-8 cursor-pointer items-center justify-between gap-2 rounded-lg border-0 bg-muted px-2.5 font-mono text-xs text-foreground hover:bg-accent"
              onclick={() => oncopyfix?.()}
              >deco-chat watch<span class="font-sans text-muted-foreground"
                >{fixLabel ?? text("copyCmd")}</span
              ></button
            >{/if}
        {/if}
      </div>
    </div>
  {/each}

  {#each stopping as p (p.id)}
    {@const s = stopStatus(p)}
    <div
      data-agent-stopping={p.id}
      data-agent-stage={s.stage}
      class="grid grid-cols-[minmax(0,1fr)]"
    >
      <div
        class="flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5 text-muted-foreground"
      >
        <div class={ROW}>
          {@render tile(p.kind, s.tone, true)}<span class="grid min-w-0 flex-1"
            ><span class="truncate text-sm font-medium line-through"
              >@{p.name}</span
            >{@render sub(
              s.label,
              s.tone,
              [KIND_NAME[p.kind], name(p.machine_name)].join(" · "),
            )}</span
          >
        </div>
      </div>
      {#if p.error}<div
          data-agent-stop-error={p.id}
          role="alert"
          class="mx-1.5 mb-1 flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 text-xs text-foreground"
        >
          <Icon
            icon="alert-circle"
            class="size-3.5 shrink-0 text-destructive"
          /><span class="min-w-0 flex-1 break-words"
            >{text("stopKillDetail", {
              agent: `@${p.name}`,
              machine: name(p.machine_name),
              reason: p.error,
            })}</span
          >
        </div>{/if}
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
        aria-label={text("agentSwitch", { name: `@${b.name}` })}
      />
    </div>
  {/each}

  {#if error}<p class="m-0 px-2 text-xs text-destructive" role="alert">
      {error}
    </p>{/if}
</section>
