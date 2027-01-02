<script lang="ts">
  import TitledDialog from "../../../lib/components/TitledDialog.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import { confirmIssue, confirmWords, type ConfirmKind } from "./roomConfirm";
  /** Before you archive, leave or delete a room: what it changes, Cancelar (with the focus) and the action. */
  const props: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    kind: ConfirmKind;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
    returnFocus: () => HTMLElement | null;
  } = $props();
  const {
    personal: { state: personal },
    rooms: { state: mutations },
    state: nav,
  } = $derived(props.controller);
  const room = $derived(
    personal.current.me?.books.find(
      (room) => room.id === nav.current[`${props.kind}Id`],
    ),
  );
  const words = $derived(
    confirmWords(props.kind, room, personal.current.me, props.lang),
  );
  const key = () => `${props.kind}:${room?.id}`;
  const pending = () => !!mutations.current.pending[key()];
  const issue = () => mutations.current.issues[key()];
  let cancelButton = $state.raw<HTMLButtonElement | null>(null);
  const closed = (open: boolean) => {
    if (!open && props.live()) props.controller.closeSettings();
  };
  const cancel = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) closed(false);
  };
  const confirm = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (!props.live() || !event.currentTarget.isConnected) return;
    if (props.kind === "archive") props.controller.confirmArchive();
    else if (props.kind === "leave") void props.controller.confirmLeave();
    else void props.controller.confirmDelete();
  };
</script>

<TitledDialog
  open={!!room}
  title={words.title}
  description={words.help}
  closeLabel={homeText(props.lang, "close")}
  onOpenChange={closed}
  initialFocus={() => cancelButton}
  returnFocus={props.returnFocus}
>
  {#if room}{#if words.forAll}<!-- A room is archived for everyone (shared/roomArchive.ts): what that changes, before the click. -->
      <ul
        data-room-archive-points
        class="m-0 list-disc space-y-1 pl-5 text-sm text-muted-foreground"
      >
        <li>{homeText(props.lang, "archiveRoomOut")}</li>
        <li>{homeText(props.lang, "archiveRoomAgents")}</li>
        <li>{homeText(props.lang, "archiveRoomStays")}</li>
        <li>{homeText(props.lang, "archiveRoomRestore")}</li>
      </ul>{/if}
    <div
      class="flex flex-wrap gap-2"
      data-room-archive={props.kind === "archive" ? "" : undefined}
      data-room-leave={props.kind === "leave" ? "" : undefined}
      data-room-delete={props.kind === "delete" ? "" : undefined}
    >
      <Button bind:ref={cancelButton} variant="outline" onclick={cancel}
        >{homeText(props.lang, "cancel")}</Button
      ><Button
        variant="destructive"
        disabled={pending()}
        aria-busy={pending() || undefined}
        onclick={confirm}
        >{#if pending()}<Spinner size="xs" />{/if}{words.action}</Button
      >
    </div>
    {#if issue()}<p role="alert" class="break-words text-destructive-text">
        {confirmIssue(props.kind, issue() ?? "", props.lang)}
      </p>{/if}{/if}
</TitledDialog>
