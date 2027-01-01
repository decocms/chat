<script lang="ts">
  import Checkbox from "../../../lib/studio/Checkbox.svelte";
  import type { Translate } from "../../../lib/translate";

  /** Only for a webhook that opens threads. */
  let {
    id,
    wake,
    onchange,
    t,
  }: {
    id: string;
    wake: boolean;
    onchange: (wake: boolean) => void;
    t: Translate;
  } = $props();
  const field = $props.id();
  const change = (value: boolean | "indeterminate") => onchange(value === true);
</script>

<div class="grid gap-1.5 font-sans text-sm">
  <label for={field} class="flex cursor-pointer items-center gap-2 text-sm">
    <Checkbox
      id={field}
      checked={wake}
      data-hook-wake={id}
      onCheckedChange={change}
    />
    <span>{t("Acordar os agents da sala")}</span>
  </label>
  <p class="m-0 text-xs leading-4 text-muted-foreground">
    {t(
      "Cada post com title abre uma thread nova; com key, o mesmo evento não abre outra. Com esta opção, cada thread nova acorda os agents da sala, no máximo 10 por hora. No máximo 30 threads por hora.",
    )}
  </p>
</div>
