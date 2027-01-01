<script lang="ts">
  import TitledDialog from "../../../lib/components/TitledDialog.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import Textarea from "../../../lib/studio/Textarea.svelte";
  import { homeIssue, homeText, type HomeLanguage } from "../../home/copy";
  import type { NewRoomBinding } from "../../home/session";
  import { ORGS_PREVIEW } from "../../orgs/flag";
  import RoomIconDialog from "../../rooms/RoomIconDialog.svelte";
  import type { AppNavigationSession } from "../controller";
  import { createNewRoom } from "./newRoom.svelte";
  import NewRoomIcon from "./NewRoomIcon.svelte";
  import NewRoomOrg from "./NewRoomOrg.svelte";
  import NewRoomPrivate from "./NewRoomPrivate.svelte";
  /** "Nova sala": what the room is for, its icon, its organization, and if it is private. */
  const props: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    /** This opening of the dialog, for the room session. */
    binding: NewRoomBinding;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
    returnFocus: () => HTMLElement | null;
  } = $props();
  const {
    creator: { state: creator },
    personal: { draft },
    orgs,
  } = $derived(props.controller);
  const { open, inline, busy, error } = $derived(creator.current);
  const { create: words } = $derived(draft.current);
  const room = createNewRoom(() => ({
    controller: props.controller,
    lang: props.lang,
    binding: props.binding,
    live: props.live,
    inline,
  }));
  let field = $state.raw<HTMLTextAreaElement | null>(null),
    iconButton = $state.raw<HTMLButtonElement | null>(null),
    pickingIcon = $state(false);
  const closed = (next: boolean) => {
    if (!next) room.close();
  };
  const cancel = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) room.cancel();
  };
  const write = (event: Event & { currentTarget: HTMLTextAreaElement }) => {
    if (event.currentTarget.isConnected) room.write(event.currentTarget.value);
  };
  const create = (event: SubmitEvent & { currentTarget: HTMLElement }) => {
    event.preventDefault();
    if (event.currentTarget.isConnected && room.owned()) room.create();
  };
  const createOnEnter = (
    event: KeyboardEvent & { currentTarget: HTMLElement },
  ) => {
    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.isComposing ||
      !event.currentTarget.isConnected ||
      !room.owned()
    )
      return;
    event.preventDefault();
    room.create();
  };
  const pickIcon = () => {
    pickingIcon = true;
  };
  const iconPicked = () => {
    pickingIcon = false;
  };
  const title = (text: string) => text.trim().split("\n")[0]?.slice(0, 120);
</script>

<TitledDialog
  open={open && !inline}
  title={homeText(props.lang, "new")}
  description={homeText(props.lang, "createHelp")}
  closeLabel={homeText(props.lang, "close")}
  onOpenChange={closed}
  initialFocus={() => field}
  returnFocus={props.returnFocus}
>
  <form class="space-y-3" aria-busy={busy} onsubmit={create}>
    <Label for="new-room">{homeText(props.lang, "createLabel")}</Label><Textarea
      bind:ref={field}
      id="new-room"
      rows={4}
      placeholder={homeText(props.lang, "createPlaceholder")}
      value={words}
      disabled={busy}
      oninput={write}
      onkeydown={createOnEnter}
    />
    <NewRoomIcon
      bind:ref={iconButton}
      url={room.iconUrl}
      title={words}
      disabled={busy}
      lang={props.lang}
      onpick={pickIcon}
    />
    <!-- One of your deco organizations, when you have one: the room belongs to it, private at first.
      Only with ?preview=orgs (web/features/orgs/flag.ts). -->
    {#if ORGS_PREVIEW && orgs.current.list.length}<NewRoomOrg
        bind:org={room.org}
        orgs={orgs.current.list}
        disabled={busy}
        lang={props.lang}
      />{/if}
    <NewRoomPrivate
      bind:on={room.isPrivate}
      disabled={busy}
      lang={props.lang}
    />
    <div class="flex flex-wrap gap-2">
      <Button variant="outline" onclick={cancel}
        >{homeText(props.lang, "cancel")}</Button
      ><Button type="submit" disabled={busy} aria-busy={busy || undefined}
        >{#if busy}<Spinner size="xs" />{/if}{homeText(
          props.lang,
          busy ? "creating" : "create",
        )}</Button
      >
    </div>
    {#if error}<p role="alert" class="break-words text-destructive-text">
        {homeIssue(props.lang, error, "Não deu para criar a sala.")}
      </p>{/if}
  </form>
</TitledDialog>
<RoomIconDialog
  open={pickingIcon && open}
  lang={props.lang}
  draft
  title={title(words) ?? ""}
  icon={room.iconUrl}
  onsave={room.keepIcon}
  onclose={iconPicked}
  returnFocus={() => iconButton}
/>
