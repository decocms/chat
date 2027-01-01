<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { triageMinutes } from "../brief";
  /** "Triar agora", or "Continuar triagem", with how many rows wait. */
  let {
    waiting,
    done,
    t,
    onstart,
  }: {
    waiting: number;
    done: number;
    t: Translate;
    onstart: () => void;
  } = $props();
  const note = () => {
    if (done)
      return t("Feito hoje: {d} · {n} esperando", { d: done, n: waiting });
    const m = triageMinutes(waiting);
    return waiting === 1
      ? t("1 item · uns {m} min · opcional", { m })
      : t("{n} itens · uns {m} min · opcional", { n: waiting, m });
  };
</script>

<div
  data-brief-cta
  class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-surface border border-border bg-card p-3"
>
  <Button
    data-brief-triage={done ? "continue" : "start"}
    size="lg"
    class="rounded-full"
    onclick={onstart}
    ><Icon icon="list" size={14} />{done
      ? t("Continuar triagem")
      : t("Triar agora")}<kbd
      class="rounded border border-primary-foreground/30 px-1 text-[11px] leading-4 max-md:hidden"
      >T</kbd
    ></Button
  ><span class="text-[13px] text-muted-foreground">{note()}</span>
</div>
