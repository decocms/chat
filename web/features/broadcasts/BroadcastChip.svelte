<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import type { AudienceChip } from "./words";

  /** A domain, a room or a person of "Para", with its ×. */
  let {
    chip,
    locked,
    onremove,
  }: {
    chip: AudienceChip;
    locked: boolean;
    onremove: (kind: AudienceChip["kind"], id: string) => void;
  } = $props();
  const remove = () => onremove(chip.kind, chip.id);
</script>

<li>
  <Badge variant="outline" size="lg" class="max-w-full gap-1 pr-1"
    >{#if chip.person}<Avatar
        subject={{
          kind: "person",
          email: chip.person.email,
          version: chip.person.avatar,
        }}
        size="2xs"
      />{/if}<span class="max-w-48 truncate">{chip.label}</span><button
      type="button"
      aria-label={chip.removeLabel}
      disabled={locked}
      class="flex size-4 cursor-pointer items-center justify-center rounded-full hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid"
      onclick={remove}><Icon icon="x" class="size-3" /></button
    ></Badge
  >
</li>
