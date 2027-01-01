<script lang="ts">
  import { appShareCopies, appShareLinks, type AppShare } from "../share";
  import type { AppLink } from "./appLink.svelte";
  import ShareRow from "./ShareRow.svelte";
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
  async function copy({ url }: { url: string }) {
    if (await share.copy(url)) oncopied();
  }
</script>

<div class="grid gap-1">
  {#each copies() as row (row.value)}<ShareRow
      {row}
      mark="copy-01"
      data-app-share-copy={row.value}
      data-url={row.url}
      onpick={copy}
    />{/each}
</div>
