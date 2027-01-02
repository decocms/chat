<script lang="ts">
  // "Compartilhar" on a room app's card and in its top bar (web/features/apps/share.ts): one look, one popover,
  // one state. The popover copies the two links (the room with the app beside, the app alone) and sets who sees the
  // app. Outline: private. Filled with a dot: anyone with the link sees the app.
  import Popover from "../../lib/studio/Popover.svelte";
  import PopoverContent from "../../lib/studio/PopoverContent.svelte";
  import PopoverTrigger from "../../lib/studio/PopoverTrigger.svelte";
  import Tooltip from "../../lib/studio/Tooltip.svelte";
  import TooltipContent from "../../lib/studio/TooltipContent.svelte";
  import TooltipTrigger from "../../lib/studio/TooltipTrigger.svelte";
  import { shareLinks, type AppShare } from "./share";
  import { createAppLink } from "./share/appLink.svelte";
  import CopyLinks from "./share/CopyLinks.svelte";
  import ShareTrigger from "./share/ShareTrigger.svelte";
  import WhoSees from "./share/WhoSees.svelte";
  let {
    share,
    fileId,
    tool,
    t,
    labeled = false,
    class: className = "",
  }: {
    share: AppShare;
    fileId: string;
    /** The app's name: apps/<tool>.html. */
    tool: string;
    t: (text: string) => string;
    /** The top bar's button says "Compartilhar" when the bar is 26rem or wider (the app's name keeps its room); the
     *  chat card's is the icon alone. */
    labeled?: boolean;
    class?: string;
  } = $props();
  let open = $state.raw(false);
  const app = createAppLink(
    () => share,
    () => fileId,
    () => shareLinks.current[fileId],
  );
  const close = () => {
    open = false;
  };
  const hint = () =>
    share.private
      ? t("Sala privada: só membros abrem este app")
      : app.public
        ? t("Público: qualquer pessoa com o link")
        : t("Privado: só quem está na sala");
</script>

<Popover bind:open
  ><Tooltip
    ><TooltipTrigger
      >{#snippet child({ props: tip })}<PopoverTrigger
          >{#snippet child({ props: pop })}<ShareTrigger
              {tip}
              {pop}
              isPublic={app.public}
              {labeled}
              {t}
              class={className}
            />{/snippet}</PopoverTrigger
        >{/snippet}</TooltipTrigger
    ><TooltipContent side="bottom"
      >{t("Compartilhar")} · {hint()}</TooltipContent
    ></Tooltip
  ><PopoverContent
    align="end"
    sideOffset={6}
    class="w-72 p-3 font-sans text-sm"
  >
    <p class="m-0 mb-2 text-xs font-semibold text-muted-foreground">
      {t("Compartilhar")}
    </p>
    <CopyLinks {share} {tool} {app} {t} oncopied={close} />
    <WhoSees {share} {app} {t} />
  </PopoverContent></Popover
>
