<script lang="ts">
  import type { Epic } from "../../../../shared/room";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import SheetTitle from "../../../lib/studio/SheetTitle.svelte";
  import type { Translate } from "../../../lib/translate";
  import { canDebate, openDebate } from "../../debate/form";
  import EpicStatusChoices from "../../room-sidebar/EpicStatusChoices.svelte";
  import type { ThreadHeaderProps } from "../../room-sidebar/types";
  import { MAP_LABEL } from "./look";
  import MapAction from "./MapAction.svelte";
  /** The map's second level: what you do to the open thread, or to the room in its own conversation. */
  const props: {
    t: Translate;
    title: string;
    header: ThreadHeaderProps;
    epic: Epic | undefined;
    /** "Ligar para Ana", "Iniciar chamada". */
    callLabel: string;
    onback(): void;
    /** A status was picked. */
    onpicked(): void;
    oncopylink(): void;
    onrename?: () => void;
    oncall?: () => void;
    onplaincall?: () => void;
    onkill?: () => void;
  } = $props();
  /** "Liberar conversa": its form opens over the room, and the map closes. */
  const debate = () => {
    if (props.epic) openDebate(props.epic.id);
    props.onpicked();
  };
</script>

<div class="flex min-w-0 items-center gap-2">
  <IconButton
    label={props.t("Voltar")}
    size="icon"
    data-phone-map-back
    class="-ml-2 size-11 shrink-0 rounded-full"
    onclick={props.onback}><Icon icon="arrow-left" size={20} /></IconButton
  ><SheetTitle
    class="line-clamp-2 min-w-0 flex-1 text-base leading-5 font-semibold break-words"
    >{props.title}</SheetTitle
  >
</div>
{#if props.epic}<div class="flex flex-col gap-1">
    <p class={MAP_LABEL}>{props.t("Status")}</p>
    <div role="radiogroup" aria-label={props.t("Status")}>
      <EpicStatusChoices
        epic={props.epic}
        owner={props.header.owner}
        t={props.header.vb.t}
        via="header"
        look="sheet"
        onpicked={props.onpicked}
      />
    </div>
  </div>{/if}
<div class="flex flex-col">
  <MapAction
    id="link"
    label={props.t(
      props.header.thread === "main"
        ? "Copiar link da sala"
        : "Copiar link da thread",
    )}
    icon="link-01"
    onclick={props.oncopylink}
  />
  {#if props.onrename}<MapAction
      id="rename"
      label={props.t("Renomear thread")}
      icon="pencil-01"
      onclick={props.onrename}
    />{/if}
  {#if props.epic && canDebate(props.header.room, props.epic)}<MapAction
      id="debate"
      label={props.t("Liberar conversa")}
      icon="message-dots-square"
      onclick={debate}
    />{/if}
  {#if props.oncall}<MapAction
      id="call"
      label={props.callLabel}
      icon="phone"
      onclick={props.oncall}
    />{/if}
  {#if props.onplaincall}<MapAction
      id="call-plain"
      label={props.t("Call sem gravar")}
      icon="video-recorder-off"
      onclick={props.onplaincall}
    />{/if}
  {#if props.onkill}<MapAction
      id="kill"
      label={props.t("Deletar thread")}
      icon="trash-01"
      danger
      onclick={props.onkill}
    />{/if}
</div>
