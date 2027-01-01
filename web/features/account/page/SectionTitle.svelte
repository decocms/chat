<script lang="ts">
  import Heading from "../../../lib/ui/Heading.svelte";
  let { title }: { title: string } = $props();
</script>

<Heading level={2} class="m-0 px-1 font-sans text-[0.9375rem] font-semibold"
  >{title}</Heading
>
