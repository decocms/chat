<script lang="ts">
  import { roomIconUrl } from "../../../../shared/avatar";
  import type { OrgRoom } from "../../../../shared/schemas";
  import Avatar from "../../../lib/components/Avatar.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import Spinner from "../../../lib/studio/Spinner.svelte";
  import type { ApplicationLanguage } from "../../application/copy";
  import { welcomeText } from "../copy";
  /** A room of your company: "Entrar", then "Abrir". */
  let {
    lang,
    room,
    inside,
    joining,
    onjoin,
    onland,
  }: {
    lang: ApplicationLanguage;
    room: OrgRoom;
    /** You joined it here. */
    inside: boolean;
    joining: boolean;
    onjoin: (id: string) => void;
    onland: (room: { id: string; title: string }) => void;
  } = $props();
  const press = () =>
    inside ? onland({ id: room.id, title: room.title }) : onjoin(room.id);
  const people = () =>
    room.people === 1
      ? welcomeText(lang, "person")
      : welcomeText(lang, "people", { count: room.people });
</script>

<li class="flex items-center gap-3 rounded-xl px-2 py-2">
  <Avatar
    subject={{
      kind: "room",
      title: room.title,
      picture: roomIconUrl(room.id, room.icon),
    }}
    size="sm"
  />
  <span class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm font-medium">{room.title}</span>
    <span class="text-xs text-muted-foreground">{people()}</span>
  </span>
  <Button
    size="sm"
    variant={inside ? "default" : "outline"}
    disabled={joining}
    onclick={press}
    >{#if joining}<Spinner class="size-3.5" />{/if}{welcomeText(
      lang,
      inside ? "open" : "join",
    )}</Button
  >
</li>
