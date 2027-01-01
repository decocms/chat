<script lang="ts">
  import { untrack } from "svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import InputGroup from "../../../lib/studio/InputGroup.svelte";
  import InputGroupAddon from "../../../lib/studio/InputGroupAddon.svelte";
  import InputGroupInput from "../../../lib/studio/InputGroupInput.svelte";
  import Popover from "../../../lib/studio/Popover.svelte";
  import PopoverContent from "../../../lib/studio/PopoverContent.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import type { HomeLanguage } from "../../home/copy";
  import { roomCount } from "./folderLook";
  import type { RailFolder } from "../railFolders";
  import { KBD_CLASS } from "../shortcut";
  import { knownTint, tintText } from "../tints";
  /** A folder's name field, beside its tile: Enter or a click outside saves, Esc cancels. */
  const props: {
    folder: RailFolder;
    /** How many rooms it has. */
    rooms: number;
    naming: { made: boolean };
    lang: HomeLanguage;
    anchor: HTMLElement;
    onname?: (typed: string) => void;
    oncancel?: () => void;
    /** The field is gone: the focus goes back to the folder. */
    onclosed: () => void;
  } = $props();
  const t = $derived(createApplicationCopy(props.lang));
  // Each opening starts from the name it has (a folder just made: empty, its first room's name as the hint). Read once:
  // the rail makes a new `folder` at each event of the open room, and that must not touch the text you type.
  let typed = $state.raw(
    untrack(() => (props.naming.made ? "" : (props.folder.name ?? ""))),
  );
  let field = $state.raw<HTMLInputElement | null>(null);
  const save = () => props.onname?.(typed);
  const closed = (open: boolean) => {
    if (!open) save();
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    save();
  };
  const selectName = (event: Event) => {
    event.preventDefault();
    field?.focus();
    field?.select();
  };
  const focusFolder = (event: Event) => {
    event.preventDefault();
    props.onclosed();
  };
  const cancel = (event: Event) => {
    event.preventDefault();
    props.oncancel?.();
  };
</script>

<Popover open onOpenChange={closed}>
  <PopoverContent
    customAnchor={props.anchor}
    side="right"
    align="start"
    sideOffset={10}
    class="w-64 p-1.5"
    data-folder-name-field={props.folder.id}
    onOpenAutoFocus={selectName}
    onCloseAutoFocus={focusFolder}
    onEscapeKeydown={cancel}
  >
    <form onsubmit={submit}>
      <InputGroup>
        <InputGroupAddon class="pr-0"
          ><Icon
            icon="folder"
            class={tintText(knownTint(props.folder.tint))}
          /></InputGroupAddon
        ><InputGroupInput
          bind:ref={field}
          bind:value={typed}
          maxlength={40}
          autocomplete="off"
          spellcheck={false}
          aria-label={t("Nome da pasta")}
          placeholder={t("Nome da pasta")}
        />
      </InputGroup>
      <p
        class="m-0 mt-1.5 flex flex-wrap items-center gap-1 px-1 text-xs text-muted-foreground"
      >
        <kbd class={KBD_CLASS}>Enter</kbd>{props.naming.made
          ? t("criar")
          : t("salvar")}
        <span aria-hidden="true">·</span>
        <kbd class={KBD_CLASS}>Esc</kbd>{props.naming.made
          ? t("desfazer")
          : t("cancelar")}
        {#if !props.naming.made}<span aria-hidden="true">·</span>{roomCount(
            props.rooms,
            props.lang,
          )}{/if}
      </p>
    </form>
  </PopoverContent>
</Popover>
