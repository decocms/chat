<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import type { Translate } from "../../../lib/translate";

  /** The token or the signing secret, with its copy button. */
  let {
    name,
    label,
    value,
    copied,
    oncopy,
    t,
  }: {
    name: string;
    label: string;
    value: string;
    copied: boolean;
    oncopy: (name: string, value: string) => void;
    t: Translate;
  } = $props();
  const copy = () => oncopy(name, value);
</script>

<div class="grid gap-1">
  <p class="m-0 text-xs font-medium">{label}</p>
  <div class="flex items-center gap-2">
    <code
      data-bot-secret={name}
      class="min-w-0 flex-1 rounded-control border border-border bg-muted/50 px-3 py-2 font-mono text-xs break-all select-all"
      >{value}</code
    >
    <IconButton
      label={copied ? t("Copiado") : t("Copiar")}
      data-bot-copy={name}
      onclick={copy}
      ><Icon icon={copied ? "check" : "copy-01"} size={16} /></IconButton
    >
  </div>
</div>
