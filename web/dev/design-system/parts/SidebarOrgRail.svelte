<script lang="ts">
  import Avatar from "../../../lib/studio/AvatarTile.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";

  /** The rail of organizations beside the project-first sidebar. */
  const orgs = [
    { name: "Acme", active: true },
    { name: "Casa Aurora" },
    { name: "Northwind" },
  ];
</script>

<nav
  aria-label="Organizations"
  class="bg-sidebar flex w-16 shrink-0 flex-col items-center gap-1.5 pt-3 pb-2"
>
  {#each orgs as org (org.name)}
    <div class="relative flex w-full justify-center">
      {#if org.active}
        <span
          aria-hidden="true"
          class="bg-foreground absolute top-1.5 left-0 h-6 w-1 rounded-r-full"
        ></span>
      {/if}
      <button
        type="button"
        aria-label={org.name}
        aria-current={org.active || undefined}
        class="focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 cursor-pointer rounded-xl"
      >
        <Avatar fallback={org.name} muted size="base" class="size-9" />
      </button>
    </div>
  {/each}
  <IconButton label="New organization" size="icon" class="size-9">
    <Icon icon="plus" />
  </IconButton>
</nav>
