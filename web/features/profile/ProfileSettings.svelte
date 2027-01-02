<script lang="ts">
  import type { ProfileLang } from "./copy";
  import ProfileFields from "./ProfileFields.svelte";

  /** Settings → profile: your title, the public page switch (off by default) and its link. */
  let { email, lang }: { email: string; lang: ProfileLang } = $props();
</script>

<!-- The account is a new object each time it is read. The same email keeps the fields and the @ you type in them. -->
{#key email}
  <ProfileFields {email} {lang} />
{/key}
