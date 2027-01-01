<script lang="ts">
  import { createApplicationCopy } from "../../application/copy";
  import type { RoomTint } from "../../home/api";
  import { homeIssue, type HomeLanguage } from "../../home/copy";
  import type { RoomSummary } from "../../home/model";
  import type { RoomsSession } from "../../rooms/session";
  import TintPicker from "../TintPicker.svelte";
  import { knownTint } from "../tints";
  /** The room's color in the edit dialog: a click applies it, like the icon (Gimenes #6163). */
  let {
    rooms,
    room,
    lang,
  }: {
    rooms: RoomsSession;
    room: RoomSummary;
    lang: HomeLanguage;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const mutations = $derived(rooms.state);
  const issue = () => mutations.current.issues[`tint:${room.id}`];
  const apply = (tint: RoomTint) => void rooms.tint(room.id, tint);
</script>

<fieldset class="min-w-0 space-y-2 border-0 p-0" data-room-tints>
  <legend class="mb-1 p-0 text-sm font-medium">{t("Cor")}</legend>
  <TintPicker
    value={knownTint(room.tint)}
    {lang}
    disabled={!!mutations.current.pending[`tint:${room.id}`]}
    onpick={apply}
  />
  {#if issue()}<p role="alert" class="break-words text-destructive-text">
      {homeIssue(lang, issue() ?? "", "Não deu para mudar a cor.")}
    </p>{/if}
</fieldset>
