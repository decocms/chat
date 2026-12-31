<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Snapshot from "../../lib/components/Snapshot.svelte";
  import TitledDialog from "../../lib/components/TitledDialog.svelte";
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
  import { snackbar } from "../snackbar/store";
  import { dmEntry, roomIcon, type RoomSummary } from "../home/model";
  import RoomIconDialog from "../rooms/RoomIconDialog.svelte";
  import { hideIconHint } from "../rooms/iconIdeas";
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
  // The icon picked in "Nova sala" ("Escolher ícone · opcional"): it uploads once the room is made. Back to none on
  // each open.
  let createIcon = $state<{ image: Blob; url: string } | null>(null),
    createIconOpen = $state(false),
    createIconButton = $state<HTMLButtonElement | null>(null);
  const setCreateIcon = (next: typeof createIcon) => {
    if (createIcon) URL.revokeObjectURL(createIcon.url);
    createIcon = next;
  };
  $effect(() => {
    if (!$creator.open) {
      createOrg = NO_ORG;
      createPrivate = false;
      createIconOpen = false;
      setCreateIcon(null);
    }
  });
  /** Right after "Nova sala" made the room: its picked icon goes up (the same upload as "Ícone da sala"), and the
   *  banner of the new room does not show. A failure leaves the room without icon and says so. */
  const madeWith = (image: Blob | null) =>
    image
      ? (id: string) => {
          const email = personal.current.me?.email;
          if (email) {
            try {
              hideIconHint(globalThis.localStorage, email, id);
            } catch {
              /* Blocked site data: the banner may show once. */
            }
          }
          void controller.personal.api.icon(id, image).then(
            () => controller.personal.invalidate(),
            () =>
              snackbar.notice(
                t("A sala foi criada sem ícone. Escolha um em Editar sala."),
                8_000,
                undefined,
                { tone: "failed" },
              ),
          );
        }
      : undefined;
  const text = (
    key: Parameters<typeof homeText>[1],
    vars?: Record<string, string | number>,
  ) => homeText(lang, key, vars);
  const t = $derived(createApplicationCopy(lang));
  const archiveRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.archiveId),
  );
  // A room (not a DM or a group) is archived for everyone (shared/roomArchive.ts).
  const archiveForAll = $derived(
    !!archiveRoom && archiveScopeOf(archiveRoom) === "room",
  );
  const leaveRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.leaveId),
  );
  const deleteRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.deleteId),
  );
  const renameRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.renameId),
  );
  let createInput = $state<HTMLTextAreaElement | null>(null),
    archiveCancel = $state<HTMLButtonElement | null>(null),
    leaveCancel = $state<HTMLButtonElement | null>(null),
    deleteCancel = $state<HTMLButtonElement | null>(null),
    renameInput = $state<HTMLInputElement | null>(null);
  const iconRoom = $derived(
    personal.current.me?.books.find((room) => room.id === $nav.iconId),
  );
  // "Criar com o seu agent": the request on its way, and why it did not go.
  let asking = $state(false),
    askIssue = $state("");
  $effect(() => {
    void $nav.iconId;
    asking = false;
    askIssue = "";
  });
  async function askAgent(intent: NavigationDialogIntent, id: string) {
    if (asking || !current(intent)) return;
    asking = true;
    askIssue = "";
    const result = await controller.askAgentIcon(id, lang);
    if (!current(intent) || $nav.iconId !== id) return;
    asking = false;
    if (result === "sent") {
      snackbar.notice(t("Pedido enviado ao seu agent"));
      controller.closeIcon();
    } else
      askIssue =
        result === "off"
          ? t("Seu agent não está ligado nesta sala. Ligue e tente de novo.")
          : t("Não deu para mandar o pedido ao seu agent.");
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

<!-- The room's icon in the edit dialog: "Trocar ícone" opens "Ícone da sala" over it (mock 4). -->
{#snippet iconField(room: RoomSummary)}
  <div data-room-icon-field class="flex min-w-0 items-center gap-3">
    <Avatar
      subject={{
        kind: "room",
        title: room.title ?? "",
        picture: roomIcon(room),
      }}
      size="lg"
    />
    <div class="min-w-0 flex-1">
      <p class="m-0 text-sm font-medium">{t("Ícone")}</p>
      <p class="m-0 text-xs text-muted-foreground">
        {room.icon
          ? t("Todos da sala veem este ícone")
          : t("Sem ícone por enquanto")}
      </p>
    </div>
    <Button
      data-room-icon-open
      variant="outline"
      size="sm"
      onclick={(event) => {
        if (event.currentTarget.isConnected) controller.askIcon(room.id);
      }}
      ><Icon icon="image-01" />{room.icon
        ? t("Trocar ícone")
        : t("Escolher ícone")}</Button
    >
  </div>
{/snippet}

{#each openings as opening (opening.revision)}<Snapshot value={opening}
    >{#snippet children(intent)}
      {#if intent.kind === "search"}
        <SearchPalette
          search={controller.search}
          me={personal.current.me}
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
                        madeWith(createIcon?.image ?? null),
                      );
                    }}
                  >
                    <Label for="new-room">{text("createLabel")}</Label><Textarea
                      bind:ref={createInput}
                      id="new-room"
                      rows={4}
                      placeholder={text("createPlaceholder")}
                      value={draft.current.create}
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
                            madeWith(createIcon?.image ?? null),
                          );
                        }
                      }}
                    />
                    <!-- "Escolher ícone · opcional" (mock 4): one low row; it opens "Ícone da sala" with no room yet. -->
                    <button
                      bind:this={createIconButton}
                      type="button"
                      data-new-room-icon={createIcon ? "picked" : "empty"}
                      disabled={$creator.busy}
                      class="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent p-1 text-left text-sm text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                      onclick={() => (createIconOpen = true)}
                      >{#if createIcon}<Avatar
                          subject={{
                            kind: "room",
                            title: draft.current.create,
                            picture: createIcon.url,
                          }}
                          size="sm"
                        />{:else}<span
                          class="grid size-8 shrink-0 place-items-center rounded-[0.625rem] border border-dashed border-muted-foreground text-muted-foreground"
                          ><Icon icon="image-01" size={16} /></span
                        >{/if}<span class="min-w-0 truncate"
                        >{createIcon
                          ? t("Trocar ícone")
                          : t("Escolher ícone")}{#if !createIcon}<span
                            class="text-muted-foreground"
                            >{` · ${t("opcional")}`}</span
                          >{/if}</span
                      ></button
                    >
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
                <RoomIconDialog
                  open={createIconOpen && $creator.open}
                  {lang}
                  draft
                  title={draft.current.create
                    .trim()
                    .split("\n")[0]
                    ?.slice(0, 120) ?? ""}
                  icon={createIcon?.url ?? null}
                  onsave={(image) => {
                    if (!controller.creator.owns(binding)) return false;
                    setCreateIcon({ image, url: URL.createObjectURL(image) });
                    return true;
                  }}
                  onclose={() => (createIconOpen = false)}
                  returnFocus={() => createIconButton}
                />
              {/snippet}</Snapshot
            >{/key}{/if}
      {:else if intent.kind === "archive"}
        <TitledDialog
          open={!!archiveRoom}
          title={archiveRoom?.dm
            ? text("archiveDmTitle", {
                title: dmEntry(personal.current.me, archiveRoom.id)?.name ?? "",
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
      {:else if intent.kind === "icon"}
        {#if iconRoom}{@const room = iconRoom}{@const iconIssue =
            $mutations.issues[`icon:${room.id}`]}<RoomIconDialog
            open
            {lang}
            title={room.title ?? ""}
            tint={room.tint}
            icon={roomIcon(room)}
            agent={room.agent_on === 1 ? "on" : "off"}
            agentBusy={asking || !!$mutations.pending[`agent:${room.id}`]}
            agentMissing={!!$mutations.issues[`agent:${room.id}`]}
            saving={!!$mutations.pending[`icon:${room.id}`]}
            issue={askIssue ||
              (iconIssue
                ? homeIssue(lang, iconIssue, "Não deu para trocar o ícone.")
                : "")}
            onagent={() => void askAgent(intent, room.id)}
            onagenton={() => {
              if (current(intent)) void controller.rooms.agentOn(room.id);
            }}
            onsave={async (image) =>
              current(intent) &&
              !!(await controller.rooms.icon(room.id, image))}
            onremove={() => {
              if (current(intent)) void controller.rooms.icon(room.id, null);
            }}
            onclose={() => {
              if (current(intent)) controller.closeIcon();
            }}
            returnFocus={() => focusBack(intent)}
          />{/if}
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
              {@render iconField(renameRoom)}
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
