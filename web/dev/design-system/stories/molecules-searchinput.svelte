<script lang="ts">
  import SearchInput from "../../../lib/studio/SearchInput.svelte";

  let { story }: { story: string } = $props();

  let value = $state("");
  const noop = () => {};
</script>

{#if story === "default"}
  <div class="w-72">
    <SearchInput bind:value placeholder="Search connections..." />
  </div>
{:else if story === "searching"}
  <div class="w-72">
    <SearchInput
      value="slack"
      onChange={noop}
      placeholder="Search connections..."
      isSearching
    />
  </div>
{:else if story === "disabled"}
  <div class="w-72">
    <SearchInput
      value=""
      onChange={noop}
      placeholder="Search connections..."
      disabled
    />
  </div>
{/if}
