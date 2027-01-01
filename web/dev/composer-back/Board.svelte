<script lang="ts">
  import type { Option } from "./Phone.svelte";
  let { option }: { option: Option } = $props();
  const TITLES: Record<Option, string> = {
    "0": "Hoje · a setinha ⌄ ao lado do +",
    "1": "Opção 1 · Sem botão: fechou o teclado, a barra volta",
    "2": "Opção 2 · A alça no topo do campo",
    "3": "Opção 3 · O botão redondo fica no lugar e vira fechar",
  };
  const WAY: Record<Option, string> = {
    "0": "Voltar: tocar na setinha",
    "1": "Voltar: puxar para baixo, tocar na conversa ou fechar o teclado",
    "2": "Voltar: tocar na alça ou puxar por ela",
    "3": "Voltar: tocar de novo no mesmo lugar (com texto, tocar na conversa)",
  };
  const STATES = $derived([
    ["rest", "Em repouso"],
    ["open", "Campo aberto"],
    ["typed", "Escrevendo"],
    ["back", WAY[option]],
    ["draft", "De volta, com o rascunho guardado"],
  ]);
</script>

<div class="w-max bg-[#8b8b8f] p-6 font-sans text-white">
  <h1 class="m-0 mb-4 text-4xl font-semibold">{TITLES[option]}</h1>
  {#each ["light", "dark"] as theme (theme)}<div class="mb-6 flex gap-5">
      {#each STATES as [state, words] (state)}<figure class="m-0 w-97.5">
          <iframe
            title={words}
            width="390"
            height="760"
            class="block rounded-[2rem] border-0"
            src="?o={option}&state={state}&theme={theme}"
          ></iframe>
          <figcaption class="mt-2 min-h-12 text-xl leading-6 font-medium">{words}</figcaption>
        </figure>{/each}
    </div>{/each}
</div>
