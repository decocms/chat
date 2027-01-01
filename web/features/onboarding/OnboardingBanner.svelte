<script lang="ts">
  /** The steps' header, as in the deco.chat app: the login's green with the brand's bolt (Figma
   * tNgISoesMzGCkzxxg0seGE, node 410-2087), the negative deco mark and "Passo n de 2". */
  let { label }: { label: string } = $props();
</script>

<div
  data-onboarding-banner
  class="relative h-26 w-full shrink-0 overflow-hidden rounded-2xl bg-brand-green-dark"
>
  <img
    src="/onboarding/bolt.png"
    alt=""
    width="1477"
    height="1800"
    loading="eager"
    draggable="false"
    class="pointer-events-none absolute inset-0 size-full object-cover object-center select-none"
  />
  <img
    src="/onboarding/logo-negative.png"
    alt=""
    width="40"
    height="40"
    loading="eager"
    draggable="false"
    class="absolute top-1/2 left-5 size-10 -translate-y-1/2 select-none"
  />
  <span
    class="absolute top-4 right-5 flex h-6 items-center rounded-full bg-brand px-2.5 text-xs font-medium text-brand-foreground"
    >{label}</span
  >
</div>
