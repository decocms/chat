<script lang="ts">
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { homeText } from "../home/copy";
  import type { AppNavigationProps } from "./types";
  /** You wrote the names of people who are not in the room: who they are, once. */
  let {
    controller,
    lang,
    roomId,
  }: Pick<AppNavigationProps, "controller" | "lang"> & {
    roomId: string | null;
  } = $props();
  const draft = $derived(controller.personal.draft);
  const words = (names: readonly string[]) =>
    homeText(lang, "unknown", { who: names.join(", ") });
  const dismiss = (event: MouseEvent & { currentTarget: HTMLElement }) => {
    if (event.currentTarget.isConnected) controller.personal.clearNotice();
  };
</script>

{#if $draft.unknown && $draft.unknown.roomId === roomId}<aside
    data-view="home-notice"
    role="status"
    class="fixed bottom-4 right-4 z-30 flex max-w-[calc(100vw-2rem)] items-start gap-2 rounded-2xl bg-popover p-4 font-sans text-sm text-popover-foreground shadow-lg outline-1 outline-hairline"
  >
    <p class="m-0 break-words">{words($draft.unknown.names)}</p>
    <IconButton label={homeText(lang, "dismiss")} onclick={dismiss}
      ><Icon icon="x" /></IconButton
    >
  </aside>{/if}
