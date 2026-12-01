<script lang="ts">
  import { tick } from "svelte";
  import type { ComposerProps } from "./types";
  import ComposerForm from "./ComposerForm.svelte";
  import ComposerAsk from "./ComposerAsk.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { askView, composerAsks } from "./asks";
  let props: ComposerProps = $props();
  const scope = $derived(`${props.room.me}:${props.room.id}:${props.thread}`);
  // Your Claude's questions that wait on you here take the composer's place (ComposerAsk). "Conversar" (Esc) gives the
  // composer back for this thread, with the request as a pill above it, until no question waits.
  // An answer the room took drops its question at once; the room's update confirms it.
  let sent = $state<number[]>([]);
  const asks = $derived(
    props.hidden
      ? []
      : composerAsks(props.room, props.thread).filter(
          (ask) => !sent.includes(ask.id),
        ),
  );
  let chatIn = $state("");
  const chatting = $derived(chatIn === scope);
  $effect(() => {
    if (!asks.length && chatIn) chatIn = "";
  });
  async function chat() {
    chatIn = scope;
    await tick();
    props.drafts
      .entry({
        account: props.room.me,
        roomId: props.room.id,
        thread: props.thread,
      })
      .focus();
  }
  const first = $derived(asks[0] ? askView(asks[0]) : undefined);
</script>

{#key props.drafts}{#key scope}{#if asks.length && !chatting}<ComposerAsk
        {asks}
        room={props.room}
        vb={props.vb}
        request={props.request}
        navigate={props.navigate}
        onchat={() => void chat()}
        onsent={(ids) => (sent = [...sent, ...ids])}
        onsend={props.onsend}
      />{:else if asks.length && first}<div class="flex px-3 pt-2 md:px-2">
        <button
          type="button"
          data-ask-pill
          class="flex h-7 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 font-sans text-xs font-medium text-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
          onclick={() => (chatIn = "")}
          ><Icon icon="clock" size={12} /><span class="truncate"
            >{first.kind === "plan"
              ? props.vb.t("Seu Claude quer seguir com este plano")
              : first.kind === "permission"
                ? props.vb.t("Seu Claude pede permissão")
                : props.vb.t("Seu Claude pergunta")}{first.header
              ? ` · ${first.header}`
              : ""}</span
          >{#if asks.length > 1}<span
              class="shrink-0 rounded-full bg-foreground px-1.5 text-background"
              >{asks.length}</span
            >{/if}<span class="shrink-0 text-muted-foreground"
            >{props.vb.t("Responder")}</span
          ></button
        >
      </div>{/if}<ComposerForm
      {...props}
      hidden={props.hidden || (!!asks.length && !chatting)}
    />{/key}{/key}
