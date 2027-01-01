<script lang="ts">
  import EmptyState from "../../../lib/studio/EmptyState.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { AppsProps } from "../types";
  import type { AppFrameView } from "./appFrame.svelte";
  /** The app's server wants the person's own account there. */
  let {
    app,
    signIn,
    t,
  }: {
    app: AppFrameView;
    signIn: NonNullable<AppFrameView["signIn"]>;
    t: AppsProps["t"];
  } = $props();
  const go = (event: MouseEvent) => {
    if (!app.pressed(event)) event.preventDefault();
  };
  const description = () =>
    t(
      "{conn} pede que você entre com a sua conta do {host}. Depois o app abre aqui.",
      { conn: signIn.conn, host: signIn.host },
    );
  const button = {
    get href() {
      return signIn.url;
    },
    children: label,
    onclick: go,
  };
</script>

{#snippet lock()}<Icon icon="lock-01" />{/snippet}
{#snippet label()}{t("Entrar")}{/snippet}
<div role="alert" class="flex flex-1 items-center justify-center">
  <EmptyState
    icon={lock}
    title={t("Entre pra abrir este app")}
    description={description()}
    buttonProps={button}
  />
</div>
