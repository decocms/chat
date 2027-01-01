<script lang="ts">
  import Chip from "../../lib/studio/Chip.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  /** A folder the runner suggests: a click fills the field with `path`, it does not save. */
  let {
    folder,
    path,
    disabled,
    onpick,
  }: {
    folder: string;
    path: string;
    disabled: boolean;
    onpick: (path: string) => void;
  } = $props();
  const pick = () => onpick(path);
</script>

<Chip class="max-w-full min-w-0"
  >{#snippet child({ props })}<button
      type="button"
      {...props}
      data-folder-suggestion
      title={folder}
      {disabled}
      onclick={pick}
      ><Icon icon="folder" size={12} class="shrink-0" /><span class="truncate"
        >{path}</span
      ></button
    >{/snippet}</Chip
>
