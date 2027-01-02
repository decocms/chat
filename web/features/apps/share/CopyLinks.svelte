<script lang="ts">
  import { appShareCopies, appShareLinks, type AppShare } from "../share";
  import type { AppLink } from "./appLink.svelte";
  import ShareWords, { SHARE_ROW } from "./ShareWords.svelte";
  /** The two links: the room with the app beside, and the app alone. */
  let {
    share,
    tool,
    app,
    t,
    oncopied,
  }: {
    share: AppShare;
    tool: string;
    app: AppLink;
    t: (text: string) => string;
    oncopied: () => void;
  } = $props();
  const copies = () =>
    appShareCopies(
      appShareLinks(location.origin, share.roomId, tool, app.link),
      app.public,
      t,
    );
  async function copy(event: MouseEvent & { currentTarget: HTMLElement }) {
    const { url } = event.currentTarget.dataset;
    if (url && (await share.copy(url))) oncopied();
  }
</script>

<div class="grid gap-1">
  {#each copies() as row (row.value)}<button
      type="button"
      data-app-share-copy={row.value}
      data-url={row.url}
      class={SHARE_ROW}
      onclick={copy}><ShareWords {row} mark="copy-01" /></button
    >{/each}
</div>
