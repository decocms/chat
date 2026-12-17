<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import Icon from "../../lib/studio/Icon.svelte";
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
  import { connectPrompt, takenNames } from "./model";
  import { roomAgentText, type RoomAgentCopyKey } from "./roomCopy";
  import AgentLogo from "./AgentLogo.svelte";
  import AgentFolderField from "./AgentFolderField.svelte";
  import { avatarProblem } from "../hooks/api";
  import { agentAvatarUrl } from "../../../shared/avatar";
  import {
    folderPrefill,
    onThisComputer,
    runnerPath,
    runnerStateOf,
    type FolderError,
  } from "./runner";
  import { KIND_NAME, machineLabel, wizardCards } from "./wizard";
  /**
   * "Adicionar agent" (Gimenes, approved mockup v3): a dialog in two steps (a bottom drawer on a phone).
   * 1. One card per computer with the agents installed on it; a click on one picks the agent and the computer. An
   *    offline computer, or one with no agent, is disabled and goes to the end. "Outras formas de conectar" opens the
   *    other ways (another computer, a session, the cloud) in the same dialog.
   * 2. The name, filled with the next free one. Adicionar adds the agent (owner.addAgent), on in this room. On the
   *    computer whose runner answers here (GET /where), also its repo folder: the current one, or the first suggestion
   *    when the current one has no repo. A changed folder is saved on the runner first (POST /folder).
   * With `edit` (an agent id: the pencil of any agent of yours, AgentRows), one step to edit that agent: its picture
   * and its name, and, when it runs on this computer, the room's repo folder here, filled with the current one. Save
   * saves a changed folder (POST /folder), then a changed name. When the runner's agent runs in another folder, the
   * dialog stays open with "Religar nessa pasta" (POST /folder with restart). An agent opened by hand in a terminal has
   * no restart: the runner did not open it, so a hint says the folder is for the agents the runner opens here.
   * Opening the dialog reads this computer's runner (owner.askRunner): that request is what makes the browser ask for
   * the local network permission, so the folder can show.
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
    start = null,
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
    /** Open at step 2 with this agent and name, and the server's refusal of it (the one-click "Ligar" of AgentFoot
     *  got a 409 or a 400: the person changes the name here). */
    start?: {
      machine: string;
      kind: AgentKind;
      name: string;
      status: number;
    } | null;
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

  type Step = "pick" | "name" | "other" | "edit" | "added";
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
    folder = $state(""),
    folderError = $state<FolderError | null>(null),
    /** Edit: the folder was saved while the agent runs in another one (POST /folder `running`). */
    running = $state(false),
    savedFolder = "",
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
  const version = $derived(
    picked?.agents.find((a) => a.kind === kind)?.version ?? "",
  );
  /** Every name of yours here, so the suggestion is free (the same rule as before: kind, kind-2, …). */
  const taken = $derived(takenNames(data, owner.account));
  /** The agent being edited, as the room's list has it now (a new picture or name shows at once). */
  const editing = $derived(
    edit ? ((data.mine ?? []).find((p) => p.id === edit) ?? null) : null,
  );
  /** Edit: an agent that a session opened by hand runs (not the runner): it has no "Religar nessa pasta". */
  const hand = $derived(step === "edit" && !!editing && !editing.managed);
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
        folderError = null;
        running = false;
        if (editing) {
          machine = editing.machine ?? "";
          kind = editing.kind;
          name = editing.name;
          folder = runnerPath(get(runner).where);
          filled = !!folder;
          step = "edit";
          ask(editing.machine);
        } else if (start) {
          choose(start.machine, start.kind);
          name = start.name;
          error = errorText(start.status);
        } else step = "pick";
      });
  });
  // The runner answered after the dialog opened (the browser asked first): fill the folder once.
  $effect(() => {
    const where = $runner.where;
    if (!open || !local || filled || (step !== "edit" && step !== "name"))
      return;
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
    if ((step === "name" || step === "edit") && nameField) {
      nameField.focus();
      nameField.select();
    }
  });
  function choose(m: string, k: AgentKind) {
    machine = m;
    kind = k;
    name = freeName(k, taken);
    error = "";
    folder = folderPrefill(get(runner).where);
    filled = !!folder;
    folderError = null;
    step = "name";
    ask(m);
  }
  const errorText = (status: number) =>
    status === 409
      ? text("agentNameTaken")
      : status === 400
        ? text("agentNameBad")
        : text("agentFailed");
  async function add() {
    const wanted = name.trim().replace(/^@/, "");
    if (!machine || !wanted || busy) return;
    busy = true;
    error = "";
    folderError = null;
    // A changed folder first, so the runner opens the new agent in it.
    const where = get(runner).where;
    const path = folder.trim();
    if (local && path && path !== runnerPath(where)) {
      const saved = await owner.runner.saveFolder(owner.roomId, path);
      if (!active) return;
      if (!saved.ok) {
        busy = false;
        folderError = saved.error;
        return;
      }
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
  /** Edit: a changed folder first (a refusal stops here, nothing renamed), then a changed name. */
  async function save() {
    const wanted = name.trim().replace(/^@/, "");
    if (!editing || !wanted || busy) return;
    busy = true;
    error = "";
    folderError = null;
    const path = folder.trim();
    if (local && path && path !== runnerPath(get(runner).where)) {
      const saved = await owner.runner.saveFolder(owner.roomId, path);
      if (!active) return;
      if (!saved.ok) {
        busy = false;
        folderError = saved.error;
        return;
      }
      savedFolder = saved.folder;
      // The runner restarts only an agent it opened: one opened by hand stays in its terminal.
      running = saved.running && !hand;
      folder = runnerPath(get(runner).where, saved.folder);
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
    // It runs in another folder: the dialog stays, with "Religar nessa pasta".
    if (!running) open = false;
  }
  /** "Religar nessa pasta": the runner reopens the room's agent in the saved folder. */
  async function restart() {
    if (busy || !savedFolder) return;
    busy = true;
    folderError = null;
    const result = await owner.runner.saveFolder(
      owner.roomId,
      savedFolder,
      true,
    );
    if (!active) return;
    busy = false;
    if (!result.ok) {
      folderError = result.error;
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
  const install = $derived(`curl -fsSL ${origin}/setup.sh | sh`);
  const prompt = $derived(connectPrompt(origin, owner.roomId));
  const cloud = $derived(settingsHref("cloud", owner.roomId));
  onDestroy(() => {
    active = false;
    clearTimeout(timer);
  });
  const CARD = "rounded-2xl bg-card shadow-edge";
</script>

{#snippet top()}
  <div class="flex min-h-7 items-center gap-2 pr-9">
    {#if step === "name" || step === "other"}<IconButton
        variant="ghost"
        size="icon-sm"
        label={text("wizBack")}
        data-agent-wizard-back
        class="-ml-1.5 rounded-full text-muted-foreground"
        onclick={() => {
          error = "";
          step = "pick";
        }}><Icon icon="chevron-left" /></IconButton
      >{/if}
    {#if step === "pick" || step === "name"}
      {@const n = step === "pick" ? 1 : 2}
      <div
        data-agent-wizard-step={n}
        class="flex items-center gap-1.5 text-xs text-muted-foreground"
      >
        {#each [1, 2] as i (i)}<span
            class={cn(
              "h-1 w-5.5 rounded-full transition-colors duration-200",
              i <= n ? "bg-foreground" : "bg-foreground/12",
            )}
          ></span>{/each}<span class="ml-1">{text("wizStep", { n })}</span>
      </div>
    {/if}
    {#if phone}<IconButton
        variant="ghost"
        size="icon-sm"
        label={text("close")}
        class="absolute top-4 right-4 rounded-full text-muted-foreground"
        onclick={() => (open = false)}><Icon icon="x" /></IconButton
      >{/if}
  </div>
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

{#snippet way(
  icon: "app-laptop" | "copy-01" | "cloud-01",
  title: string,
  hint: string,
  body: string,
  setup: string,
  action: import("svelte").Snippet,
)}
  <div
    data-agent-setup={setup}
    class={cn(
      CARD,
      "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 p-3.5",
    )}
  >
    <span
      class="row-span-3 flex size-9 items-center justify-center rounded-[0.625rem] bg-muted"
      ><Icon {icon} class="size-4.5" /></span
    >
    <h3 class="m-0 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
      {title}<small class="text-xs font-normal text-muted-foreground"
        >{hint}</small
      >
    </h3>
    <p class="m-0 text-xs text-muted-foreground">{body}</p>
    <div class="min-w-0">{@render action()}</div>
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
  </div>{/snippet}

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

{#snippet body()}
  {#if step !== "edit" || phone}{@render top()}{/if}
  {#key step}
    <div
      class="grid animate-step-in grid-cols-[minmax(0,1fr)] gap-4 motion-reduce:animate-none"
    >
      {#if step === "pick"}
        <div class="grid gap-1.5">
          <DialogTitle>{text("agentAdd")}</DialogTitle>
          <DialogDescription>{text("wizPickDesc")}</DialogDescription>
        </div>
        <div data-agent-wizard-machines class="grid gap-2.5">
          {#if !cards.length}<p
              class="m-0 rounded-xl bg-muted px-3 py-2.5 text-xs text-muted-foreground"
            >
              {text("agentNoMachine")}
            </p>{/if}
          {#each cards as c (c.machine.id)}
            {@const off = c.state !== "ready"}
            <div
              data-agent-wizard-machine={c.machine.id}
              data-agent-wizard-machine-state={c.state}
              aria-disabled={off ? "true" : undefined}
              class={cn(
                "grid gap-0.5 rounded-2xl p-1.5",
                off ? "shadow-hairline" : "bg-card shadow-edge",
              )}
            >
              <div class="flex min-w-0 items-center gap-2.5 px-2 pt-1 pb-0.5">
                <span
                  class={cn(
                    "relative flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted",
                    off && "opacity-55",
                  )}
                  ><Icon icon="app-laptop" class="size-4" /><span
                    class={cn(
                      "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-card",
                      c.machine.online ? "bg-brand" : "bg-muted-foreground",
                    )}
                  ></span></span
                ><span class="flex min-w-0 flex-1 items-baseline gap-2"
                  ><b
                    class={cn(
                      "truncate text-sm font-semibold",
                      off && "opacity-55",
                    )}>{label(c.machine.name)}</b
                  ><small class="shrink-0 text-xs text-muted-foreground"
                    >{c.machine.online
                      ? text("footOnline")
                      : c.machine.seen_at
                        ? text("wizSeen", { ago: ago(c.machine.seen_at) })
                        : ""}</small
                  ></span
                >{#if c.state === "offline"}<span
                    class="shrink-0 rounded-full bg-muted px-2 py-px text-[0.6875rem] font-medium text-muted-foreground"
                    >{text("agentOffline")}</span
                  >{/if}
              </div>
              {#if c.state === "offline"}
                {@const have = c.agents.filter((a) => a.version !== null)}
                <p
                  class="mx-2 mb-1 rounded-[0.625rem] bg-muted px-2.5 py-2 text-xs text-muted-foreground"
                >
                  {have.length && !c.oldApp
                    ? `${have
                        .map(
                          (a) =>
                            `${KIND_NAME[a.kind]}${a.version ? ` v${a.version}` : ""}`,
                        )
                        .join(" · ")}. `
                    : ""}{text("wizOfflineBody")}
                </p>
              {:else if c.state === "empty"}
                <p
                  class="mx-2 mb-1 grid gap-0.5 rounded-[0.625rem] bg-muted px-2.5 py-2 text-xs text-muted-foreground"
                >
                  <b class="text-[0.8125rem] font-medium text-foreground"
                    >{text("wizEmpty")}</b
                  >{text("wizEmptyHint")}
                </p>
              {:else}
                {#each c.agents as a (a.kind)}<button
                    type="button"
                    disabled={!a.ok}
                    data-agent-wizard-kind={a.kind}
                    class="flex min-h-9.5 w-full cursor-pointer items-center gap-2.5 rounded-[0.5625rem] border-0 bg-transparent px-2 py-1.5 text-left font-sans text-sm text-foreground enabled:hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:text-muted-foreground"
                    onclick={() => choose(c.machine.id, a.kind)}
                    ><AgentLogo kind={a.kind} size="sm" dim={!a.ok} /><span
                      class="min-w-0 flex-1 truncate">{KIND_NAME[a.kind]}</span
                    ><span class="shrink-0 text-xs text-muted-foreground"
                      >{a.version === null
                        ? text("agentMissing")
                        : a.version
                          ? `v${a.version}`
                          : ""}</span
                    ><Icon
                      icon="chevron-right"
                      class={cn(
                        "size-4 shrink-0 text-muted-foreground",
                        !a.ok && "invisible",
                      )}
                    /></button
                  >{/each}
                {#if c.oldApp}<p
                    class="m-0 px-2 pb-1 text-xs text-muted-foreground"
                  >
                    {text("agentOldApp")}
                  </p>{/if}
              {/if}
            </div>
          {/each}
        </div>
        <button
          type="button"
          data-agent-more
          class="flex w-full cursor-pointer items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-muted-foreground/45 bg-transparent px-3.5 py-3 text-left font-sans text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          onclick={() => (step = "other")}
          ><span
            class="flex size-9 shrink-0 items-center justify-center text-muted-foreground"
            ><Icon icon="plus" class="size-4" /></span
          ><span class="grid min-w-0 flex-1"
            ><span class="truncate text-sm font-medium"
              >{text("agentOther")}</span
            ><span class="truncate text-xs text-muted-foreground"
              >{text("wizOtherSub")}</span
            ></span
          ><Icon
            icon="chevron-right"
            class="size-4 shrink-0 text-muted-foreground"
          /></button
        >
        <div class="flex justify-end">
          <Button variant="ghost" onclick={() => (open = false)}
            >{text("agentCancel")}</Button
          >
        </div>
      {:else if step === "name"}
        <form
          data-agent-add
          class="grid gap-4"
          onsubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <div class="grid gap-1.5">
            <DialogTitle>{text("wizNameTitle")}</DialogTitle>
            <DialogDescription>{text("wizNameDesc")}</DialogDescription>
          </div>
          {@render pickedChip()}
          <label class="grid gap-1.5">
            <span class="px-0.5 text-xs font-medium text-muted-foreground"
              >{text("agentName")}</span
            ><span class="relative block"
              ><span
                aria-hidden="true"
                class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground"
                >@</span
              ><Input
                bind:value={name}
                bind:ref={nameField}
                autocomplete="off"
                spellcheck={false}
                data-agent-add-name
                aria-invalid={error ? "true" : undefined}
                class="pl-7"
              /></span
            >
            <span class="px-0.5 text-xs text-muted-foreground"
              >{text("agentNameBad")}</span
            >
          </label>
          {#if local}{@render folderField()}{/if}
          {#if error}<p
              class="m-0 px-0.5 text-xs text-destructive"
              role="alert"
            >
              {error}
            </p>{/if}
          <div class="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onclick={() => {
                error = "";
                step = "pick";
              }}>{text("wizBack")}</Button
            ><Button
              type="submit"
              disabled={busy || !name.trim()}
              data-agent-add-save
              >{#if busy}<Spinner size="sm" />{/if}{text("agentSave")}</Button
            >
          </div>
        </form>
      {:else if step === "added"}
        {@const take = `deco-chat listen --take @${addedName} --room ${owner.roomId}`}
        <div data-agent-added={addedName} class="grid gap-4">
          <div class="grid gap-1.5">
            <DialogTitle
              >{text("wizAddedTitle", { name: addedName })}</DialogTitle
            >
            <DialogDescription
              >{text("wizAddedWhere", {
                machine: label(picked?.machine.name ?? text("computer")),
              })}</DialogDescription
            >
          </div>
          <p
            data-agent-added-mac
            class="m-0 rounded-[0.625rem] bg-muted px-2.5 py-2 text-xs text-muted-foreground"
          >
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
          <div class="flex justify-end">
            <Button data-agent-added-done onclick={() => (open = false)}
              >{text("wizAddedDone")}</Button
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
                  {text("folderRunning")}
                </p>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busy}
                  data-folder-restart
                  onclick={() => void restart()}>{text("folderRestart")}</Button
                >
              </div>{/if}
            {#if error}<p
                class="m-0 px-0.5 text-xs text-destructive"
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
      {:else}
        <div class="grid gap-1.5">
          <DialogTitle>{text("agentOther")}</DialogTitle>
          <DialogDescription>{text("wizOtherDesc")}</DialogDescription>
        </div>
        <div data-agent-add class="grid gap-2.5">
          {#snippet computerAction()}{#if data.claude_on}{@render cmd(
                "setup",
                install,
                text("footCopySetup"),
              )}{:else}<Button
                size="sm"
                class="mt-1.5"
                onclick={() => owner.current() && void owner.toggle()}
                >{text("footTurnOn")}</Button
              >{/if}{/snippet}
          {#snippet sessionAction()}{@render cmd(
              "prompt",
              prompt,
              text("footCopyPrompt"),
            )}{/snippet}
          {#snippet cloudAction()}<Button size="sm" href={cloud} class="mt-1.5"
              >{text("footSetUp")}</Button
            >{/snippet}
          {@render way(
            "app-laptop",
            text("computer"),
            text("optComputerSub"),
            text("wizComputerBody"),
            "computer",
            computerAction,
          )}
          {@render way(
            "copy-01",
            L("Sessão", "Session"),
            text("optSessionSub"),
            text("wizSessionBody"),
            "once",
            sessionAction,
          )}
          {@render way(
            "cloud-01",
            L("Nuvem", "Cloud"),
            text("optCloudSub"),
            text("wizCloudBody"),
            "sandbox",
            cloudAction,
          )}
        </div>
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
