<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";

  /** A person's photo, by their email. */
  let {
    email,
    version,
    class: className,
  }: {
    email: string;
    /** The app's photo versions (`vb.avatarVersion`). */
    version: (email: string) => number | null | undefined;
    class?: string;
  } = $props();
</script>

<Avatar
  subject={{ kind: "person", email, version: version(email) }}
  size="xs"
  class={className}
/>
