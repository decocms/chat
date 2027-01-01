<script lang="ts">
  import Icon from "../../../lib/studio/Icon.svelte";
  import ProjectIcon from "../../../lib/studio/ProjectIcon.svelte";
  import SidebarMenu from "../../../lib/studio/SidebarMenu.svelte";
  import SidebarMenuButton from "../../../lib/studio/SidebarMenuButton.svelte";
  import SidebarMenuItem from "../../../lib/studio/SidebarMenuItem.svelte";
  import type { Project } from "./sidebar";

  /** The folders of projects in the project-first sidebar. */
  const folders: { name: string; projects: Project[] }[] = [
    {
      name: "Pinned",
      projects: [
        { name: "Storefront", color: "blue", icon: "globe-02", waiting: true },
      ],
    },
    {
      name: "Marketing",
      projects: [
        { name: "Blog", color: "purple", icon: "book-open-01" },
        { name: "Landing pages", color: "red", icon: "rocket-01" },
      ],
    },
  ];
</script>

{#each folders as folder (folder.name)}
  <div class="flex flex-col gap-1">
    <div class="flex h-6 items-center gap-1 px-2">
      <span class="text-muted-foreground text-xs font-medium">
        {folder.name}
      </span>
      <Icon icon="chevron-down" class="text-muted-foreground size-3" />
    </div>
    <SidebarMenu class="gap-1">
      {#each folder.projects as project (project.name)}
        <SidebarMenuItem>
          <SidebarMenuButton tooltip={project.name}>
            <ProjectIcon color={project.color} size="sm">
              <Icon icon={project.icon} />
            </ProjectIcon>
            <span class="flex-1">{project.name}</span>
            {#if project.waiting !== undefined}
              <span
                aria-label="1 waiting on you"
                class="bg-warning mr-1 size-2 rounded-full"
              ></span>
            {/if}
          </SidebarMenuButton>
        </SidebarMenuItem>
      {/each}
    </SidebarMenu>
  </div>
{/each}
