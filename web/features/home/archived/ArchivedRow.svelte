<script lang="ts" module>
  import { buttonVariants } from "../../../lib/studio/button";

  const enterLook = buttonVariants({ variant: "outline", size: "sm" });
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Card from "../../../lib/studio/Card.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import { roomIconUrl } from "../../../../shared/avatar";
  import { homeText, type HomeLanguage } from "../copy";
  import { opensElsewhere } from "../link";
  import { targetHref, type RoomTarget } from "../model";
  /** An archived room, in one line: enter it, and restore it when you are a member. */
  let {
    room,
    line,
    member,
    pending,
    lang,
    onnavigate,
    onrestore,
  }: {
    room: { id: string; title: string; icon?: number | null };
    line: string;
    member: boolean;
    /** The room whose restore waits for the server. */
    pending: string | null;
    lang: HomeLanguage;
    onnavigate: (target: RoomTarget) => void;
    onrestore: (roomId: string) => void;
  } = $props();
  const target = (): RoomTarget => ({ roomId: room.id });
  const href = () => targetHref(target());
  const enter = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    if (event.currentTarget.isConnected) onnavigate(target());
  };
  const restore = (event: Event & { currentTarget: EventTarget & Element }) => {
    if (event.currentTarget.isConnected) onrestore(room.id);
  };
</script>

<Card
  size="tile"
  class="flex-row flex-wrap items-center gap-3"
  data-archived-room={room.id}
  ><Avatar
    subject={{
      kind: "room",
      title: room.title || "deco.chat",
      picture: roomIconUrl(room.id, room.icon),
    }}
    size="base"
    class="shrink-0"
  />
  <div class="min-w-0 flex-1 basis-40">
    <p class="m-0 truncate font-medium">{room.title}</p>
    <p class="m-0 text-xs text-muted-foreground">{line}</p>
  </div>
  <div class="flex shrink-0 flex-wrap justify-end gap-2">
    <a href={href()} data-archived-enter class={enterLook} onclick={enter}
      ><Icon icon="arrow-right" />{homeText(
        lang,
        member ? "archivedEnter" : "archivedSee",
      )}</a
    >{#if member}<Button
        variant="secondary"
        size="sm"
        data-archived-restore
        aria-busy={pending === room.id || undefined}
        disabled={!!pending}
        onclick={restore}
        >{#if pending === room.id}<Spinner size="xs" />{:else}<Icon
            icon="reverse-left"
          />{/if}{homeText(lang, "restore")}</Button
      >{/if}
  </div></Card
>
