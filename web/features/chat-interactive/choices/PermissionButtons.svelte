<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import Button from "../../../lib/studio/Button.svelte";
  import { alwaysLabel } from "../../composer/asks";
  import type { Permission } from "./permission.svelte";
  import { PILL } from "../pill";

  /** Aprovar, "Aprovar sempre para <host>" when a rule can be made of it, and Negar. */
  let { permission, t }: { permission: Permission; t: ChatBridge["t"] } =
    $props();
</script>

<div class="flex flex-wrap gap-2">
  <Button
    data-permission-value="Aprovar"
    size="sm"
    class={PILL}
    disabled={permission.busy}
    onclick={permission.approve}>{t("Aprovar")}</Button
  >{#if permission.rule}<Button
      data-permission-always
      variant="outline"
      size="sm"
      class={PILL}
      disabled={permission.busy}
      onclick={permission.always}>{alwaysLabel(permission.rule, t)}</Button
    >{/if}<Button
    data-permission-value="Negar"
    variant="outline"
    size="sm"
    class={PILL}
    disabled={permission.busy}
    onclick={permission.deny}>{t("Negar")}</Button
  >
</div>
