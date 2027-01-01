<script lang="ts">
  /** A row's two lines: the pin's name and what it is. */
  let { label, detail }: { label: string; detail: string } = $props();
</script>

<span class="flex min-w-0 flex-1 flex-col gap-0.5 text-left" data-pin-text
  ><span class="h-5 min-w-0 truncate text-[13px] leading-5 font-medium"
    >{label}</span
  ><span
    class="h-[18px] min-w-0 truncate text-xs leading-[18px] font-normal text-muted-foreground"
    >{detail}</span
  ></span
>
