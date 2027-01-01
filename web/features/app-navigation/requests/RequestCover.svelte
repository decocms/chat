<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import type { HomeLanguage } from "../../home/copy";
  import RoomAvatar from "../../rooms/RoomAvatar.svelte";
  import type { Cover } from "./entries";
  /** What stands for a request: a room with the inviter's face on its corner, or a person's face. */
  let {
    cover,
    small,
    lang,
  }: {
    cover: Cover;
    /** In the sidebar's small rows. */
    small: boolean;
    lang: HomeLanguage;
  } = $props();
</script>

{#if cover.kind === "room"}<span class="relative inline-flex shrink-0"
    ><RoomAvatar
      size={small ? "xs" : "md"}
      title={cover.title}
      icon={cover.icon}
      {lang}
      surface={small ? "sidebar" : "background"}
    />{#if cover.by}<Avatar
        subject={{
          kind: "person",
          email: cover.by.email,
          version: cover.by.version,
        }}
        size={small ? "3xs" : "2xs"}
        aria-hidden="true"
        class={[
          "absolute -right-1 -bottom-1 rounded-full ring-2",
          small ? "ring-sidebar" : "ring-background",
        ].join(" ")}
      />{/if}</span
  >{:else}<Avatar
    subject={{ kind: "person", email: cover.email, version: cover.version }}
    size={small ? "xs" : "md"}
    aria-hidden="true"
  />{/if}
