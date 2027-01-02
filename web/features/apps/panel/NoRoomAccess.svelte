<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import { whenConnected } from "../../documents/panel/connected";
  import type { AppsProps } from "../types";
  /** The person is not in this room any more. */
  let { props, denied }: { props: AppsProps; denied: () => boolean } = $props();
  const check = whenConnected(() => {
    if (denied()) props.checkAccess();
  });
</script>

<section data-apps-denied class="space-y-2 p-3 font-sans text-foreground">
  <p role="alert">{props.t("Você não tem acesso a esta sala.")}</p>
  <Button variant="outline" onclick={check}
    >{props.t("Verificar acesso novamente")}</Button
  >
</section>
