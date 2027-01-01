<script lang="ts">
  import TooltipProvider from "../../lib/studio/TooltipProvider.svelte";
  import Host from "./Host.svelte";
  let c = $state.raw<any>(null);
  export const set = (x: any) => { c = x; };
</script>
<TooltipProvider><div class="w-72 bg-sidebar p-2">{#if c}{#key c.owner}<Host {...c} />{/key}{/if}</div></TooltipProvider>
