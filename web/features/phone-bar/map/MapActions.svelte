<script lang="ts">
  import type { Translate } from "../../../lib/translate";
  import MapAction from "./MapAction.svelte";
  /** What you do to the open thread, or to the room in its own conversation and over its threads list. */
  const props: {
    t: Translate;
    /** In the room's own conversation. */
    main: boolean;
    /** How many things the room pinned; none: no row. */
    pinned: number;
    /** "Ligar para Ana", "Iniciar chamada". */
    callLabel: string;
    onpins(): void;
    oncopylink(): void;
    onrename?: () => void;
    oncall?: () => void;
    onplaincall?: () => void;
    onkill?: () => void;
  } = $props();
</script>

<div class="flex flex-col">
  {#if props.pinned}<MapAction
      id="pins"
      label={props.t("Fixados")}
      count={props.pinned}
      icon="pin-02"
      onclick={props.onpins}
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
  <MapAction
    id="link"
    label={props.t(
      props.main ? "Copiar link da sala" : "Copiar link da thread",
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
  {#if props.onkill}<MapAction
      id="kill"
      label={props.t("Deletar thread")}
      icon="trash-01"
      danger
      onclick={props.onkill}
    />{/if}
</div>
