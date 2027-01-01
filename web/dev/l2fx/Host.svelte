<script lang="ts">
  let { component: C, start, snip }: { component: any; start: any; snip?: boolean } = $props();
  let more = $state.raw<any>({});
  (window as any).__update = (patch: any) => (more = { ...more, ...patch });
  const all = $derived({ ...start, ...more });
</script>

{#snippet tag(x: any)}<i data-snip>{JSON.stringify(x ?? null)}</i>{/snippet}
{#snippet plain()}<p>Um texto transcrito bem longo para medir.</p>{/snippet}
{#if snip}<C {...all} agents={tag} marks={tag} transcript={plain} />{:else}<C {...all} />{/if}
