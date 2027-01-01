<script lang="ts">
  import { roomIconUrl } from "../../../../shared/avatar";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { FieldToken } from "../fieldTokens";
  import { chipClass } from "./look";
  /** The chip of a link in the field, drawn over its token's width: its mark, then its words. */
  let { token }: { token: FieldToken } = $props();
  const mark = $derived(token.mark);
</script>

<span
  data-field-chip={token.kind}
  data-field-link={token.url}
  class={chipClass(token.kind)}
  ><span
    class="absolute top-1/2 left-0.5 flex size-4 -translate-y-1/2 items-center justify-center"
    >{#if mark.kind === "room"}<Avatar
        subject={{
          kind: "room",
          title: mark.title,
          picture: roomIconUrl(mark.id, mark.icon),
        }}
        size="2xs"
      />{:else if mark.kind === "person"}<Avatar
        subject={{ kind: "person", email: mark.email, version: mark.avatar }}
        size="2xs"
      />{:else if mark.kind === "lock"}<Icon
        icon="eye-off"
        size={14}
      />{:else}<Icon
        icon="message-circle-01"
        size={16}
        class="text-brand-purple-text/70"
      />{/if}</span
  >{token.text}</span
>
