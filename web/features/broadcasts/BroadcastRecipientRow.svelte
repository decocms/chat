<script lang="ts">
  import type { BroadcastPreviewResult } from "../../../shared/schemas";
  import Avatar from "../../lib/components/Avatar.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { viaLabel, type BroadcastRoom, type Copy } from "./model";
  import { excludeText } from "./words";

  /** A person who gets the broadcast, with why, and the button that takes them out. */
  let {
    person,
    rooms,
    onexclude,
    t,
  }: {
    person: BroadcastPreviewResult["recipients"][number];
    rooms: readonly BroadcastRoom[];
    onexclude: (email: string) => void;
    t: Copy;
  } = $props();
  const exclude = () => onexclude(person.email);
</script>

<li
  data-broadcast-recipient={person.email}
  class="flex min-h-10 items-center gap-2 rounded-control px-2"
>
  <Avatar
    subject={{
      kind: "person",
      email: person.email,
      version: person.avatar,
    }}
    size="sm"
  /><span class="min-w-0 flex-1"
    ><span class="block truncate text-sm">{person.name || person.email}</span
    ><span class="block truncate text-xs text-muted-foreground"
      >{viaLabel(person.via, rooms, t)}</span
    ></span
  ><IconButton
    size="icon-xs"
    variant="ghost"
    data-broadcast-exclude={person.email}
    label={excludeText(person.name || person.email, t)}
    onclick={exclude}><Icon icon="user-minus-01" /></IconButton
  >
</li>
