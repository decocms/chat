<script lang="ts" module>
  /** The × is small in the chip: its touch area is 44px, over the field's height. */
  const TOUCH =
    "relative after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-1/2 after:content-['']";
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import { cn } from "../../../lib/studio/cn";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { SearchWords } from "./hits";
  import { firstName, takeOutText } from "./people";
  /** The person that the search looks for, before the words, and its ×. */
  let {
    person,
    phone,
    vb,
    remove,
  }: {
    person: string;
    phone: boolean;
    vb: Omit<SearchWords, "ago">;
    remove: () => void;
  } = $props();
  const name = () => firstName(person, vb.name);
</script>

<span
  data-search-person={person}
  class="inline-flex h-6 max-w-32 shrink-0 items-center gap-1 rounded-full bg-background pr-0.5 pl-1 text-xs text-foreground shadow-edge"
  ><Avatar
    subject={{
      kind: "person",
      email: person,
      version: vb.avatarVersion(person),
    }}
    size="2xs"
    class="size-4"
  /><span class="min-w-0 truncate">{name()}</span><IconButton
    label={takeOutText(vb, name())}
    tooltipSide="bottom"
    size="icon-xs"
    class={cn(
      "size-5 rounded-full text-muted-foreground hover:text-foreground",
      phone && TOUCH,
    )}
    onclick={remove}><Icon icon="x" size={12} /></IconButton
  ></span
>
