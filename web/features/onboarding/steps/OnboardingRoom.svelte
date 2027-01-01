<script lang="ts">
  import type { OrgRoom } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import CompanyRoomRow from "../../app-navigation/CompanyRoomRow.svelte";
  import { createApplicationCopy } from "../../application/copy";
  import { homeText } from "../../home/copy";
  import type { JoinState } from "../model";
  /** A room of your company, with its "Entrar". */
  let {
    room,
    joined,
    lang,
    onjoin,
  }: {
    room: OrgRoom;
    /** How your "Entrar" went (undefined: not pressed). */
    joined: JoinState | undefined;
    lang: "pt" | "en";
    onjoin: (id: string) => void;
  } = $props();
  const t = $derived(createApplicationCopy(lang));
  const join = () => onjoin(room.id);
  function about() {
    const people =
      room.people === 1 ? t("1 pessoa") : t("{n} pessoas", { n: room.people });
    const who = room.opened_by_name || room.opened_by;
    return who
      ? `${people} · ${t("aberta por {name}", { name: who })}`
      : people;
  }
  function label() {
    if (joined === "joining") return t("Entrando…");
    return joined === "failed" ? t("Tentar de novo") : homeText(lang, "join");
  }
</script>

<CompanyRoomRow
  {room}
  {lang}
  hover={joined !== "joined"}
  sub={about()}
  failed={joined === "failed" ? t("Não deu para entrar na sala.") : ""}
>
  {#snippet action()}{#if joined === "joined"}<span
        data-onboarding-joined
        class="flex shrink-0 items-center gap-1.5 pr-1 text-sm text-muted-foreground"
        ><Icon icon="check" size={14} />{t("Na sala")}</span
      >{:else}<Button
        size="sm"
        variant={joined ? "outline" : "default"}
        class="shrink-0"
        disabled={joined === "joining"}
        onclick={join}>{label()}</Button
      >{/if}{/snippet}
</CompanyRoomRow>
