<script lang="ts">
  // The Inbox list's one loading state (Gimenes, df22340d msg 4121): the list draws it until its first page, and the
  // computer's shell draws it where the list will be before your account answers (AppShell), so a load shows one
  // skeleton, never a spinner and then this. Its rows are the room's list's (InboxSkeleton).
  import InboxSkeleton from "../room-sidebar/InboxSkeleton.svelte";
  let { label }: { label: string } = $props();
</script>

<div data-thread-inbox-loading role="status" aria-label={label}>
  <InboxSkeleton rows={4} />
</div>
