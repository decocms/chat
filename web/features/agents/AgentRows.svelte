<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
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
  import { callableOf } from "./model";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import AgentLogo from "./AgentLogo.svelte";
  import { runnerStateOf } from "./runner";
  import { avatarProblem } from "../hooks/api";
  import { agentAvatarUrl } from "../../../shared/avatar";
  import { KIND_NAME, machineLabel } from "./wizard";
  import {
    agentStage,
    switchShown,
    type AgentStage,
  } from "../../../shared/agentStage";
  import { agentHandFix, agentStageText } from "../../../shared/agentStageText";
  /**
   * Your agents in this room (Gimenes #6283, #6288), one flat list in the "Seus agents" accordion: each agent like a
   * person, with its kind's logo, its name (its @ in this room), how it is (ouvindo, abrindo…, desligado), its kind
   * and machine, and its switch for this room. Every agent of yours here (owner, Dec 2026): the ones your machines'
   * runners open and the ones a session opened by hand, each with rename and remove; then your cloud sandboxes. The
   * pencil of an agent on this computer opens the agent dialog (`onedit`: name and repo folder); the others rename in
   * place.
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
    onedit,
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
    /** The pencil of your agent on this computer: open the agent dialog (AgentAddWizard `edit`) for this agent id. */
    onedit?: (id: string) => void;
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
  /** Your agents that this computer's runner opens (GET /where says its machine): their pencil opens the dialog with
   *  the room's repo folder on this computer. */
  const runner = untrack(() => runnerStateOf(owner));
  const local = (p: {
    managed: boolean;
    taken: boolean;
    machine: string | null;
  }) =>
    !!onedit &&
    !!$runner.where?.folder &&
    !!$runner.where.machine &&
    p.managed &&
    !p.taken &&
    p.machine === $runner.where.machine;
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
    // Listening and working: the lime dot carries the tone. Lime as small text fails WCAG AA on light: the label is gray.
    on: "font-medium text-foreground",
    // The warning colour as small text on the sidebar fails WCAG AA (axe color-contrast): its dot carries the tone.
    warn: "font-medium text-foreground",
    off: "text-muted-foreground",
    bad: "font-medium text-destructive",
  };
  const DOT_TONE: Record<Tone, string> = {
    on: "bg-brand",
    warn: "bg-warning",
    off: "bg-muted-foreground",
    bad: "bg-destructive",
  };
  /** How the agent is here: off (with the reason when the server turned it off), listening, working, or where it is in
   *  its stages (shared/agentStage.ts), and why it stopped when a stage took too long. A failed stage shows the switch
   *  off (switchShown): the server turns it off at its next read (src/switchSettle.ts). */
  const agentStatus = (
    p: RoomAgentRow & { taken: boolean },
  ): {
    label: string;
    tone: Tone;
    stage: AgentStage;
    on: boolean;
    down?: boolean;
    /** What its person does to fix it (shared/agentStageText.ts), for a switch that went off with a reason. */
    fix?: string;
  } => {
    const s = agentStage(p, now);
    const on = switchShown(s);
    const vars = {
      machine: name(p.machine_name),
      agent: KIND_NAME[p.kind],
    };
    const who = { ...vars, kind: p.kind, managed: p.managed };
    // Opened by hand and its session does not run: it fell, and only its terminal brings it back. No switch to turn it
    // on (owner, msg 7481): it can only be removed.
    if (!p.managed && !on && !p.bound)
      return {
        label: text("rowHandDown"),
        tone: "bad",
        stage: "off",
        on: false,
        down: true,
        fix: agentHandFix(lang, who),
      };
    switch (s.stage) {
      case "off": {
        if (!p.off_reason)
          return { label: text("rowOff"), tone: "off", stage: s.stage, on };
        const why = agentStageText(lang, p.off_reason, who);
        return {
          label: text("rowOffBecause", { reason: why.message }),
          tone: p.off_reason === "offline" ? "off" : "bad",
          stage: s.stage,
          on,
          fix: why.fix,
        };
      }
      case "listening":
        return { label: text("rowListening"), tone: "on", stage: s.stage, on };
      case "working":
        return { label: text("stageWorking"), tone: "on", stage: s.stage, on };
      case "failed": {
        const why = agentStageText(lang, s.reason ?? "runner", who);
        return {
          label: text("rowOffBecause", { reason: why.message }),
          tone: s.reason === "offline" ? "off" : "bad",
          stage: s.stage,
          on,
          fix: why.fix,
        };
      }
      default:
        // The agent just added in the wizard that did not listen in a minute says so (AgentFoot OPEN_WAIT).
        if (late && p.name === fresh)
          return { label: text("rowFailed"), tone: "bad", stage: "failed", on };
        return {
          label: text(
            s.stage === "sending"
              ? "stageSending"
              : s.stage === "opening"
                ? "stageOpening"
                : s.stage === "waiting"
                  ? "stageWaiting"
                  : s.stage === "reconnecting"
                    ? "stageReconnecting"
                    : "stageStarting",
            vars,
          ),
          tone: "warn",
          stage: s.stage,
          on,
        };
    }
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
  /** The picture of an agent: its tile shows it, else its kind's mark. */
  const picture = (p: Pick<RoomAgentRow, "id" | "avatar">) =>
    p.avatar ? agentAvatarUrl(owner.roomId, p.id, p.avatar) : undefined;
  let picker = $state<HTMLInputElement>();
  async function chosen(p: Pick<RoomAgentRow, "id">, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || busy) return;
    if (avatarProblem(file)) {
      error = text("agentPictureBad");
      return;
    }
    await setPicture(p, file);
  }
  async function setPicture(p: Pick<RoomAgentRow, "id">, file: Blob | null) {
    busy = true;
    error = "";
    const status = await owner.setAvatar(p.id, file);
    if (!active) return;
    busy = false;
    if (status !== null) error = errorText(status);
  }
  async function remove(p: Pick<RoomAgentRow, "id">) {
    if (busy) return;
    busy = true;
    error = "";
    notice = "";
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
  <span class="relative shrink-0"
    ><AgentLogo {kind} {url} size="md" {dim} /><span
      class={cn(
        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-sidebar",
        DOT_TONE[tone],
      )}
    ></span></span
  >
{/snippet}
<!-- Its status under its name: one line, its full text on hover. A switch that went off with a reason shows only the
     reason, and it wraps, so a phone reads it all too; its fix is under the row (Cecilia, room f94aedb83899). -->
{#snippet sub(label: string, tone: Tone, rest: string, fix?: string)}
  {#if fix}<span
      data-agent-status
      class={cn("text-xs break-words", STATUS_TONE[tone])}>{label}</span
    >{:else}<span
      data-agent-status
      title={rest ? `${label} · ${rest}` : label}
      class="truncate text-xs text-muted-foreground"
      ><span class={STATUS_TONE[tone]}>{label}</span>{rest
        ? ` · ${rest}`
        : ""}</span
    >{/if}
{/snippet}

<section data-agent-rows class="grid grid-cols-[minmax(0,1fr)] gap-px">
  {#each agents as p (p.id)}
    {@const s = agentStatus(p)}
    {@const isFresh = p.name === fresh}
    <div
      data-agent-row-wrap={p.id}
      data-agent-stage={s.stage}
      data-agent-down={s.down ? "" : undefined}
      class={cn(
        "grid grid-cols-[minmax(0,1fr)]",
        isFresh && "animate-row-arrive motion-reduce:animate-none",
      )}
    >
      <div class="min-h-0">
        {#if renaming === p.id}
          <form
            data-agent-rename={p.id}
            class="flex min-h-11 items-center gap-2.5 py-1 pr-1 pl-2.5"
            onsubmit={(event) => {
              event.preventDefault();
              void rename(p);
            }}
          >
            <input
              bind:this={picker}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              class="hidden"
              data-agent-picture-input={p.id}
              onchange={(event) => void chosen(p, event)}
            />
            <button
              type="button"
              class="cursor-pointer rounded-lg border-0 bg-transparent p-0"
              aria-label={text("agentPicture")}
              title={text("agentPicture")}
              data-agent-picture={p.id}
              onclick={() => picker?.click()}
              ><AgentLogo kind={p.kind} url={picture(p)} size="md" /></button
            >{#if p.avatar}<IconButton
                variant="ghost"
                size="icon-sm"
                label={text("agentPictureRemove")}
                data-agent-picture-remove={p.id}
                disabled={busy}
                onclick={() => void setPicture(p, null)}
                ><Icon icon="trash-01" /></IconButton
              >{/if}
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
            data-agent-on={s.on}
            data-agent-row-status={isFresh &&
            late &&
            !p.listening &&
            (p.on || !!p.off_reason)
              ? "failed"
              : undefined}
            class={cn(
              "group flex min-w-0 items-center gap-1 rounded-lg pr-1 pl-1.5 hover:bg-sidebar-accent",
              isFresh && "animate-row-flash motion-reduce:animate-none",
            )}
          >
            <div class={cn(ROW, !s.on && "text-muted-foreground")}>
              {@render tile(p.kind, s.tone, !s.on, picture(p))}<span
                class="grid min-w-0 flex-1"
                ><span class="truncate text-sm font-medium">@{p.name}</span
                >{#if p.taken}<span class="truncate text-xs text-foreground"
                    >{line(p)}</span
                  >{:else}{@render sub(
                    s.label,
                    s.tone,
                    line(p),
                    s.fix,
                  )}{/if}</span
              >
            </div>
            <!-- Rename and remove on hover or focus, no ⋮ (Gimenes #6487); always shown where there is no hover. -->
            <span
              class={cn(
                "shrink-0 items-center",
                s.down
                  ? "flex"
                  : "hidden group-hover:flex group-has-focus-visible:flex [@media(hover:none)]:flex",
              )}
            >
              <IconButton
                variant="ghost"
                size="icon-sm"
                label={`${text(local(p) ? "agentEdit" : "agentRename")} @${p.name}`}
                data-agent-rename-button={p.id}
                data-agent-edit={local(p) ? p.id : undefined}
                onclick={() => {
                  error = "";
                  if (local(p)) {
                    onedit?.(p.id);
                    return;
                  }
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
            {#if !s.down}<Switch
                checked={s.on}
                onCheckedChange={(on) => deliver({ agent: p.id }, on)}
                aria-label={text("agentSwitch", { name: `@${p.name}` })}
              />{/if}
          </div>
          {#if isFresh && late && (p.on || !!p.off_reason) && !p.listening}<div
              data-agent-row-error={p.id}
              role="alert"
              class="mx-1.5 mb-1 flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 text-xs text-foreground"
            >
              <Icon
                icon="alert-circle"
                class="size-3.5 shrink-0 text-destructive"
              /><span data-agent-fix class="min-w-0 flex-1 break-words"
                >{s.fix ??
                  text(p.online ? "rowFailedOnline" : "rowFailedOffline", {
                    machine: name(p.machine_name),
                  })}</span
              ><Button
                variant="ghost"
                size="xs"
                data-agent-row-retry={p.id}
                onclick={() => onretry?.(p.id)}>{text("rowRetry")}</Button
              >
            </div>{:else if s.fix}<p
              data-agent-fix
              class="mx-1.5 mt-0 mb-1 flex min-w-0 items-start gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 text-xs text-foreground"
            >
              <Icon
                icon="corner-down-right"
                class="mt-px size-3.5 shrink-0 text-muted-foreground"
              /><span class="min-w-0 flex-1 break-words">{s.fix}</span>
            </p>{/if}
          {#if p.managed && (p.on || p.off_reason === "offline") && !p.online && !p.listening}<button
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
            {@render tile(r.kind, r.error ? "bad" : "warn", true)}<span
              class="grid min-w-0 flex-1"
              ><span class="truncate text-sm font-medium">@{r.name}</span><span
                class="flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground"
                >{#if !r.error}<Spinner size="2xs" />{/if}<span
                  data-agent-closing-label
                  class={STATUS_TONE[r.error ? "bad" : "warn"]}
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
              class="size-3.5 shrink-0 text-destructive"
            /><span class="min-w-0 flex-1 break-words"
              >{text("stopKillDetail", {
                agent: `@${r.name}`,
                machine: name(r.machine_name),
                reason: r.error,
              })}</span
            >
          </div>{/if}
      </div>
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
  {#if notice}<p
      data-agent-remove-notice
      class="m-0 px-2 text-xs text-muted-foreground"
      role="status"
    >
      {notice}
    </p>{/if}
</section>
