<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import { cn } from "../../../lib/studio/cn";
  import { appShareVisibility, type AppShare } from "../share";
  import type { AppLink } from "./appLink.svelte";
  import ShareRow from "./ShareRow.svelte";
  /** "Quem vê este app": only the room, or anyone with the link. A Sala privada has no choice. */
  let {
    share,
    app,
    t,
  }: { share: AppShare; app: AppLink; t: (text: string) => string } = $props();
  const isOn = (value: "private" | "public") =>
    (value === "public") === app.public;
  const choose = ({ value }: { value: "private" | "public" }) =>
    void app.showTo(value);
</script>

{#if share.private}<p
    data-app-share-private
    class="m-0 mt-3 flex items-center gap-2 px-2 text-xs text-muted-foreground"
  >
    <Icon icon="lock-01" size={14} />{t(
      "Sala privada: só membros abrem este app",
    )}
  </p>{:else}
  <p class="m-0 mt-3 mb-2 text-xs font-semibold text-muted-foreground">
    {t("Quem vê este app")}
  </p>
  <div role="radiogroup" aria-label={t("Quem vê este app")} class="grid gap-1">
    {#each appShareVisibility(share, t) as row (row.value)}<ShareRow
        {row}
        mark={isOn(row.value) && "check-circle"}
        role="radio"
        aria-checked={isOn(row.value)}
        disabled={app.locked}
        data-app-share-option={row.value}
        class={cn(
          "disabled:cursor-default disabled:opacity-60",
          isOn(row.value) && "bg-accent",
        )}
        onpick={choose}
      />{/each}
  </div>
{/if}
