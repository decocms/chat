<script lang="ts">
  import type { Translate } from "../../lib/translate";
  import { mountCube } from "../home/cube";
  /** Inbox zero on a phone: the agent's cube and "All caught up". */
  let { first, t }: { first: string; t: Translate } = $props();
  const words = () =>
    first ? t("Tudo em dia, {name}.", { name: first }) : t("Tudo em dia.");
  let cube = $state.raw<HTMLCanvasElement | null>(null);
  $effect(() => {
    if (cube) return mountCube(cube);
  });
</script>

<section
  data-home-inbox-zero
  class="flex min-h-0 flex-1 animate-in flex-col items-center justify-center overflow-auto px-8 pt-8 pb-[12vh] duration-500 ease-out [--tw-enter-opacity:0] [--tw-enter-scale:0.97] motion-reduce:animate-none"
>
  <canvas
    bind:this={cube}
    width="512"
    height="512"
    aria-hidden="true"
    class="size-[200px] shrink-0"
  ></canvas>
  <h1
    class="m-0 mt-1 text-center text-4xl font-medium tracking-tight text-balance"
  >
    {words()}
  </h1>
  <p class="m-0 mt-3 max-w-80 text-center text-muted-foreground">
    {t("Quando alguém precisar de você, aparece aqui.")}
  </p>
</section>
