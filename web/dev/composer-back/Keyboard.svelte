<script lang="ts">
  // A drawn keyboard: for the pictures, and for a computer that has none on screen.
  const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
</script>

<div
  aria-hidden="true"
  class="absolute inset-x-0 bottom-0 z-20 flex h-(--keys) flex-col gap-2.5 bg-secondary px-1 pt-3 select-none"
>
  {#each ROWS as row, index (row)}<div class="flex justify-center gap-1.5">
      {#if index === 2}<span class="mr-1.5 flex h-10.5 w-10 items-center justify-center rounded-md bg-accent">⇧</span>{/if}
      {#each row as key (key)}<span
          class="flex h-10.5 w-8 items-center justify-center rounded-md bg-background text-xl shadow-xs"
          >{key}</span
        >{/each}
      {#if index === 2}<span class="ml-1.5 flex h-10.5 w-10 items-center justify-center rounded-md bg-accent">⌫</span>{/if}
    </div>{/each}
  <div class="flex gap-1.5 px-0.5">
    <span class="flex h-10.5 w-22 items-center justify-center rounded-md bg-accent text-sm">123</span>
    <span class="flex h-10.5 flex-1 items-center justify-center rounded-md bg-background text-sm shadow-xs">espaço</span>
    <span class="flex h-10.5 w-22 items-center justify-center rounded-md bg-accent text-sm">retorno</span>
  </div>
</div>
