<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import AgentAddWizard from "../agents/AgentAddWizard.svelte";
  import type { RoomAgentSession } from "../agents/room";
  import ComposerSlot from "../composer/ComposerSlot.svelte";
  import { smartComposer } from "./agents";
  /**
   * The composer's place in the Inbox, "chat" (mock chat-inbox-v3, item 2). With no agent of yours on here, a quiet bar
   * takes the input's place: "Ligue seu agent para conversar aqui", that the notices and the summary arrive anyway, and
   * "Ligar", the same way in as the sidebar's "Seu agent · Conectar" (AgentAddWizard). With an agent on: the composer,
   * "Fale com @<agent>…". While the room's agents are not read yet: an empty place of the bar's height, so neither
   * one is drawn and then swapped (a composer taken away mid-transition cancels its animation). If they cannot be
   * read: the composer. The bar has the composer's slot as its first row, as the composer has: a card at the foot of the
   * app would cover "Ligar".
   */
  const props: {
    owner: RoomAgentSession;
    origin: string;
    lang: "pt" | "en";
    phone: boolean;
    ago?: (ts: number) => string;
    t: (pt: string, vars?: Record<string, string | number>) => string;
    /** A phone's sheet is over it: the results go to the foot. */
    covered?: boolean;
    /** The composer is on screen, not the bar that takes its place (the phone's bottom bar asks). */
    onwrites?: (writes: boolean) => void;
    /** The composer, with its placeholder (undefined: its own). */
    composer: Snippet<[string | undefined]>;
  } = $props();
  const view = untrack(() => props.owner.state);
  const mode = $derived(smartComposer(view.current.data, props.owner.account));
  $effect(() =>
    props.onwrites?.(
      mode.kind !== "off" &&
        (mode.kind !== "unknown" || !!view.current.readError),
    ),
  );
  let adding = $state(false);
  const add = () => (adding = true);
  const placeholder = () =>
    mode.kind === "on"
      ? props.t("Fale com @{name}…", { name: mode.name })
      : undefined;
</script>

{#if mode.kind === "off"}<div
    data-smart-agent-off
    class="mx-3 mb-3 flex min-w-0 flex-col overflow-hidden rounded-surface border border-border bg-muted/40 md:mx-4"
  >
    <ComposerSlot t={props.t} covered={props.covered ?? false} />
    <div role="status" class="flex min-w-0 items-center gap-3 px-3 py-2.5">
      <span
        class="hidden size-8 shrink-0 items-center justify-center rounded-control bg-background text-muted-foreground md:flex"
        ><Icon icon="zap" size={16} /></span
      ><span class="flex min-w-0 flex-1 flex-col text-sm leading-5"
        ><span class="font-medium text-foreground"
          >{props.t("Ligue seu agent para conversar aqui")}</span
        ><span class="text-xs text-muted-foreground"
          >{props.t("Os avisos e o seu resumo chegam mesmo sem agent")}</span
        ></span
      ><Button
        variant="outline"
        size="sm"
        data-smart-agent-on
        class="shrink-0"
        onclick={add}>{props.t("Ligar")}</Button
      >
    </div>
  </div>
  {#if view.current.data}<AgentAddWizard
      bind:open={adding}
      owner={props.owner}
      data={view.current.data}
      lang={props.lang}
      phone={props.phone}
      origin={props.origin}
      ago={props.ago}
    />{/if}{:else if mode.kind === "unknown" && !view.current.readError}<div
    data-smart-composer-wait
    aria-hidden="true"
    class="mx-3 mb-3 h-[60px] md:mx-4"
  ></div>{:else}{@render props.composer(placeholder())}{/if}
