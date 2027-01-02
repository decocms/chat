<script lang="ts">
  import TitledDialog from "../../../lib/components/TitledDialog.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Input from "../../../lib/studio/Input.svelte";
  import Label from "../../../lib/studio/Label.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import { homeIssue, homeText, type HomeLanguage } from "../../home/copy";
  import type { AppNavigationSession } from "../controller";
  import RoomIconField from "./RoomIconField.svelte";
  import RoomTintField from "./RoomTintField.svelte";
  /** "Editar sala": its icon, its color and its name. */
  const props: {
    controller: AppNavigationSession;
    lang: HomeLanguage;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
    returnFocus: () => HTMLElement | null;
  } = $props();
  const {
    personal: { state: personal },
    rooms: { state: mutations },
    state: nav,
  } = $derived(props.controller);
  const { renameId, renameDraft, renameBusy } = $derived(nav.current);
  const room = $derived(
    personal.current.me?.books.find((room) => room.id === renameId),
  );
  const key = () => `rename:${renameId}`;
  const busy = () => renameBusy || !!mutations.current.pending[key()];
  const issue = () => mutations.current.issues[key()];
  let field = $state.raw<HTMLInputElement | null>(null);
  const closed = (open: boolean) => {
    if (!open && props.live()) props.controller.closeSettings();
  };
  const cancel = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) closed(false);
  };
  const write = (event: Event & { currentTarget: HTMLInputElement }) => {
    if (props.live() && event.currentTarget.isConnected)
      props.controller.editRename(event.currentTarget.value);
  };
  const save = (event: SubmitEvent & { currentTarget: HTMLElement }) => {
    event.preventDefault();
    if (props.live() && event.currentTarget.isConnected)
      void props.controller.rename();
  };
</script>

<TitledDialog
  open={!!room}
  title={homeText(props.lang, "editRoom")}
  closeLabel={homeText(props.lang, "close")}
  onOpenChange={closed}
  initialFocus={() => field}
  returnFocus={props.returnFocus}
>
  {#if room}<form class="space-y-3" onsubmit={save}>
      <RoomIconField
        {room}
        lang={props.lang}
        onopen={props.controller.askIcon}
      />
      <RoomTintField rooms={props.controller.rooms} {room} lang={props.lang} />
      <Label for="room-name">{homeText(props.lang, "name")}</Label><Input
        bind:ref={field}
        id="room-name"
        required
        maxlength={120}
        value={renameDraft}
        oninput={write}
        disabled={busy()}
      />
      <div class="flex flex-wrap gap-2">
        <Button variant="outline" onclick={cancel}
          >{homeText(props.lang, "cancel")}</Button
        ><Button type="submit" disabled={busy()} aria-busy={busy() || undefined}
          >{#if busy()}<Spinner size="xs" />{/if}{homeText(
            props.lang,
            "save",
          )}</Button
        >
      </div>
      {#if issue()}<p role="alert" class="break-words text-destructive-text">
          {homeIssue(
            props.lang,
            issue() ?? "",
            "Não deu para renomear a sala.",
          )}
        </p>{/if}
    </form>{/if}
</TitledDialog>
