<script lang="ts" module>
  import { buttonVariants } from "../../../lib/studio/button";

  const openLook = buttonVariants({ variant: "ghost" });
</script>

<script lang="ts">
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Card from "../../../lib/studio/Card.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import Heading from "../../../lib/ui/Heading.svelte";
  import { homeText, type HomeLanguage } from "../copy";
  import { opensElsewhere } from "../link";
  import { targetHref, type ArchivedRoom, type RoomTarget } from "../model";
  /** An archived DM or group conversation: a DM is named after the other person. */
  let {
    room,
    pending,
    lang,
    ago,
    onnavigate,
    onrestore,
  }: {
    room: ArchivedRoom;
    /** The room whose restore waits for the server. */
    pending: string | null;
    lang: HomeLanguage;
    ago: (time: number) => string;
    onnavigate: (target: RoomTarget) => void;
    onrestore: (roomId: string) => void;
  } = $props();
  const target = (): RoomTarget => ({ roomId: room.id });
  const href = () => targetHref(target());
  const archivedAgo = () =>
    homeText(lang, "archivedAgo", { ago: ago(room.archived_at) });
  const open = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (opensElsewhere(event)) return;
    event.preventDefault();
    if (event.currentTarget.isConnected) onnavigate(target());
  };
  const restore = (event: Event & { currentTarget: EventTarget & Element }) => {
    if (event.currentTarget.isConnected) onrestore(room.id);
  };
</script>

<Card class="block space-y-3"
  ><Avatar
    subject={{ kind: "room", title: room.title ?? "deco.chat" }}
    size="md"
    class="h-24 w-full rounded-control grayscale-60"
  />
  <Heading
    level={room.dm || room.group ? 3 : 2}
    class="m-0 break-words text-lg font-semibold">{room.title}</Heading
  >{#if room.summary}<p class="m-0 break-words text-muted-foreground">
      {room.summary}
    </p>{/if}
  <p class="m-0 text-xs text-muted-foreground">
    {archivedAgo()}
  </p>
  <div class="flex flex-wrap gap-2">
    <a href={href()} class={openLook} onclick={open}>{homeText(lang, "open")}</a
    ><Button
      variant="outline"
      aria-busy={pending === room.id || undefined}
      disabled={!!pending}
      onclick={restore}
      >{#if pending === room.id}<Spinner size="xs" />{/if}{homeText(
        lang,
        "restore",
      )}</Button
    >
  </div></Card
>
