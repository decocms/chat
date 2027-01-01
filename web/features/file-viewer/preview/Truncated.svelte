<script lang="ts">
  import { viewerText } from "../copy";
  /** The preview has only the start of the file. */
  let { lang }: { lang: "pt" | "en" } = $props();
</script>

<p role="status" class="m-0 text-sm text-muted-foreground">
  {viewerText(lang, "truncated")}
</p>
