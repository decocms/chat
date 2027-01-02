<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { errorText } from "../../snackbar/errors";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** The apps did not load, or a change did not work. */
  let {
    panel,
    t,
    fallback,
  }: {
    panel: AppsPanelView;
    t: AppsProps["t"];
    /** What to say when the error has no sentence of its own. */
    fallback: string;
  } = $props();
  const reload = (event: Event) => panel.press(panel.reload)(event);
</script>

{#if panel.error}<p
    role="alert"
    class="break-words text-sm text-destructive-text"
  >
    {t(errorText(panel.error, fallback))}
  </p>
  <Button variant="outline" onclick={reload}>{t("Atualizar")}</Button>{/if}
