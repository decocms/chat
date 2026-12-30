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
  import AgentTutorial from "./AgentTutorial.svelte";
  import AgentFolderField from "./AgentFolderField.svelte";
  import { avatarProblem } from "../hooks/api";
  import { agentAvatarUrl } from "../../../shared/avatar";
  import {
    onThisComputer,
    runnerPath,
    runnerStateOf,
    type FolderChange,
    type FolderError,
  } from "./runner";
  import { KIND_NAME, machineLabel, wizardCards } from "./wizard";
  /**
   * "Adicionar agent" (Gimenes, thread 0d4fa0f9 msgs 10918, 11141 to 11143, 11287): a dialog (a bottom drawer on a
   * phone) with two ways, and one text button at its foot that goes from one to the other. The dialog has one size, so
   * that button never moves.
   * - "bring", when one of your computers can open an agent: every computer with each agent it can run. One click adds
   *   it with the next free name and closes the dialog; the new agent shows in "Seus agents" as it opens. A computer
   *   that is off is one muted line (folded when there are more).
   * - "prompt", when none can: the onboarding's prompt and a short film of what to do with it (AgentTutorial). When an
   *   agent of yours arrives, the dialog closes on it.
   * "Fila e status" (`queuePanel`) is under both.
   * With `edit` (an agent id: the pencil of any agent of yours, AgentRows), one step to edit that agent: its picture
   * and its name, and, when it runs on this computer, the room's repo folder here, filled with the current one. Save
   * saves a changed folder (POST /folder), then a changed name. When the runner's agent runs in another folder, the
   * dialog stays open with "Religar nessa pasta" (POST /folder with restart). An agent opened by hand in a terminal has
   * no restart: the runner did not open it, so a hint says the folder is for the agents the runner opens here.
   * Opening it to edit reads this computer's runner (owner.askRunner): that request is what makes the browser ask for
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
    /** Under both ways: "Fila e status" (AgentQueue), closed, when the room has a queue or rules. */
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

  type Step = "bring" | "prompt" | "edit";
  let step = $state<Step>("bring"),
    machine = $state(""),
    kind = $state<AgentKind>("claude"),
    name = $state(""),
    busy = $state(false),
    error = $state(""),
    copied = $state<"idle" | "done" | "failed">("idle"),
    nameField = $state<HTMLInputElement | null>(null),
    /** The agent button that is adding now ("machine:kind", it spins), and where the last one failed. */
    bringing = $state(""),
    failed = $state(""),
    /** The computers that are off, unfolded. */
    showOff = $state(false),
    /** Your agents when the dialog opened: a new one in the prompt's way has arrived. */
    known: ReadonlySet<string> = new Set(),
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
    active = true;
  const runner = untrack(() => runnerStateOf(owner));
  /** The picked computer is this one (its runner answered /where): the folder field shows. */
  const local = $derived(
    onThisComputer($runner, machine) && !!$runner.where?.folder,
  );
  const cards = $derived(wizardCards(data.machines ?? []));
  const picked = $derived(cards.find((c) => c.machine.id === machine));
  const ready = $derived(cards.filter((c) => c.state === "ready"));
  const onCards = $derived(cards.filter((c) => c.state !== "offline"));
  const offCards = $derived(cards.filter((c) => c.state === "offline"));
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
  // Each time it opens: your computers when one can open an agent, else the prompt; to edit, at the agent's name and folder.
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
        showOff = false;
        copied = "idle";
        known = new Set((data.mine ?? []).map((p) => p.id));
        if (editing) {
          machine = editing.machine ?? "";
          kind = editing.kind;
          name = editing.name;
          folder = runnerPath(get(runner).where);
          filled = !!folder;
          step = "edit";
          ask(editing.machine);
        } else step = ready.length ? "bring" : "prompt";
      });
  });
  // The runner answered after the dialog opened (the browser asked first): fill the folder once.
  $effect(() => {
    const where = $runner.where;
    if (!open || !local || filled || step !== "edit") return;
    untrack(() => {
      filled = true;
      if (!folder.trim()) folder = runnerPath(where);
    });
  });
  // The prompt worked: an agent of yours came in. The list shows it.
  $effect(() => {
    if (!open || step !== "prompt") return;
    const fresh = (data.mine ?? []).find((p) => !known.has(p.id));
    if (!fresh) return;
    untrack(() => {
      onadded?.(fresh.name);
      open = false;
    });
  });
  // The agent being edited left the list (removed elsewhere): nothing to edit.
  $effect(() => {
    if (open && step === "edit" && !editing) open = false;
  });
  // Edit starts in the name, ready to type over the suggestion.
  $effect(() => {
    if (step === "edit" && nameField) {
      nameField.focus();
      nameField.select();
    }
  });
  /** One click: adds that agent on that computer at once, with the next free name and the runner's folder for this room
   *  (the pencil in "Seus agents" changes both later). A name in use that this list does not show (409): the next one. */
  async function bring(m: string, k: AgentKind) {
    if (busy) return;
    busy = true;
    error = failed = "";
    bringing = `${m}:${k}`;
    ask(m);
    const refused: string[] = [];
    let wanted = "",
      status: number | null = 409;
    while (status === 409 && refused.length < 5) {
      wanted = freeName(k, [...taken, ...refused]);
      status = await owner.addAgent({ machine: m, kind: k, name: wanted });
      if (!active) return;
      refused.push(wanted);
    }
    busy = false;
    bringing = "";
    if (status !== null) {
      error = errorText(status);
      failed = m;
      return;
    }
    onadded?.(wanted);
    open = false;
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
  // The onboarding's full prompt, for someone who already uses the chat (Pamela, thread 84a670d1).
  const prompt = $derived(
    inAppPrompt(lang, {
      origin,
      email: owner.account,
      roomId: owner.roomId,
    }),
  );
  onDestroy(() => {
    active = false;
  });
  const LINK =
    "cursor-pointer border-0 bg-transparent p-0 text-left font-sans text-xs text-muted-foreground underline decoration-current/35 underline-offset-4 hover:text-foreground hover:decoration-current";
</script>

{#snippet close()}{#if phone}<IconButton
      variant="ghost"
      size="icon-sm"
      label={text("close")}
      class="absolute top-4 right-4 rounded-full text-muted-foreground"
      onclick={() => (open = false)}><Icon icon="x" /></IconButton
    >{/if}{/snippet}

<!-- The room's repo folder on this computer (edit): the field, the chips, the runner's refusal. -->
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

<!-- A computer: its name, and each agent it can run as a button that brings it. Off, or with no agent: one line. -->
{#snippet computer(c: (typeof cards)[number])}
  <section
    data-agent-wizard-machine={c.machine.id}
    data-agent-wizard-machine-state={c.state}
    class={cn(
      "grid min-w-0 gap-2 rounded-xl bg-muted px-3 py-2.5",
      c.state === "offline" && "text-muted-foreground",
    )}
  >
    <div class="flex min-w-0 items-center gap-2 text-sm">
      <Icon icon="app-laptop" class="size-4 shrink-0" />
      <h3 class="m-0 min-w-0 truncate text-sm font-medium">
        {label(c.machine.name)}
      </h3>
      <span class="ml-auto shrink-0 text-xs text-muted-foreground"
        >{c.state === "offline"
          ? c.machine.seen_at
            ? text("wizSeen", { ago: ago(c.machine.seen_at) })
            : text("agentOffline")
          : onThisComputer($runner, c.machine.id)
            ? text("wizThisComputer")
            : ""}</span
      >
    </div>
    {#if c.state === "ready"}<div class="grid grid-cols-2 gap-1.5">
        {#each c.agents.filter((a) => a.ok) as a (a.kind)}{@const spins =
            bringing === `${c.machine.id}:${a.kind}`}<Button
            variant="outline"
            data-agent-bring={a.kind}
            aria-busy={spins}
            disabled={busy}
            class="h-10 min-w-0 justify-start gap-2 bg-card px-2"
            onclick={() => void bring(c.machine.id, a.kind)}
            ><AgentLogo kind={a.kind} size="sm" /><span class="truncate"
              >{KIND_NAME[a.kind]}</span
            >{#if spins}<Spinner size="xs" class="ml-auto" />{/if}</Button
          >{/each}
      </div>{:else if c.state === "empty"}<p
        class="m-0 text-xs text-muted-foreground"
      >
        {text("addNoAi")}
      </p>{/if}
    {#if failed === c.machine.id && error}<p
        class="m-0 text-xs text-destructive-text"
        role="alert"
      >
        {error}
      </p>{/if}
  </section>
{/snippet}

<!-- Both ways fill the same box: the title on top, what you do in the middle (it scrolls), the other way at the foot. -->
{#snippet add()}
  {@render close()}
  <div class="grid shrink-0 gap-1 pr-9">
    <DialogTitle>{text("connectAgent")}</DialogTitle>
    <DialogDescription
      >{text(
        step === "bring" ? "addPick" : phone ? "addPromptPhone" : "addPrompt",
      )}</DialogDescription
    >
  </div>
  <div
    data-agent-wizard-step={step}
    class="-mx-1 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-1 pb-1"
  >
    {#if step === "bring"}
      {#each onCards as c (c.machine.id)}{@render computer(c)}{/each}
      {#if !cards.length}<section
          data-agent-wizard-noapp
          class="grid gap-1 rounded-xl bg-muted px-3 py-2.5"
        >
          <h3 class="m-0 text-sm font-medium">{text("addNoComputer")}</h3>
          <p class="m-0 text-xs text-muted-foreground">
            {text("addNoComputerSub")}
            <a
              href="/download"
              target="_blank"
              rel="noopener noreferrer"
              class={LINK}>{text("wizDownload")}</a
            >
          </p>
        </section>{/if}
      {#if offCards.length > 1}<button
          type="button"
          data-agent-wizard-off
          aria-expanded={showOff}
          class="flex w-max shrink-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent px-1 py-0.5 font-sans text-xs text-muted-foreground hover:text-foreground"
          onclick={() => (showOff = !showOff)}
          ><Icon
            icon={showOff ? "chevron-down" : "chevron-right"}
            class="size-4"
          />{text("wizOffCount", { n: offCards.length })}</button
        >{/if}
      {#if showOff || offCards.length === 1}{#each offCards as c (c.machine.id)}{@render computer(
            c,
          )}{/each}{/if}
    {:else}
      <AgentTutorial {lang} {prompt} />
      <PromptLine
        {lang}
        {prompt}
        box
        bind:copied
        share={phone ? text("addSend") : ""}
      />
    {/if}
    {@render queuePanel?.()}
  </div>
  <div
    data-agent-wizard-foot
    class="flex min-h-7 shrink-0 items-center justify-between gap-3"
  >
    <!-- One button for both ways, so it keeps the focus. -->
    <button
      type="button"
      data-agent-way={step === "bring" ? "prompt" : "bring"}
      disabled={busy}
      class={LINK}
      onclick={() => {
        error = failed = "";
        step = step === "bring" ? "prompt" : "bring";
      }}>{text(step === "bring" ? "addUsePrompt" : "addUseComputers")}</button
    >{#if step === "prompt" && copied === "done"}<span
        role="status"
        class="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
        ><Spinner size="2xs" /><span class="truncate">{text("addWaiting")}</span
        ></span
      >{/if}
  </div>
{/snippet}

{#snippet editForm()}
  {@render close()}
  {#if editing}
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
              saved.profile === undefined ? "folderRunning" : "profileRunning",
            )}
          </p>
          <Button
            variant="outline"
            size="xs"
            disabled={busy}
            data-folder-restart
            onclick={() => void restart()}
            >{text(
              saved.profile === undefined ? "folderRestart" : "profileRestart",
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
        <Button type="button" variant="ghost" onclick={() => (open = false)}
          >{text("agentCancel")}</Button
        ><Button
          type="submit"
          disabled={busy || !name.trim()}
          data-agent-edit-save
          >{#if busy}<Spinner size="sm" />{/if}{text("agentRenameSave")}</Button
        >
      </div>
    </form>{/if}
{/snippet}

{#if phone}
  <Drawer bind:open>
    <DrawerContent
      side="bottom"
      closeLabel={text("close")}
      data-agent-wizard
      class="relative flex flex-col gap-4 overflow-y-auto px-5 pt-1 pb-4 font-sans text-foreground"
    >
      {#if step === "edit"}{@render editForm()}{:else}{@render add()}{/if}
    </DrawerContent>
  </Drawer>
{:else}
  <Dialog bind:open>
    <DialogContent
      data-agent-wizard
      closeLabel={text("close")}
      class={cn(
        "max-h-[calc(100dvh-2rem)] gap-4 overflow-y-auto font-sans text-foreground",
        // One size for both ways: the button that changes the way stays under the pointer.
        step !== "edit" && "flex h-118 flex-col md:max-w-md",
      )}
    >
      {#if step === "edit"}{@render editForm()}{:else}{@render add()}{/if}
    </DialogContent>
  </Dialog>
{/if}
