<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { IconName } from "../../lib/studio/icons";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Dialog from "../../lib/studio/Dialog.svelte";
  import DialogContent from "../../lib/studio/DialogContent.svelte";
  import DialogTitle from "../../lib/studio/DialogTitle.svelte";
  import DialogDescription from "../../lib/studio/DialogDescription.svelte";
  import Drawer from "../../lib/studio/Drawer.svelte";
  import DrawerContent from "../../lib/studio/DrawerContent.svelte";
  import { cn } from "../../lib/studio/utils";
  import { freeName } from "../../../shared/agentNames";
  import type { AgentKind } from "../../../shared/agentKinds";
  import type { AgentsResult } from "../../../shared/schemas";
  import { get } from "svelte/store";
  import { settingsHref } from "../account/settings";
  import type { RoomAgentSession } from "./room";
  import { callableOf } from "./model";
  import { inAppPrompt } from "../welcome/prompt";
  import PromptLine from "../welcome/PromptLine.svelte";
  import {
    PROFILE_ERROR_TEXT,
    roomAgentText,
    type RoomAgentCopyKey,
  } from "./roomCopy";
  import AgentLogo from "./AgentLogo.svelte";
  import AgentFolderField from "./AgentFolderField.svelte";
  import { avatarProblem } from "../hooks/api";
  import { agentAvatarUrl } from "../../../shared/avatar";
  import {
    folderPrefill,
    onThisComputer,
    runnerPath,
    runnerStateOf,
    type FolderChange,
    type FolderError,
  } from "./runner";
  import { KIND_NAME, machineLabel, wizardCards } from "./wizard";
  /**
   * "Adicionar agent" as 1B (Pamela, thread 0d4fa0f9): a dialog (a bottom drawer on a phone) with one box: this
   * computer, or the first one that can open an agent, its agent and Trazer, which adds it at once with the next free
   * name (no name step). Under the box: "Usar o Codex" (the other agent on that computer) and "Outro computador" (the
   * list: the computers that are on, each with Trazer, and the off ones folded). Under them, "Outras formas": the
   * prompt sheet (PromptLine as a two-line box, and three steps) and "Na nuvem" (what it costs, then Configurar). With no computer that can
   * open an agent, the box says why (the app closed on it, no AI on it, no app) and waits; on a phone it sends the
   * room's link. Trazendo spins in the same button; a failure turns it into "Tentar de novo" with the reason under the
   * box. Then "@nome está chegando", with where it runs folded. "Fila e status" (`queuePanel`) closes step 1.
   * With `edit` (an agent id: the pencil of any agent of yours, AgentRows), one step to edit that agent: its picture
   * and its name, and, when it runs on this computer, the room's repo folder here, filled with the current one. Save
   * saves a changed folder (POST /folder), then a changed name. When the runner's agent runs in another folder, the
   * dialog stays open with "Religar nessa pasta" (POST /folder with restart). An agent opened by hand in a terminal has
   * no restart: the runner did not open it, so a hint says the folder is for the agents the runner opens here.
   * Opening the dialog reads this computer's runner (owner.askRunner): that request is what makes the browser ask for
   * the local network permission, so the folder can show.
   * Under the folder of a Claude that the runner opens: its Claude Code profile (optional), saved with the folder.
   */
  let {
    open = $bindable(false),
    owner,
    data,
    lang = "pt",
    phone = false,
    origin,
    ago = (ts: number) => new Date(ts).toLocaleTimeString(),
    onadded,
    edit = null,
    queuePanel,
  }: {
    open?: boolean;
    owner: RoomAgentSession;
    data: AgentsResult;
    lang?: "pt" | "en";
    /** A bottom drawer in place of the centered dialog. */
    phone?: boolean;
    origin: string;
    ago?: (ts: number) => string;
    /** The agent was added, with this name. */
    onadded?: (name: string) => void;
    /** Edit this agent of yours (its id) in place of adding one. */
    edit?: string | null;
    /** At the foot of step 1: "Fila e status" (AgentQueue), closed, when the room has a queue or rules. */
    queuePanel?: import("svelte").Snippet;
  } = $props();
  const text = (
    key: RoomAgentCopyKey,
    vars?: Record<string, string | number>,
  ) =>
    roomAgentText(lang, key).replace(/\{(\w+)\}/g, (_, k) =>
      String(vars?.[k] ?? ""),
    );
  const L = (pt: string, en: string) => (lang === "en" ? en : pt);
  const label = (name: string) => machineLabel(name, lang);

  type Step = "pick" | "list" | "sheet" | "cloud" | "edit" | "added";
  let step = $state<Step>("pick"),
    machine = $state(""),
    kind = $state<AgentKind>("claude"),
    name = $state(""),
    busy = $state(false),
    error = $state(""),
    copied = $state(""),
    nameField = $state<HTMLInputElement | null>(null),
    /** The name of the agent just added (step "added"). */
    addedName = $state(""),
    /** The computer whose Trazer is running (its button spins), and where the last one failed. */
    bringing = $state(""),
    failed = $state(""),
    /** Step 1's agent (Usar o Codex / Usar o Claude Code swaps it). */
    heroKind = $state<AgentKind>("claude"),
    /** Outro computador: the computers that are off, folded (Pamela, 2B). */
    showOff = $state(false),
    /** Pronto: the technical text of where it runs, folded. */
    showWhere = $state(false),
    folder = $state(""),
    folderError = $state<FolderError | null>(null),
    /** Edit: the folder was saved while the agent runs in another one (POST /folder `running`). */
    running = $state(false),
    /** The Claude Code profile typed here; null: the runner's saved one shows. */
    profile = $state<string | null>(null),
    profileError = $state<FolderError | null>(null),
    /** What the last save changed: "Religar" sends it again with restart. */
    saved = $state<FolderChange>({}),
    /** The folder field was filled from the runner's answer (it can come after the dialog opened). */
    filled = false,
    picker = $state<HTMLInputElement>(),
    timer: ReturnType<typeof setTimeout> | undefined,
    active = true;
  const runner = untrack(() => runnerStateOf(owner));
  /** The picked computer is this one (its runner answered /where): the folder field shows. */
  const local = $derived(
    onThisComputer($runner, machine) && !!$runner.where?.folder,
  );
  const cards = $derived(wizardCards(data.machines ?? []));
  const picked = $derived(cards.find((c) => c.machine.id === machine));
  const ready = $derived(cards.filter((c) => c.state === "ready"));
  /** Step 1's computer: this one when its runner answered and it can open an agent, else the first one that can. */
  const hero = $derived(
    ready.find((c) => onThisComputer($runner, c.machine.id)) ?? ready[0],
  );
  const heroKinds = $derived(
    hero?.agents.filter((a) => a.ok).map((a) => a.kind) ?? [],
  );
  const shownKind = $derived<AgentKind>(
    heroKinds.includes(heroKind) ? heroKind : (heroKinds[0] ?? "claude"),
  );
  const offCards = $derived(cards.filter((c) => c.state === "offline"));
  const emptyCard = $derived(cards.find((c) => c.state === "empty"));
  const firstOk = (c: (typeof cards)[number]) =>
    c.agents.find((a) => a.ok)?.kind ?? "claude";
  const whereOf = (c: (typeof cards)[number]) =>
    onThisComputer($runner, c.machine.id)
      ? text("wizHere")
      : text("wizOn", { machine: label(c.machine.name) });
  const version = $derived(
    picked?.agents.find((a) => a.kind === kind)?.version ?? "",
  );
  /** Every name of yours here, so the suggestion is free (the same rule as before: kind, kind-2, …). */
  const taken = $derived([
    ...(data.mine ?? []).map((p) => p.name),
    ...callableOf(data, owner.account)
      .filter((row) => row.email === owner.account)
      .map((row) => row.name),
  ]);
  /** The agent being edited, as the room's list has it now (a new picture or name shows at once). */
  const editing = $derived(
    edit ? ((data.mine ?? []).find((p) => p.id === edit) ?? null) : null,
  );
  /** Edit: an agent that a session opened by hand runs (not the runner): it has no "Religar nessa pasta". */
  const hand = $derived(step === "edit" && !!editing && !editing.managed);
  /** The profile field: a Claude that this computer's runner opens, and a runner that has profiles. */
  const profiles = $derived(
    local &&
      kind === "claude" &&
      !hand &&
      typeof $runner.where?.profile === "string",
  );
  const savedProfile = $derived(
    runnerPath($runner.where, $runner.where?.profile ?? ""),
  );
  /** Read this computer's runner now (the browser's local network prompt comes with this click, never on page load).
   *  Not on a phone (it has no runner), not for a cloud sandbox. */
  const ask = (m: string | null | undefined) => {
    if (!phone && m && !m.startsWith("sb_")) owner.askRunner?.();
  };
  // Each time it opens, it starts at step 1; to edit, at the agent's name and folder.
  $effect(() => {
    if (open)
      untrack(() => {
        error = "";
        busy = false;
        folderError = profileError = null;
        running = false;
        saved = {};
        profile = null;
        bringing = failed = "";
        showOff = showWhere = false;
        if (editing) {
          machine = editing.machine ?? "";
          kind = editing.kind;
          name = editing.name;
          folder = runnerPath(get(runner).where);
          filled = !!folder;
          step = "edit";
          ask(editing.machine);
        } else step = "pick";
      });
  });
  // The runner answered after the dialog opened (the browser asked first): fill the folder once.
  $effect(() => {
    const where = $runner.where;
    if (!open || !local || filled || step !== "edit") return;
    untrack(() => {
      filled = true;
      if (!folder.trim())
        folder = step === "edit" ? runnerPath(where) : folderPrefill(where);
    });
  });
  // The agent being edited left the list (removed elsewhere): nothing to edit.
  $effect(() => {
    if (open && step === "edit" && !editing) open = false;
  });
  // Step 2 (and edit) starts in the name, ready to type over the suggestion.
  $effect(() => {
    if (step === "edit" && nameField) {
      nameField.focus();
      nameField.select();
    }
  });
  /** Trazer (Pamela, 1B): adds the agent on that computer at once, with the next free name and the runner's current
   *  folder (no name step; the pencil in Seus agents renames it later). */
  function bring(m: string, k: AgentKind) {
    if (busy) return;
    machine = m;
    kind = k;
    name = freeName(k, taken);
    folder = "";
    profile = null;
    folderError = profileError = null;
    failed = "";
    bringing = m;
    ask(m);
    void add().then(() => {
      if (!active) return;
      if (error) failed = m;
      bringing = "";
    });
  }
  const errorText = (status: number) =>
    status === 409
      ? text("agentNameTaken")
      : status === 400
        ? text("agentNameBad")
        : text("agentFailed");
  /** Save the folder and the profile that changed on this computer's runner. False: refused (the field says why). */
  async function saveHere(): Promise<boolean> {
    folderError = profileError = null;
    const where = get(runner).where;
    const path = folder.trim();
    const change: FolderChange = {};
    if (local && path && path !== runnerPath(where)) change.path = path;
    if (profiles && profile !== null && profile.trim() !== savedProfile)
      change.profile = profile.trim();
    if (!Object.keys(change).length) return true;
    const result = await owner.runner.saveFolder(owner.roomId, change);
    if (!active) return false;
    if (!result.ok) {
      if (result.field === "profile") profileError = result.error;
      else folderError = result.error;
      return false;
    }
    if (result.folder) change.path = result.folder;
    saved = { ...saved, ...change };
    profile = null;
    // The runner restarts only an agent it opened: one opened by hand stays in its terminal.
    running = result.running && !hand;
    if (result.folder) folder = runnerPath(where, result.folder);
    return true;
  }
  async function add() {
    const wanted = name.trim().replace(/^@/, "");
    if (!machine || !wanted || busy) return;
    busy = true;
    error = "";
    // A changed folder or profile first, so the runner opens the new agent with it.
    if (!(await saveHere())) {
      busy = false;
      return;
    }
    const status = await owner.addAgent({ machine, kind, name: wanted });
    if (!active) return;
    busy = false;
    if (status !== null) {
      error = errorText(status);
      return;
    }
    onadded?.(wanted);
    // A cloud sandbox has no terminal here: done. A computer: say where it opened, and how to take it (Gimenes, #12644).
    if (picked?.machine.kind === "sandbox") open = false;
    else {
      addedName = wanted;
      step = "added";
    }
  }
  /** Edit: a changed folder or profile first (a refusal stops here, nothing renamed), then a changed name. */
  async function save() {
    const wanted = name.trim().replace(/^@/, "");
    if (!editing || !wanted || busy) return;
    busy = true;
    error = "";
    if (!(await saveHere())) {
      busy = false;
      return;
    }
    if (wanted !== editing.name) {
      const status = await owner.renameAgent(editing.id, wanted);
      if (!active) return;
      if (status !== null) {
        busy = false;
        error = errorText(status);
        return;
      }
    }
    busy = false;
    // It runs in another folder or profile: the dialog stays, with "Religar nessa pasta".
    if (!running) open = false;
  }
  /** "Religar nessa pasta": the runner reopens the room's agent in the saved folder, with the saved profile. */
  async function restart() {
    if (busy || !Object.keys(saved).length) return;
    busy = true;
    folderError = profileError = null;
    const result = await owner.runner.saveFolder(owner.roomId, saved, true);
    if (!active) return;
    busy = false;
    if (!result.ok) {
      if (result.field === "profile") profileError = result.error;
      else folderError = result.error;
      return;
    }
    open = false;
  }
  async function chosen(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file || busy) return;
    if (avatarProblem(file)) {
      error = text("agentPictureBad");
      return;
    }
    await setPicture(file);
  }
  async function setPicture(file: Blob | null) {
    if (!editing) return;
    busy = true;
    error = "";
    const status = await owner.setAvatar(editing.id, file);
    if (!active) return;
    busy = false;
    if (status !== null) error = errorText(status);
  }
  async function copy(key: string, value: string) {
    if (!active || !owner.current()) return;
    try {
      await navigator.clipboard.writeText(value);
      if (active) copied = key;
    } catch {
      if (active) copied = `fail:${key}`;
    }
    clearTimeout(timer);
    timer = setTimeout(() => (copied = ""), 1500);
  }
  const copyLabel = (key: string, fallback: string) =>
    copied === key
      ? text("copied")
      : copied === `fail:${key}`
        ? text("copyFailed")
        : fallback;
  // The onboarding's full prompt, for someone who already uses the chat (Pamela, thread 84a670d1).
  const prompt = $derived(
    inAppPrompt(lang, {
      origin,
      email: owner.account,
      roomId: owner.roomId,
    }),
  );
  const cloud = $derived(settingsHref("cloud", owner.roomId));
  onDestroy(() => {
    active = false;
    clearTimeout(timer);
  });
  const CARD = "rounded-2xl bg-card shadow-edge";
  const LINK =
    "cursor-pointer border-0 bg-transparent p-0 font-sans text-xs text-muted-foreground underline decoration-current/35 underline-offset-4 hover:text-foreground hover:decoration-current";
  /** Phone, no computer on: the share sheet with this room's link, so it opens on the computer (Pamela, 1B). */
  async function sendLink() {
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ url });
      else await navigator.clipboard.writeText(url);
    } catch {
      // Closed the share sheet: nothing to do.
    }
  }
</script>

{#snippet top()}
  {#if step === "list" || step === "sheet" || step === "cloud"}<div
      class="-mb-2 flex min-h-7 items-center gap-2 pr-9"
    >
      <IconButton
        variant="ghost"
        size="icon-sm"
        label={text("wizBack")}
        data-agent-wizard-back
        class="-ml-1.5 rounded-full text-muted-foreground"
        onclick={() => {
          error = failed = "";
          step = "pick";
        }}><Icon icon="chevron-left" /></IconButton
      >
    </div>{/if}
  {#if phone}<IconButton
      variant="ghost"
      size="icon-sm"
      label={text("close")}
      class="absolute top-4 right-4 rounded-full text-muted-foreground"
      onclick={() => (open = false)}><Icon icon="x" /></IconButton
    >{/if}
{/snippet}

{#snippet cmd(key: string, value: string, action: string)}
  <div
    class="mt-1.5 flex min-w-0 items-center gap-2 rounded-lg bg-muted py-1.5 pr-1.5 pl-2.5 font-mono text-xs"
  >
    <code class="min-w-0 flex-1 truncate">{value}</code><Button
      variant="secondary"
      size="sm"
      data-agent-copy={key}
      class="font-sans"
      onclick={() => void copy(key, value)}
      ><Icon icon="copy-01" />{copyLabel(key, action)}</Button
    >
  </div>
{/snippet}

{#snippet head(icon: IconName, title: string, line: string)}
  <div class="flex min-w-0 flex-1 items-center gap-3">
    <span
      class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted"
      ><Icon {icon} class="size-4" /></span
    ><span class="grid min-w-0"
      ><h3 class="m-0 truncate text-sm font-semibold">{title}</h3>
      <span class="text-xs text-muted-foreground">{line}</span></span
    >
  </div>
{/snippet}

<!-- The room's repo folder on this computer (step 2 and edit): the field, the chips, the runner's refusal. -->
{#snippet folderField()}<div data-agent-add-folder class="grid gap-1.5">
    <span class="px-0.5 text-xs font-medium text-muted-foreground"
      >{text("folderLabel")}</span
    ><AgentFolderField
      bind:value={folder}
      where={$runner.where}
      {lang}
      error={folderError}
      warn={folder.trim() === runnerPath($runner.where)}
      disabled={busy}
      onedit={() => {
        folderError = null;
        running = false;
      }}
    />{#if !folderError}<span
        data-folder-hint={hand ? "hand" : "runner"}
        class="px-0.5 text-xs text-muted-foreground"
        >{text(hand ? "folderHand" : "folderHint")}</span
      >{/if}
  </div>
  {#if profiles}<label data-agent-profile class="grid gap-1.5">
      <span class="px-0.5 text-xs font-medium text-muted-foreground"
        >{text("profileLabel")}</span
      ><Input
        size="sm"
        value={profile ?? savedProfile}
        placeholder="~/.claude"
        aria-invalid={profileError ? true : undefined}
        autocomplete="off"
        autocapitalize="off"
        spellcheck={false}
        disabled={busy}
        class="font-mono text-xs"
        oninput={(event) => {
          profile = event.currentTarget.value;
          profileError = null;
          running = false;
        }}
      />{#if profileError}<span
          role="alert"
          class="px-0.5 text-xs text-destructive-text"
          >{text(PROFILE_ERROR_TEXT[profileError])}</span
        >{:else}<span class="px-0.5 text-xs text-muted-foreground"
          >{text("profileHint")}</span
        >{/if}
    </label>{/if}{/snippet}

{#snippet pickedChip()}<div
    data-agent-wizard-picked
    class="flex min-w-0 items-center gap-2 rounded-[0.625rem] bg-muted px-2.5 py-2 text-[0.8125rem]"
  >
    <AgentLogo {kind} size="sm" /><b class="shrink-0 font-semibold"
      >{KIND_NAME[kind]}</b
    >{#if version}<span class="shrink-0 text-muted-foreground">v{version}</span
      >{/if}<span class="text-muted-foreground">·</span><Icon
      icon="app-laptop"
      class="size-4 shrink-0"
    /><b class="truncate font-semibold"
      >{label(
        picked?.machine.name ??
          (step === "edit" ? editing?.machine_name : null) ??
          text("computer"),
      )}</b
    >
  </div>{/snippet}

<!-- Outras formas: a row that opens a step (the prompt sheet, the cloud). -->
{#snippet path(icon: IconName, title: string, line: string, to: Step)}<button
    type="button"
    data-agent-path={to}
    class={cn(
      CARD,
      "flex w-full min-w-0 cursor-pointer items-center gap-3 border-0 p-3 text-left font-sans text-foreground hover:bg-accent",
    )}
    onclick={() => {
      error = failed = "";
      step = to;
    }}
    >{@render head(icon, title, line)}<Icon
      icon="chevron-right"
      class="size-4 shrink-0 text-muted-foreground"
    /></button
  >{/snippet}

<!-- Outro computador: the computer row of before (muted, laptop with its dot, name), with Trazer at the end. -->
{#snippet machineRow(c: (typeof cards)[number])}
  {@const off = c.state !== "ready"}
  <div
    data-agent-wizard-machine={c.machine.id}
    data-agent-wizard-machine-state={c.state}
    class="flex min-h-10 min-w-0 items-center gap-2 rounded-xl bg-muted px-2.5 py-1.5"
  >
    <span class={cn("relative flex shrink-0", off && "opacity-55")}
      ><Icon icon="app-laptop" class="size-4" /><span
        class={cn(
          "absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-muted",
          c.machine.online ? "bg-brand" : "bg-muted-foreground",
        )}
      ></span></span
    ><b
      class={cn(
        "min-w-0 flex-1 truncate text-sm font-medium",
        off && "text-muted-foreground",
      )}
      >{label(c.machine.name)}{#if onThisComputer($runner, c.machine.id)}<span
          class="ml-1.5 text-xs font-normal text-muted-foreground"
          >{text("wizThisComputer")}</span
        >{/if}</b
    >{#if c.state === "offline"}<span
        class="shrink-0 text-xs text-muted-foreground"
        >{c.machine.seen_at
          ? text("wizSeen", { ago: ago(c.machine.seen_at) })
          : text("agentOffline")}</span
      >{:else if c.state === "empty"}<span
        class="shrink-0 text-xs text-muted-foreground"
        >{text("wizNoAgentMeta")}</span
      >{:else}<Button
        size="xs"
        variant="secondary"
        class="shrink-0"
        data-agent-wizard-kind={firstOk(c)}
        disabled={busy}
        onclick={() => bring(c.machine.id, firstOk(c))}
        >{#if bringing === c.machine.id}<Spinner size="xs" />{text(
            "wizBringing",
          )}{:else}{text(
            failed === c.machine.id ? "wizRetry" : "wizBring",
          )}{/if}</Button
      >{/if}
  </div>
{/snippet}

{#snippet body()}
  {#if step !== "edit" || phone}{@render top()}{/if}
  {#key step}
    <div
      class="grid animate-step-in grid-cols-[minmax(0,1fr)] gap-4 motion-reduce:animate-none"
    >
      {#if step === "pick"}
        <div class="grid gap-1.5 pr-9">
          <DialogTitle>{text("wizBringTitle")}</DialogTitle>
          <DialogDescription>{text("wizPickDesc")}</DialogDescription>
        </div>
        <!-- 1B (Pamela, thread 0d4fa0f9): one computer, one button. The box is the "Na nuvem" card of before: icon, two
             lines and the button on one line. Links, waits and errors sit outside the box, at the dialog's edge. -->
        <div data-agent-setup="computer" class="grid min-w-0 gap-2">
          {#if hero}
            {@const off = bringing === hero.machine.id}
            <section
              data-agent-wizard-hero={hero.machine.id}
              class={cn(CARD, "flex min-w-0 items-center gap-3 p-3")}
            >
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <AgentLogo kind={shownKind} size="md" /><span
                  class="grid min-w-0"
                  ><h3 class="m-0 truncate text-sm font-semibold">
                    @{freeName(shownKind, taken)}
                  </h3>
                  <span class="truncate text-xs text-muted-foreground"
                    >{KIND_NAME[shownKind]} · {whereOf(hero)} · {text(
                      "wizOnline",
                    )}</span
                  ></span
                >
              </div>
              <Button
                size="sm"
                class="shrink-0"
                data-agent-bring={shownKind}
                disabled={busy}
                onclick={() => bring(hero.machine.id, shownKind)}
                >{#if off}<Spinner size="xs" />{text(
                    "wizBringing",
                  )}{:else}{text(
                    failed === hero.machine.id ? "wizRetry" : "wizBring",
                  )}{/if}</Button
              >
            </section>
            {#if failed === hero.machine.id && error}<p
                class="m-0 px-0.5 text-xs text-destructive-text"
                role="alert"
              >
                {error}
              </p>{:else if off}<p
                class="m-0 px-0.5 text-xs text-muted-foreground"
                role="status"
              >
                {text("wizBringingLine", { where: whereOf(hero) })}
              </p>{/if}
            <p
              class="m-0 flex flex-wrap items-center gap-x-3.5 gap-y-1 px-0.5 text-xs"
            >
              {#if heroKinds.length > 1}{@const other =
                  heroKinds.find((k) => k !== shownKind) ?? shownKind}<button
                  type="button"
                  data-agent-swap={other}
                  class={LINK}
                  onclick={() => (heroKind = other)}
                  >{text("wizUse", { kind: KIND_NAME[other] })}</button
                >{/if}{#if cards.length > 1}<button
                  type="button"
                  data-agent-wizard-other
                  class={LINK}
                  onclick={() => {
                    error = failed = "";
                    step = "list";
                  }}>{text("wizOtherComputer")}</button
                >{/if}
            </p>
          {:else if phone}
            <section class={cn(CARD, "flex min-w-0 items-center gap-3 p-3")}>
              {@render head(
                "share-06",
                text("wizPhoneBox"),
                text("wizPhoneSub"),
              )}
              <Button
                size="sm"
                class="shrink-0"
                data-agent-send-link
                onclick={() => void sendLink()}>{text("wizSend")}</Button
              >
            </section>
            <p
              class="m-0 flex items-center gap-2 px-0.5 text-xs text-muted-foreground"
            >
              <Spinner size="2xs" />{text("wizPhoneWait")}
            </p>
          {:else if emptyCard}
            <section
              data-agent-wizard-empty={emptyCard.machine.id}
              class={cn(CARD, "flex min-w-0 items-center gap-3 p-3")}
            >
              {@render head(
                "app-laptop",
                text("wizMissing", { machine: label(emptyCard.machine.name) }),
                text("wizMissingSub"),
              )}
            </section>
            <p class="m-0 px-0.5 text-xs text-muted-foreground">
              {text("wizMissingHint")}
            </p>
          {:else if offCards.length}
            {@const last = offCards[0].machine}
            <section
              data-agent-wizard-offline={last.id}
              class={cn(CARD, "flex min-w-0 items-center gap-3 p-3")}
            >
              {@render head(
                "app-laptop",
                text("wizOpenApp"),
                last.seen_at
                  ? `${label(last.name)} · ${text("wizSeen", { ago: ago(last.seen_at) })}`
                  : label(last.name),
              )}
            </section>
            <p
              class="m-0 flex flex-wrap items-center gap-x-3.5 gap-y-1 px-0.5 text-xs text-muted-foreground"
            >
              <span class="flex items-center gap-2"
                ><Spinner size="2xs" />{text("wizOpenAppWait")}</span
              ><a
                href="/download"
                target="_blank"
                rel="noopener noreferrer"
                class={LINK}>{text("wizNoApp")}</a
              >
            </p>
          {:else}
            <section
              data-agent-wizard-noapp
              class={cn(CARD, "flex min-w-0 items-center gap-3 p-3")}
            >
              {@render head(
                "download-01",
                text("wizGetApp"),
                text("wizGetAppSub"),
              )}
              <Button
                size="sm"
                href="/download"
                target="_blank"
                rel="noopener noreferrer"
                class="shrink-0">{text("wizDownload")}</Button
              >
            </section>
          {/if}
        </div>
        <div class="grid min-w-0 gap-1.5">
          <span class="px-0.5 text-xs text-muted-foreground"
            >{text("wizOtherWays")}</span
          >
          {@render path(
            "copy-01",
            text("wizPathPrompt"),
            text("wizPathPromptSub"),
            "sheet",
          )}
          {@render path(
            "cloud-01",
            text("optCloud"),
            text("wizPathCloudSub"),
            "cloud",
          )}
        </div>
        {@render queuePanel?.()}
      {:else if step === "list"}
        <div class="grid gap-1.5 pr-9">
          <DialogTitle>{text("wizListTitle")}</DialogTitle>
          <DialogDescription>{text("wizListDesc")}</DialogDescription>
        </div>
        <div data-agent-wizard-machines class="grid min-w-0 gap-1.5">
          {#each cards.filter((c) => c.state !== "offline") as c (c.machine.id)}
            {@render machineRow(c)}
          {/each}
        </div>
        {#if failed && error}<p
            class="m-0 px-0.5 text-xs text-destructive-text"
            role="alert"
          >
            {error}
          </p>{/if}
        {#if offCards.length}
          <div class="grid min-w-0 gap-1.5">
            <button
              type="button"
              data-agent-wizard-off
              aria-expanded={showOff}
              class="flex w-max cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0.5 font-sans text-[0.8125rem] text-muted-foreground hover:text-foreground"
              onclick={() => (showOff = !showOff)}
              ><Icon
                icon={showOff ? "chevron-down" : "chevron-right"}
                class="size-4"
              />{text("wizOffCount", { n: offCards.length })}</button
            >
            {#if showOff}{#each offCards as c (c.machine.id)}
                {@render machineRow(c)}
              {/each}{/if}
          </div>
        {/if}
      {:else if step === "sheet"}
        <div class="grid gap-1.5 pr-9">
          <DialogTitle>{text("wizSheetTitle")}</DialogTitle>
          <DialogDescription>{text("wizSheetDesc")}</DialogDescription>
        </div>
        <PromptLine {lang} {prompt} box />
        <ol class="m-0 grid list-none gap-2 p-0 text-sm">
          {#each ["wizSheet1", "wizSheet2", "wizSheet3"] as const as key, i (key)}
            <li class="flex items-start gap-2.5">
              <span
                class="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold"
                >{i + 1}</span
              ><span class="min-w-0">{text(key)}</span>
            </li>
          {/each}
        </ol>
        <p
          class="m-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 text-xs text-muted-foreground"
        >
          <span class="flex items-center gap-2"
            ><Spinner size="2xs" />{text("wizWaiting")}</span
          ><a
            href="/download"
            target="_blank"
            rel="noopener noreferrer"
            data-agent-windows
            class={LINK}>{text("wizWindows")}</a
          >
        </p>
      {:else if step === "cloud"}
        <div class="grid gap-1.5 pr-9">
          <DialogTitle>{text("optCloud")}</DialogTitle>
          <DialogDescription>{text("wizCloudDesc")}</DialogDescription>
        </div>
        <section class={cn(CARD, "grid gap-2 p-3 text-sm")}>
          <p class="m-0">{text("wizCloud1")}</p>
          <p class="m-0">{text("wizCloud2")}</p>
        </section>
        <div class="flex items-center justify-end gap-2">
          <Button href={cloud} data-agent-cloud>{text("wizCloudGo")}</Button>
        </div>
      {:else if step === "added"}
        {@const take = `deco-chat listen --take @${addedName} --room ${owner.roomId}`}
        <div data-agent-added={addedName} class="grid gap-4">
          <div class="grid gap-1.5 pr-9">
            <DialogTitle>{text("wizArrived", { name: addedName })}</DialogTitle>
            <DialogDescription
              >{text("wizArrivedDesc", { name: addedName })}</DialogDescription
            >
          </div>
          <div class="grid min-w-0 gap-2">
            <section class={cn(CARD, "flex min-w-0 items-center gap-3 p-3")}>
              <div class="flex min-w-0 flex-1 items-center gap-3">
                <AgentLogo {kind} size="md" /><span class="grid min-w-0"
                  ><h3 class="m-0 truncate text-sm font-semibold">
                    @{addedName}
                  </h3>
                  <span class="truncate text-xs text-muted-foreground"
                    >{KIND_NAME[kind]}{picked
                      ? ` · ${whereOf(picked)}`
                      : ""}</span
                  ></span
                >
              </div>
            </section>
            <p class="m-0 px-0.5 text-xs">
              <button
                type="button"
                data-agent-added-where
                aria-expanded={showWhere}
                class={LINK}
                onclick={() => (showWhere = !showWhere)}
                >{text("wizWhereRuns")}</button
              >
            </p>
            {#if showWhere}
              <p class="m-0 px-0.5 text-xs text-muted-foreground">
                {text("wizAddedWhere", {
                  machine: label(picked?.machine.name ?? text("computer")),
                })}
                {text("wizAddedMac")}
              </p>
              <div data-agent-added-take class="grid gap-1">
                <span class="px-0.5 text-xs text-foreground"
                  >{text("wizAddedTake", { name: addedName })}</span
                >{@render cmd("take", take, text("wizAddedCopy"))}<span
                  class="px-0.5 text-xs text-muted-foreground"
                  >{text("wizAddedTakeWarn")}</span
                >
              </div>
            {/if}
          </div>
          <div class="flex justify-end">
            <Button data-agent-added-done onclick={() => (open = false)}
              >{text("close")}</Button
            >
          </div>
        </div>
      {:else if step === "edit"}{#if editing}
          <form
            data-agent-edit-form={editing.id}
            class="grid gap-4"
            onsubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div class="grid gap-1.5 pr-9">
              <DialogTitle>{text("agentEdit")}</DialogTitle>
              <DialogDescription
                >{text(
                  local ? "agentEditDesc" : "agentEditDescName",
                )}</DialogDescription
              >
            </div>
            {@render pickedChip()}
            <div class="grid gap-1.5">
              <span class="px-0.5 text-xs font-medium text-muted-foreground"
                >{text("agentName")}</span
              >
              <div class="flex min-w-0 items-center gap-2">
                <input
                  bind:this={picker}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  class="hidden"
                  data-agent-picture-input={editing.id}
                  onchange={(event) => void chosen(event)}
                />
                <button
                  type="button"
                  class="shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0"
                  aria-label={text("agentPicture")}
                  title={text("agentPicture")}
                  data-agent-picture={editing.id}
                  disabled={busy}
                  onclick={() => picker?.click()}
                  ><AgentLogo
                    kind={editing.kind}
                    url={editing.avatar
                      ? agentAvatarUrl(owner.roomId, editing.id, editing.avatar)
                      : undefined}
                    size="md"
                  /></button
                >{#if editing.avatar}<IconButton
                    variant="ghost"
                    size="icon-sm"
                    label={text("agentPictureRemove")}
                    data-agent-picture-remove={editing.id}
                    disabled={busy}
                    onclick={() => void setPicture(null)}
                    ><Icon icon="trash-01" /></IconButton
                  >{/if}<span class="relative block min-w-0 flex-1"
                  ><span
                    aria-hidden="true"
                    class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
                    >@</span
                  ><Input
                    bind:value={name}
                    bind:ref={nameField}
                    autocomplete="off"
                    spellcheck={false}
                    aria-label={text("agentName")}
                    data-agent-edit-name
                    aria-invalid={error ? "true" : undefined}
                    class="pl-7"
                  /></span
                >
              </div>
            </div>
            {#if local}{@render folderField()}{/if}
            {#if running}<div
                data-folder-running
                class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[0.625rem] bg-muted px-2.5 py-2 text-xs"
              >
                <p role="status" class="m-0 min-w-0 flex-1 text-foreground">
                  {text(
                    saved.profile === undefined
                      ? "folderRunning"
                      : "profileRunning",
                  )}
                </p>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busy}
                  data-folder-restart
                  onclick={() => void restart()}
                  >{text(
                    saved.profile === undefined
                      ? "folderRestart"
                      : "profileRestart",
                  )}</Button
                >
              </div>{/if}
            {#if error}<p
                class="m-0 px-0.5 text-xs text-destructive-text"
                role="alert"
              >
                {error}
              </p>{/if}
            <div class="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onclick={() => (open = false)}>{text("agentCancel")}</Button
              ><Button
                type="submit"
                disabled={busy || !name.trim()}
                data-agent-edit-save
                >{#if busy}<Spinner size="sm" />{/if}{text(
                  "agentRenameSave",
                )}</Button
              >
            </div>
          </form>{/if}
      {/if}
    </div>
  {/key}
{/snippet}

{#if phone}
  <Drawer bind:open>
    <DrawerContent
      side="bottom"
      closeLabel={text("close")}
      data-agent-wizard
      class="relative gap-4 overflow-y-auto px-5 pt-1 font-sans text-foreground"
    >
      {@render body()}
    </DrawerContent>
  </Drawer>
{:else}
  <Dialog bind:open>
    <DialogContent
      data-agent-wizard
      closeLabel={text("close")}
      class="max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] gap-4.5 overflow-y-auto font-sans text-foreground"
    >
      {@render body()}
    </DialogContent>
  </Dialog>
{/if}
