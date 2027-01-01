<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import { profileText, type ProfileLang } from "./copy";

  /** deco.chat's own card: what it writes in a room. */
  let { lang }: { lang: ProfileLang } = $props();
</script>

<div
  data-chat-profile
  class="relative flex flex-1 flex-col items-center justify-center gap-3 text-center"
>
  <Avatar
    subject={{ kind: "person", email: "ai" }}
    size="2xl"
    class="ring-2 ring-holo-muted"
  />
  <div>
    <div class="text-xl font-semibold tracking-tight">chat</div>
    <div class="text-sm text-holo-muted">
      {profileText(lang, "systemRole")}
    </div>
  </div>
  <p class="mx-2 mt-3 border-t border-holo-line pt-4 text-sm leading-5">
    {profileText(lang, "systemDescription")}
  </p>
</div>
