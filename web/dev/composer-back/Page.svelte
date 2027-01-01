<script lang="ts">
  import { galleryPage } from "../gallery/fixture";
  import Phone, { type Option } from "./Phone.svelte";
  import Board from "./Board.svelte";
  const page = galleryPage();
  const params = page.params;
  let option = $state((params.get("o") ?? "1") as Option),
    theme = $state(params.get("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  $effect(() => {
    document.documentElement.dataset.theme = theme;
  });
  const NAMES: [Option, string][] = [
    ["0", "Hoje"],
    ["1", "1 Sem botão"],
    ["2", "2 Alça"],
    ["3", "3 Redondo"],
  ];
</script>

{#if params.has("board")}<Board option={params.get("board") as Option} />
{:else if params.has("state")}<Phone {option} start={params.get("state")!} board {page} />
{:else}
  {#key option}<Phone {option} {page} />{/key}
  <div
    class="fixed inset-x-0 top-0 z-50 flex items-center gap-1 border-b border-hairline bg-background px-2 pt-[env(safe-area-inset-top)] font-sans"
  >
    {#each NAMES as [id, name] (id)}<button
        type="button"
        aria-pressed={option === id}
        class="h-11 min-w-0 flex-1 cursor-pointer truncate rounded-lg text-[13px] font-medium text-muted-foreground aria-pressed:text-foreground aria-pressed:underline aria-pressed:decoration-2 aria-pressed:underline-offset-8"
        onclick={() => (option = id)}>{name}</button
      >{/each}<button
      type="button"
      aria-label={theme === "dark" ? "Tema claro" : "Tema escuro"}
      class="size-11 shrink-0 cursor-pointer rounded-lg text-lg"
      onclick={() => (theme = theme === "dark" ? "light" : "dark")}>◐</button
    >
  </div>
{/if}
