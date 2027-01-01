<script lang="ts">
  import Badge from "./Badge.svelte";
  import Icon from "./Icon.svelte";
  import { cn } from "./cn";

  /** One tag of a TagsInput, with the button that removes it. */
  let {
    tag,
    valid,
    label,
    disabled,
    onremove,
  }: {
    tag: string;
    /** An invalid tag stays, painted red, so it can be fixed. */
    valid: boolean;
    label: string;
    disabled?: boolean | null;
    onremove: (tag: string) => void;
  } = $props();
  const remove = () => onremove(tag);
</script>

<Badge
  variant={valid ? "outline" : "destructive"}
  size="lg"
  class={cn("gap-1 bg-card pr-1", !valid && "bg-destructive/10")}
>
  {tag}
  <button
    type="button"
    onclick={remove}
    aria-label={label}
    {disabled}
    class="flex size-4 cursor-pointer items-center justify-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid disabled:cursor-not-allowed"
  >
    <Icon icon="x" class="size-3" />
  </button>
</Badge>
