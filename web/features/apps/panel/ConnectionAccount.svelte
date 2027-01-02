<script lang="ts">
  import type { Connection } from "../../../../shared/schemas";
  import Button from "../../../lib/studio/Button.svelte";
  import type { AppsProps } from "../types";
  import type { AppsPanelView } from "./appsPanel.svelte";
  import { QUIET_LINK } from "./look";
  /** Signed in on its own login: say so, with a way out. A server without a login (it trusts the identity deco.chat
   *  signs) needs nothing here; an app that gets a 401 asks to sign in where it opens. */
  let {
    panel,
    connection,
    t,
  }: { panel: AppsPanelView; connection: Connection; t: AppsProps["t"] } =
    $props();
  const signOut = (event: Event) =>
    panel.press(() => panel.owner.signout(connection.id))(event);
  const signedIn = () =>
    t("Você entrou em {host} com a sua conta.", { host: connection.host });
</script>

{#if connection.signed_in}<p class="m-0 text-xs text-muted-foreground">
    {signedIn()}
    <Button
      variant="link"
      class={QUIET_LINK}
      disabled={panel.busy}
      onclick={signOut}>{t("Sair")}</Button
    >
  </p>{:else if connection.studio_session}<p
    class="m-0 text-xs text-muted-foreground"
  >
    {t("Os apps daqui usam a sua conta do deco Studio.")}
  </p>{/if}
