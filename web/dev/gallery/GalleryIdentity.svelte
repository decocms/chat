<script lang="ts">
  import Avatar from "../../lib/components/Avatar.svelte";
  import Badge from "../../lib/studio/Badge.svelte";
  import Card from "../../lib/studio/Card.svelte";
  import CardHeader from "../../lib/studio/CardHeader.svelte";
  import CardTitle from "../../lib/studio/CardTitle.svelte";
  import Separator from "../../lib/studio/Separator.svelte";
  import Skeleton from "../../lib/studio/Skeleton.svelte";

  /** Faces, badges and skeletons. */
</script>

<Card>
  <CardHeader><CardTitle>Identity and feedback</CardTitle></CardHeader>
  <div class="flex items-center gap-3">
    <Avatar
      subject={{ kind: "person", email: "ana@example.com" }}
      size="sm"
    /><Avatar
      subject={{ kind: "person", email: "bruno@example.com" }}
      size="sm"
    /><Avatar
      subject={{ kind: "person", email: "sample@example.com" }}
      size="sm"
    /><Avatar
      subject={{ kind: "agent", via: "claude-opus-5-5" }}
      size="sm"
    /><Avatar subject={{ kind: "agent", via: "codex" }} size="sm" /><span
      class="text-muted-foreground"
      >People are round faces; agents are square marks.</span
    >
  </div>
  <Separator />
  <div class="flex flex-wrap gap-2">
    <Badge>Default</Badge><Badge variant="brand">Selected</Badge><Badge
      class="text-foreground"
      variant="success">Complete</Badge
    ><Badge class="text-foreground" variant="warning">Waiting</Badge><Badge
      class="text-foreground"
      variant="destructive">Failed</Badge
    >
  </div>
  <div class="flex items-center gap-3">
    <Skeleton class="size-9 rounded-full" />
    <div class="flex-1 space-y-2">
      <Skeleton class="h-3 w-3/4" /><Skeleton class="h-3 w-1/2" />
    </div>
  </div>
</Card>
