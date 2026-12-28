<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { onMount, onDestroy } from "svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
  import ImagePicker from "../../lib/components/ImagePicker.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Input from "../../lib/studio/Input.svelte";
  import Label from "../../lib/studio/Label.svelte";
  import Select from "../../lib/studio/Select.svelte";
  import SelectContent from "../../lib/studio/SelectContent.svelte";
  import SelectItem from "../../lib/studio/SelectItem.svelte";
  import SelectTrigger from "../../lib/studio/SelectTrigger.svelte";
  import SelectValue from "../../lib/studio/SelectValue.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Switch from "../../lib/studio/Switch.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { ORGS_PREVIEW } from "../orgs/flag";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import { homeText, homeIssue, type HomeLanguage } from "../home/copy";
  import { issueOf } from "../snackbar/errors";
  import { dmEntry, roomIcon, type RoomSummary } from "../home/model";
  import { roomIconPng } from "../rooms/images";
  import { archiveScopeOf } from "../../../shared/roomArchive";
  import SearchPalette from "./SearchPalette.svelte";
  import TintPicker from "./TintPicker.svelte";
  import { knownTint } from "./tints";
  import { createApplicationCopy } from "../application/copy";
  import type {
    NavigationDialogOwners,
    NavigationDialogIntent,
  } from "./presentation";
  import type { AppNavigationSession } from "./controller";
  let {
    controller,
    lang,
    presentation,
    fallback,
  }: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    presentation: NavigationDialogOwners;
    fallback(): HTMLElement | null;
  } = $props();
  const bindings = $derived(presentation.bindings);
  const openings = $derived(
    Object.values($bindings)
      .filter((intent): intent is NavigationDialogIntent => intent !== null)
      .sort((a, b) => a.revision - b.revision),
  );
  const current = (intent: NavigationDialogIntent) => presentation.owns(intent);
  const focusBack = (intent: NavigationDialogIntent) =>
    presentation.returnFocus(intent, fallback());
  const personal = $derived(controller.personal.state),
    draft = $derived(controller.personal.draft),
    nav = $derived(controller.state),
    mutations = $derived(controller.rooms.state),
    creator = $derived(controller.creator.state),
    orgs = $derived(controller.orgs);
  // "Organização" in "Nova sala": "none" = a room of no organization, as before. Back to none on each open.
  const NO_ORG = "none";
  let createOrg = $state(NO_ORG);
  const pickedOrg = $derived(createOrg === NO_ORG ? undefined : createOrg);
  const orgItems = $derived([
    { value: NO_ORG, label: homeText(lang, "roomOrgNone") },
    ...$orgs.list.map((org) => ({ value: org.id, label: org.name })),
  ]);
  // "Sala privada" (shared/privateRoom.ts): only when the room is made. Back to off on each open.
  let createPrivate = $state(false);
  $effect(() => {
    if (!$creator.open) {
      createOrg = NO_ORG;
      createPrivate = false;
    }
  });
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  const t = $derived(createApplicationCopy(lang));
  const renameIdentity = $derived($bindings.rename);
  const archiveRoom = $derived(
    $personal.me?.books.find((room) => room.id === $nav.archiveId),
  );
  // A room (not a DM or a group) is archived for everyone (shared/roomArchive.ts).
  const archiveForAll = $derived(
    !!archiveRoom && archiveScopeOf(archiveRoom) === "room",
  );
  const leaveRoom = $derived(
    $personal.me?.books.find((room) => room.id === $nav.leaveId),
  );
  const deleteRoom = $derived(
    $personal.me?.books.find((room) => room.id === $nav.deleteId),
  );
  const renameRoom = $derived(
    $personal.me?.books.find((room) => room.id === $nav.renameId),
  );
  let createInput = $state<HTMLTextAreaElement | null>(null),
    archiveCancel = $state<HTMLButtonElement | null>(null),
    leaveCancel = $state<HTMLButtonElement | null>(null),
    deleteCancel = $state<HTMLButtonElement | null>(null),
    renameInput = $state<HTMLInputElement | null>(null);
  let mounted = false,
    imageSequence = 0,
    imageBusy = $state(false),
    imageError = $state("");
  $effect(() => {
    void renameIdentity;
    imageSequence++;
    imageBusy = false;
    imageError = "";
  });
  onMount(() => {
    mounted = true;
  });
  onDestroy(() => {
    mounted = false;
    imageSequence++;
  });
  /** The room the rename dialog edits. */
  const dialogRoom = (intent: NavigationDialogIntent) =>
    intent.kind === "rename" ? $nav.renameId : null;
  async function upload(
    file: File,
    event: Event,
    intent: NavigationDialogIntent,
  ) {
    const input = event.currentTarget,
      id = dialogRoom(intent);
    if (
      !current(intent) ||
      !mounted ||
      !(input instanceof HTMLElement) ||
      !input.isConnected ||
      !id
    )
      return;
    const ticket = ++imageSequence,
      identity = $personal.identityRevision;
    imageBusy = true;
    imageError = "";
    try {
      const image = await roomIconPng(file);
      if (
        current(intent) &&
        mounted &&
        ticket === imageSequence &&
        identity === $personal.identityRevision &&
        input.isConnected &&
        dialogRoom(intent) === id
      )
        await controller.rooms.icon(id, image);
    } catch (error) {
      if (
        current(intent) &&
        mounted &&
        ticket === imageSequence &&
        identity === $personal.identityRevision
      )
        imageError = issueOf(error, "network");
    } finally {
      if (
        current(intent) &&
        mounted &&
        ticket === imageSequence &&
        identity === $personal.identityRevision
      )
        imageBusy = false;
    }
  }
</script>

<!-- The room's color in the edit dialog: a click applies it, like the icon (Gimenes #6163). -->
{#snippet tintField(room: RoomSummary)}
  {@const pending = !!$mutations.pending[`tint:${room.id}`]}
  <fieldset class="min-w-0 space-y-2 border-0 p-0" data-room-tints>
    <legend class="mb-1 p-0 text-sm font-medium">{t("Cor")}</legend>
    <TintPicker
      value={knownTint(room.tint)}
      {lang}
      disabled={pending}
      onpick={(tint) => void controller.rooms.tint(room.id, tint)}
    />
    {#if $mutations.issues[`tint:${room.id}`]}<p
        role="alert"
        class="break-words text-destructive-text"
      >
        {homeIssue(
          lang,
          $mutations.issues[`tint:${room.id}`]!,
          "Não deu para mudar a cor.",
        )}
      </p>{/if}
  </fieldset>
{/snippet}

<!-- The room's icon in the rename dialog: click or drop on it to change it, and remove. -->
{#snippet iconField(room: RoomSummary, intent: NavigationDialogIntent)}
  {@const pending = !!$mutations.pending[`icon:${room.id}`]}
  {@const inputId = `room-icon-${intent.kind}`}
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-3">
      <ImagePicker
        id={inputId}
        shape="square"
        label={text("icon")}
        dropLabel={text("dropImage")}
        accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon,.ico"
        busy={imageBusy || pending}
        onfile={(file, event) => upload(file, event, intent)}
        ><Avatar
          subject={{
            kind: "room",
            title: room.title ?? "",
            picture: roomIcon(room),
          }}
          size="lg"
        /></ImagePicker
      >{#if room.icon}<Button
          variant="ghost"
          size="sm"
          disabled={imageBusy || pending}
          onclick={(event) => {
            if (current(intent) && event.currentTarget.isConnected)
              controller.rooms.icon(room.id, null);
          }}>{text("removeIcon")}</Button
        >{/if}
    </div>
    {#if $mutations.issues[`icon:${room.id}`]}<p
        role="alert"
        class="break-words text-destructive-text"
      >
        {homeIssue(
          lang,
          $mutations.issues[`icon:${room.id}`]!,
          "Não deu para trocar o ícone.",
        )}
      </p>{/if}{#if imageError}<p
        role="alert"
        class="break-words text-destructive-text"
      >
        {homeIssue(lang, imageError, "Não deu para usar essa imagem.")}
      </p>{/if}
  </div>
{/snippet}

{#each openings as opening (opening.revision)}<Snapshot value={opening}
    >{#snippet children(intent)}
      {#if intent.kind === "search"}
        <SearchPalette
          search={controller.search}
          me={$personal.me}
          {lang}
          live={() => current(intent)}
          returnFocus={() => focusBack(intent)}
          {controller}
        />
      {:else if intent.kind === "create"}
        {#if $creator.binding}{#key $creator.binding}<Snapshot
              value={$creator.binding}
            >
              {#snippet children(binding)}
                <TitledDialog
                  open={$creator.open && !$creator.inline}
                  title={text("new")}
                  description={text("createHelp")}
                  closeLabel={text("close")}
                  onOpenChange={(open) => {
                    if (
                      !open &&
                      current(intent) &&
                      !$creator.inline &&
                      controller.creator.owns(binding)
                    )
                      controller.creator.close(binding);
                  }}
                  initialFocus={() => createInput}
                  returnFocus={() => focusBack(intent)}
                >
                  <form
                    class="space-y-3"
                    aria-busy={$creator.busy}
                    onsubmit={(event) => {
                      event.preventDefault();
                      if (
                        !current(intent) ||
                        !event.currentTarget.isConnected ||
                        $creator.inline ||
                        !controller.creator.owns(binding)
                      )
                        return;
                      void controller.creator.submit(
                        binding,
                        pickedOrg,
                        createPrivate,
                      );
                    }}
                  >
                    <Label for="new-room">{text("createLabel")}</Label><Textarea
                      bind:ref={createInput}
                      id="new-room"
                      rows={4}
                      placeholder={text("createPlaceholder")}
                      value={$draft.create}
                      disabled={$creator.busy}
                      oninput={(event) => {
                        if (
                          current(intent) &&
                          event.currentTarget.isConnected &&
                          !$creator.inline &&
                          controller.creator.owns(binding)
                        )
                          controller.creator.edit(
                            event.currentTarget.value,
                            binding,
                          );
                      }}
                      onkeydown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.shiftKey &&
                          !event.isComposing &&
                          !$creator.inline &&
                          current(intent) &&
                          event.currentTarget.isConnected &&
                          controller.creator.owns(binding)
                        ) {
                          event.preventDefault();
                          void controller.creator.submit(
                            binding,
                            pickedOrg,
                            createPrivate,
                          );
                        }
                      }}
                    />
                    <!-- One of your deco organizations, when you have one: the room belongs to it, private at first.
                      Only with ?preview=orgs (web/features/orgs/flag.ts). -->
                    {#if ORGS_PREVIEW && $orgs.list.length}<div
                        data-new-room-org
                        class="flex flex-col gap-1.5"
                      >
                        <Label for="new-room-org">{text("roomOrg")}</Label>
                        <Select items={orgItems} bind:value={createOrg}>
                          <SelectTrigger
                            id="new-room-org"
                            class="w-full"
                            disabled={$creator.busy}
                          >
                            <SelectValue placeholder={text("roomOrgNone")} />
                          </SelectTrigger>
                          <SelectContent class="font-sans">
                            {#each orgItems as item (item.value)}<SelectItem
                                value={item.value}
                                label={item.label}>{item.label}</SelectItem
                              >{/each}
                          </SelectContent>
                        </Select>
                        {#if pickedOrg}<p
                            class="m-0 text-xs text-muted-foreground"
                          >
                            {text("roomOrgHelp")}
                          </p>{/if}
                      </div>{/if}
                    <label
                      data-new-room-private={createPrivate ? "on" : "off"}
                      class="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border px-3 py-2.5"
                    >
                      <Icon
                        icon="lock-01"
                        size={16}
                        class="mt-0.5 shrink-0 text-muted-foreground"
                      />
                      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span class="font-medium">{text("privateRoom")}</span>
                        <span class="text-xs text-muted-foreground"
                          >{text("privateRoomHelp")}</span
                        >
                        {#if createPrivate}<span
                            data-new-room-private-note
                            class="text-xs text-muted-foreground"
                            >{text("privateRoomOn")}</span
                          >{/if}
                      </span>
                      <Switch
                        checked={createPrivate}
                        disabled={$creator.busy}
                        onCheckedChange={(on) => (createPrivate = on)}
                      />
                    </label>
                    <div class="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        onclick={(event) => {
                          if (
                            current(intent) &&
                            event.currentTarget.isConnected &&
                            controller.creator.owns(binding)
                          )
                            controller.creator.close(binding);
                        }}>{text("cancel")}</Button
                      ><Button
                        type="submit"
                        disabled={$creator.busy}
                        aria-busy={$creator.busy || undefined}
                        >{#if $creator.busy}<Spinner size="xs" />{/if}{text(
                          $creator.busy ? "creating" : "create",
                        )}</Button
                      >
                    </div>
                    {#if $creator.error}<p
                        role="alert"
                        class="break-words text-destructive-text"
                      >
                        {homeIssue(
                          lang,
                          $creator.error,
                          "Não deu para criar a sala.",
                        )}
                      </p>{/if}
                  </form>
                </TitledDialog>
              {/snippet}</Snapshot
            >{/key}{/if}
      {:else if intent.kind === "archive"}
        <TitledDialog
          open={!!archiveRoom}
          title={archiveRoom?.dm
            ? text("archiveDmTitle", {
                title: dmEntry($personal.me, archiveRoom.id)?.name ?? "",
              })
            : text("archiveTitle", { title: archiveRoom?.title ?? "" })}
          description={text(
            archiveRoom?.dm
              ? "archiveDmHelp"
              : archiveForAll
                ? "archiveRoomHelp"
                : "archiveHelp",
          )}
          closeLabel={text("close")}
          onOpenChange={(open) => {
            if (!open && current(intent)) controller.closeSettings();
          }}
          initialFocus={() => archiveCancel}
          returnFocus={() => focusBack(intent)}
        >
          {#if archiveRoom}{#if archiveForAll}<!-- A room is archived for everyone (shared/roomArchive.ts): what that changes, before the click. -->
              <ul
                data-room-archive-points
                class="m-0 list-disc space-y-1 pl-5 text-sm text-muted-foreground"
              >
                <li>{text("archiveRoomOut")}</li>
                <li>{text("archiveRoomAgents")}</li>
                <li>{text("archiveRoomStays")}</li>
                <li>{text("archiveRoomRestore")}</li>
              </ul>{/if}
            <div class="flex flex-wrap gap-2" data-room-archive>
              <Button
                bind:ref={archiveCancel}
                variant="outline"
                onclick={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    controller.closeSettings();
                }}>{text("cancel")}</Button
              ><Button
                variant="destructive"
                disabled={!!$mutations.pending[`archive:${archiveRoom.id}`]}
                aria-busy={!!$mutations.pending[`archive:${archiveRoom.id}`] ||
                  undefined}
                onclick={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    controller.confirmArchive();
                }}
                >{#if $mutations.pending[`archive:${archiveRoom.id}`]}<Spinner
                    size="xs"
                  />{/if}{text(
                  archiveForAll ? "archiveRoomAction" : "archiveAction",
                )}</Button
              >
            </div>
            {#if $mutations.issues[`archive:${archiveRoom.id}`]}<p
                role="alert"
                class="break-words text-destructive-text"
              >
                {homeIssue(
                  lang,
                  $mutations.issues[`archive:${archiveRoom.id}`]!,
                  "Não deu para arquivar a sala.",
                )}
              </p>{/if}{/if}
        </TitledDialog>
      {:else if intent.kind === "leave"}
        <TitledDialog
          open={!!leaveRoom}
          title={text("leaveTitle")}
          description={text("leaveHelp")}
          closeLabel={text("close")}
          onOpenChange={(open) => {
            if (!open && current(intent)) controller.closeSettings();
          }}
          initialFocus={() => leaveCancel}
          returnFocus={() => focusBack(intent)}
        >
          {#if leaveRoom}<div class="flex flex-wrap gap-2" data-room-leave>
              <Button
                bind:ref={leaveCancel}
                variant="outline"
                onclick={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    controller.closeSettings();
                }}>{text("cancel")}</Button
              ><Button
                variant="destructive"
                disabled={!!$mutations.pending[`leave:${leaveRoom.id}`]}
                aria-busy={!!$mutations.pending[`leave:${leaveRoom.id}`] ||
                  undefined}
                onclick={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    void controller.confirmLeave();
                }}
                >{#if $mutations.pending[`leave:${leaveRoom.id}`]}<Spinner
                    size="xs"
                  />{/if}{text("leaveAction")}</Button
              >
            </div>
            {#if $mutations.issues[`leave:${leaveRoom.id}`]}<p
                role="alert"
                class="break-words text-destructive-text"
              >
                {homeIssue(
                  lang,
                  $mutations.issues[`leave:${leaveRoom.id}`]!,
                  "Não deu para sair da sala.",
                )}
              </p>{/if}{/if}
        </TitledDialog>
      {:else if intent.kind === "delete"}
        <TitledDialog
          open={!!deleteRoom}
          title={text("deleteTitle", { title: deleteRoom?.title ?? "" })}
          description={text("deleteHelp")}
          closeLabel={text("close")}
          onOpenChange={(open) => {
            if (!open && current(intent)) controller.closeSettings();
          }}
          initialFocus={() => deleteCancel}
          returnFocus={() => focusBack(intent)}
        >
          {#if deleteRoom}<div class="flex flex-wrap gap-2" data-room-delete>
              <Button
                bind:ref={deleteCancel}
                variant="outline"
                onclick={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    controller.closeSettings();
                }}>{text("cancel")}</Button
              ><Button
                variant="destructive"
                disabled={!!$mutations.pending[`delete:${deleteRoom.id}`]}
                aria-busy={!!$mutations.pending[`delete:${deleteRoom.id}`] ||
                  undefined}
                onclick={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    void controller.confirmDelete();
                }}
                >{#if $mutations.pending[`delete:${deleteRoom.id}`]}<Spinner
                    size="xs"
                  />{/if}{text("deleteAction")}</Button
              >
            </div>
            {#if $mutations.issues[`delete:${deleteRoom.id}`]}<p
                role="alert"
                class="break-words text-destructive-text"
              >
                {homeIssue(
                  lang,
                  $mutations.issues[`delete:${deleteRoom.id}`]!,
                  "Não deu para apagar a sala.",
                )}
              </p>{/if}{/if}
        </TitledDialog>
      {:else if intent.kind === "rename"}
        <TitledDialog
          open={!!renameRoom}
          title={text("editRoom")}
          closeLabel={text("close")}
          onOpenChange={(open) => {
            if (!open && current(intent)) controller.closeSettings();
          }}
          initialFocus={() => renameInput}
          returnFocus={() => focusBack(intent)}
        >
          {#if renameRoom}<form
              class="space-y-3"
              onsubmit={(event) => {
                event.preventDefault();
                if (!current(intent) || !event.currentTarget.isConnected)
                  return;
                void controller.rename();
              }}
            >
              {@render iconField(renameRoom, intent)}
              {@render tintField(renameRoom)}
              <Label for="room-name">{text("name")}</Label><Input
                bind:ref={renameInput}
                id="room-name"
                required
                maxlength={120}
                value={$nav.renameDraft}
                oninput={(event) => {
                  if (current(intent) && event.currentTarget.isConnected)
                    controller.editRename(event.currentTarget.value);
                }}
                disabled={$nav.renameBusy ||
                  !!$mutations.pending[`rename:${renameRoom.id}`]}
              />
              <div class="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onclick={(event) => {
                    if (current(intent) && event.currentTarget.isConnected)
                      controller.closeSettings();
                  }}>{text("cancel")}</Button
                ><Button
                  type="submit"
                  disabled={$nav.renameBusy ||
                    !!$mutations.pending[`rename:${renameRoom.id}`]}
                  aria-busy={$nav.renameBusy ||
                    !!$mutations.pending[`rename:${renameRoom.id}`] ||
                    undefined}
                  >{#if $nav.renameBusy || $mutations.pending[`rename:${renameRoom.id}`]}<Spinner
                      size="xs"
                    />{/if}{text("save")}</Button
                >
              </div>
              {#if $mutations.issues[`rename:${renameRoom.id}`]}<p
                  role="alert"
                  class="break-words text-destructive-text"
                >
                  {homeIssue(
                    lang,
                    $mutations.issues[`rename:${renameRoom.id}`]!,
                    "Não deu para renomear a sala.",
                  )}
                </p>{/if}
            </form>{/if}
        </TitledDialog>
      {/if}{/snippet}</Snapshot
  >{/each}
