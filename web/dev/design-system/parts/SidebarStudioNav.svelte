<script lang="ts">
  import Avatar from "../../../lib/studio/AvatarTile.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import ProjectIcon from "../../../lib/studio/ProjectIcon.svelte";
  import Sidebar from "../../../lib/studio/Sidebar.svelte";
  import SidebarContent from "../../../lib/studio/SidebarContent.svelte";
  import SidebarFooter from "../../../lib/studio/SidebarFooter.svelte";
  import SidebarHeader from "../../../lib/studio/SidebarHeader.svelte";
  import SidebarMenu from "../../../lib/studio/SidebarMenu.svelte";
  import SidebarMenuButton from "../../../lib/studio/SidebarMenuButton.svelte";
  import SidebarMenuItem from "../../../lib/studio/SidebarMenuItem.svelte";
  import SidebarTrigger from "../../../lib/studio/SidebarTrigger.svelte";
  import type { NavItem, Project } from "./sidebar";
  import SidebarTasks from "./SidebarTasks.svelte";

  /** The sidebar of the app: its places, the projects with their tasks, and the person. */
  const navItems: NavItem[] = [
    { label: "Home", icon: "home-02", active: true },
    { label: "Deco Score", icon: "bar-chart-square-02" },
    { label: "Board", icon: "columns-03" },
    { label: "Library", icon: "folder" },
    { label: "Settings", icon: "settings-02" },
  ];

  const projects: Project[] = [
    {
      name: "Storefront",
      color: "blue",
      icon: "globe-02",
      tasks: ["Fix the checkout banner", "Alt text on product pages"],
    },
    { name: "Blog", color: "purple", icon: "book-open-01", tasks: [] },
    { name: "Sales app", color: "green", icon: "zap", tasks: [] },
  ];
</script>

<Sidebar class="pt-1.5">
  <SidebarHeader
    class="h-12 flex-row items-center gap-1 px-2 py-0 group-data-[state=collapsed]/sidebar:h-auto group-data-[state=collapsed]/sidebar:flex-col"
  >
    <button
      type="button"
      class="hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-1.5 pl-2 group-data-[state=collapsed]/sidebar:flex-none group-data-[state=collapsed]/sidebar:p-0"
    >
      <Avatar fallback="Acme" size="xs" muted />
      <span
        class="min-w-0 flex-1 truncate text-left text-sm font-medium group-data-[state=collapsed]/sidebar:hidden"
      >
        Acme
      </span>
    </button>
    <SidebarTrigger class="group-data-[state=collapsed]/sidebar:mx-auto" />
    <IconButton
      label="New chat"
      class="group-data-[state=collapsed]/sidebar:hidden"
    >
      <Icon icon="message-circle-01" />
    </IconButton>
  </SidebarHeader>
  <SidebarContent class="gap-6 px-2 pt-3 pb-2">
    <SidebarMenu class="gap-1">
      {#each navItems as item (item.label)}
        <SidebarMenuItem>
          <SidebarMenuButton isActive={item.active} tooltip={item.label}>
            <Icon icon={item.icon} />
            <span>{item.label}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      {/each}
    </SidebarMenu>
    <div
      class="flex flex-col gap-2 group-data-[state=collapsed]/sidebar:hidden"
    >
      <p class="text-muted-foreground px-2 text-xs font-medium text-pretty">
        Projects
      </p>
      <SidebarMenu class="gap-1">
        {#each projects as project (project.name)}
          <SidebarMenuItem>
            <SidebarMenuButton tooltip={project.name}>
              <ProjectIcon color={project.color} size="sm">
                <Icon icon={project.icon} />
              </ProjectIcon>
              <span>{project.name}</span>
            </SidebarMenuButton>
            {#if project.tasks?.length}
              <SidebarTasks tasks={project.tasks} />
            {/if}
          </SidebarMenuItem>
        {/each}
        <SidebarMenuItem>
          <SidebarMenuButton class="text-muted-foreground">
            <Icon icon="plus" />
            <span>Add project</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </div>
  </SidebarContent>
  <SidebarFooter class="gap-0.5 px-2 pb-3">
    <div
      class="flex items-center gap-1 group-data-[state=collapsed]/sidebar:flex-col"
    >
      <button
        type="button"
        class="hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg p-1.5"
      >
        <Avatar fallback="Maya Chen" shape="circle" size="xs" />
        <span
          class="min-w-0 flex-1 truncate text-left text-sm group-data-[state=collapsed]/sidebar:hidden"
        >
          Maya Chen
        </span>
      </button>
      <IconButton label="Inbox"><Icon icon="inbox-01" /></IconButton>
    </div>
  </SidebarFooter>
</Sidebar>
