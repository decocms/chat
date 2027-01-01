<script lang="ts">
  import type { OrgRoom } from "../../../../shared/schemas";
  import Badge from "../../../lib/studio/Badge.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import { homeText, type HomeLanguage } from "../../home/copy";
  import CompanyRoomRow from "../CompanyRoomRow.svelte";
  import { openedBy } from "./words";
  /** A room of "Salas da empresa": who opened it, "Nova" when you did not see it yet, and Entrar. */
  let {
    room,
    isNew,
    joining,
    disabled,
    failed,
    lang,
    onjoin,
  }: {
    room: OrgRoom;
    isNew: boolean;
    joining: boolean;
    disabled: boolean;
    /** The last join did not go. */
    failed: boolean;
    lang: HomeLanguage;
    onjoin: (room: string) => void;
  } = $props();
  const join = () => onjoin(room.id);
</script>

<CompanyRoomRow
  {room}
  {lang}
  sub={openedBy(room, lang)}
  failed={failed ? homeText(lang, "joinFailed") : ""}
>
  {#snippet badge()}{#if isNew}<Badge
        variant="default"
        size="sm"
        data-company-room-new
        class="shrink-0">{homeText(lang, "newRoom")}</Badge
      >{/if}{/snippet}
  {#snippet action()}<Button
      size="xs"
      class="shrink-0"
      {disabled}
      aria-busy={joining || undefined}
      onclick={join}>{homeText(lang, "join")}</Button
    >{/snippet}
</CompanyRoomRow>
