<script lang="ts">
  import { createApplicationCopy } from "../../application/copy";
  import { homeIssue, type HomeLanguage } from "../../home/copy";
  import { roomIcon, type RoomSummary } from "../../home/model";
  import RoomIconDialog from "../../rooms/RoomIconDialog.svelte";
  import { snackbar } from "../../snackbar/store";
  import type { AppNavigationSession } from "../controller";
  /** "Ícone da sala" of a room that you have: it saves at once, and your agent can draw one. */
  const props: {
    controller: AppNavigationSession;
    room: RoomSummary;
    lang: HomeLanguage;
    /** False once this opening is no longer the one on screen. */
    live: () => boolean;
    returnFocus: () => HTMLElement | null;
  } = $props();
  const mutations = $derived(props.controller.rooms.state);
  const t = $derived(createApplicationCopy(props.lang));
  const pending = (action: "agent" | "icon") =>
    !!mutations.current.pending[`${action}:${props.room.id}`];
  const issue = (action: "agent" | "icon") =>
    mutations.current.issues[`${action}:${props.room.id}`];
  // "Criar com o seu agent": the request on its way, and why it did not go.
  let asking = $state.raw(false),
    askIssue = $state.raw("");
  async function askAgent() {
    if (asking || !props.live()) return;
    asking = true;
    askIssue = "";
    const result = await props.controller.askAgentIcon(
      props.room.id,
      props.lang,
    );
    if (!props.live()) return;
    asking = false;
    if (result === "sent") {
      snackbar.notice(t("Pedido enviado ao seu agent"));
      props.controller.closeIcon();
    } else
      askIssue =
        result === "off"
          ? t("Seu agent não está ligado nesta sala. Ligue e tente de novo.")
          : t("Não deu para mandar o pedido ao seu agent.");
  }
  const turnAgentOn = () => {
    if (props.live()) void props.controller.rooms.agentOn(props.room.id);
  };
  const save = async (image: Blob) =>
    props.live() && !!(await props.controller.rooms.icon(props.room.id, image));
  const remove = () => {
    if (props.live()) void props.controller.rooms.icon(props.room.id, null);
  };
  const close = () => {
    if (props.live()) props.controller.closeIcon();
  };
  const saveIssue = () => {
    const error = issue("icon");
    return error
      ? homeIssue(props.lang, error, "Não deu para trocar o ícone.")
      : "";
  };
</script>

<RoomIconDialog
  open
  lang={props.lang}
  title={props.room.title ?? ""}
  tint={props.room.tint}
  icon={roomIcon(props.room)}
  agent={props.room.agent_on === 1 ? "on" : "off"}
  agentBusy={asking || pending("agent")}
  agentMissing={!!issue("agent")}
  saving={pending("icon")}
  issue={askIssue || saveIssue()}
  onagent={askAgent}
  onagenton={turnAgentOn}
  onsave={save}
  onremove={remove}
  onclose={close}
  returnFocus={props.returnFocus}
/>
