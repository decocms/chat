<script lang="ts">
  import Button from "../../lib/studio/Button.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import EmptyState from "../../lib/components/EmptyState.svelte";
  import ErrorState from "../../lib/components/ErrorState.svelte";
  import LoadingState from "../../lib/components/LoadingState.svelte";

  /** Nothing to show, loading, and an error. */
  let { onstatus }: { onstatus: (status: string) => void } = $props();
  const explore = () => onstatus("Empty state action completed");
  const retry = () => onstatus("Retry requested");
</script>

<Card>
  <CardHeader><CardTitle>Empty states</CardTitle></CardHeader><EmptyState
    title="Nothing waiting for you"
    description="New requests and tasks in review will appear here."
    ><Button variant="outline" onclick={explore}>Explore rooms</Button
    ></EmptyState
  ></Card
>
<Card>
  <CardHeader><CardTitle>Status feedback</CardTitle></CardHeader><LoadingState
    label="Saving changes"
  /><ErrorState
    title="Could not save changes"
    description="Your draft is still available."
    retryLabel="Try again"
    onretry={retry}
  /></Card
>
