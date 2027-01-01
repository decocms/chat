<script lang="ts">
  import Button from "../../../lib/studio/Button.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import type { Translate } from "../../../lib/translate";
  import { LINK } from "./look";
  /** "Tudo em dia" (mock v5, note 6): Dex with no background, the counts and what comes next. No confetti. */
  let {
    done,
    counts,
    next,
    t,
    onback,
    ondismissed,
  }: {
    done: number;
    counts: string;
    next: string;
    t: Translate;
    onback: () => void;
    /** "Ver as dispensadas"; undefined: there is none. */
    ondismissed: (() => void) | undefined;
  } = $props();
  const today = () => t("Feito hoje: {n}", { n: done });
</script>

<section
  data-brief-end="card"
  aria-label={t("Tudo em dia")}
  class="overflow-hidden rounded-surface border border-border bg-card"
>
  <div
    class="flex items-center gap-3.5 px-4 py-3.5 max-md:flex-col max-md:items-start"
  >
    <img
      src="/inbox/dex-relax.webp"
      alt=""
      width="132"
      height="97"
      class="-my-1.5 h-auto w-33 shrink-0 max-md:w-29"
    />
    <div class="min-w-0 flex-1">
      <b class="block text-base font-semibold tracking-[-0.01em]"
        >{t("Tudo em dia")}</b
      >
      <span
        data-brief-done-today
        class="block text-[13px] text-muted-foreground">{today()}</span
      >
      {#if counts}<span
          data-brief-counts
          class="block text-[13px] text-muted-foreground">{counts}</span
        >{/if}
    </div>
  </div>
  <div class="flex flex-col gap-2.5 border-t border-border px-4 pt-3 pb-3.5">
    <p
      data-brief-next
      class="m-0 flex items-start gap-2.5 text-[13px] text-muted-foreground"
    >
      <Icon icon="sun" size={16} class="mt-0.5 shrink-0" /><span
        ><b class="font-medium text-foreground">{t("O que vem agora.")}</b>
        {next}{#if ondismissed}
          <button
            type="button"
            data-brief-dismissed-link
            class={LINK}
            onclick={ondismissed}>{t("Ver as dispensadas")}</button
          >{/if}</span
      >
    </p>
    <div>
      <Button variant="outline" size="sm" onclick={onback}
        >{t("Voltar ao resumo")}</Button
      >
    </div>
  </div>
</section>
