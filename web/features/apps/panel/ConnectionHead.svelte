<script lang="ts">
  import { untrack } from "svelte";
  import type { Connection } from "../../../../shared/schemas";
  import Badge from "../../../lib/studio/Badge.svelte";
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  /** A connection's name, who sees it, how its calls go, and its two commands. */
  let {
    panel,
    props,
    connection,
  }: { panel: AppsPanelView; props: AppsProps; connection: Connection } =
    $props();
  const modes = untrack(() => props.connectionModes);
  const mode = $derived(modes?.current.get(connection.id));
  const refresh = (event: Event) =>
    panel.press(() => panel.owner.refresh(connection.id))(event);
  const remove = (event: Event) =>
    panel.press(() => panel.askRemoval(connection))(event);
</script>

<header class="flex items-start gap-2 px-2">
  <div class="min-w-0 flex-1">
    <div class="flex flex-wrap items-center gap-1.5">
      <h3
        class="m-0 truncate font-sans text-xs font-medium tracking-normal text-muted-foreground"
      >
        {connection.title}
      </h3>
      <Badge variant="neutral"
        >{connection.scope === "me"
          ? props.t("minha")
          : props.t("da sala")}</Badge
      >{#if mode}<Badge
          variant="neutral"
          data-connection-mode={mode}
          title={props.t(
            mode === "direct"
              ? "As chamadas vão do seu navegador direto pro servidor; o deco.chat só assina quem é você."
              : "As chamadas passam pelo deco.chat (o servidor não libera chamada direta ou pede login).",
          )}>{props.t(mode === "direct" ? "direto" : "via deco.chat")}</Badge
        >{/if}
    </div>
    <p class="m-0 truncate text-xs text-muted-foreground">
      {connection.host} · {props.name(connection.owner)}
    </p>
  </div>
  <div class="flex shrink-0 items-center gap-1">
    <Button variant="ghost" size="sm" disabled={panel.busy} onclick={refresh}
      >{props.t("Atualizar")}</Button
    >{#if connection.mine}<Button
        variant="ghost"
        size="sm"
        disabled={panel.busy}
        onclick={remove}>{props.t("Remover")}</Button
      >{/if}
  </div>
</header>
