<script lang="ts">
  import Avatar from "../../../lib/studio/AvatarTile.svelte";
  import Icon from "../../../lib/studio/Icon.svelte";
  import IconButton from "../../../lib/studio/IconButton.svelte";
  import Sidebar from "../../../lib/studio/Sidebar.svelte";
  import SidebarContent from "../../../lib/studio/SidebarContent.svelte";
  import SidebarFooter from "../../../lib/studio/SidebarFooter.svelte";
  import SidebarHeader from "../../../lib/studio/SidebarHeader.svelte";
  import SidebarMenu from "../../../lib/studio/SidebarMenu.svelte";
  import SidebarMenuButton from "../../../lib/studio/SidebarMenuButton.svelte";
  import SidebarMenuItem from "../../../lib/studio/SidebarMenuItem.svelte";
  import SidebarTrigger from "../../../lib/studio/SidebarTrigger.svelte";
  import type { NavItem } from "./sidebar";
  import SidebarFolders from "./SidebarFolders.svelte";

  /** The project-first sidebar: its places, the folders of projects, and the person. */
  const destinations: NavItem[] = [
    { label: "Today", icon: "home-02", active: true },
    { label: "Tasks", icon: "columns-03" },
    { label: "Agents", icon: "zap" },
    { label: "Library", icon: "folder" },
  ];
</script>

<Sidebar class="pt-1.5">
  <SidebarHeader class="h-12 flex-row items-center gap-1 px-2 py-0">
    <button
      type="button"
      class="hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg py-1.5 pr-1.5 pl-2 text-sm font-medium"
    >
      <span class="truncate">Acme</span>
      <Icon
        icon="chevron-selector-vertical"
        class="text-muted-foreground size-3.5"
      />
    </button>
    <SidebarTrigger />
    <IconButton label="New chat"><Icon icon="message-circle-01" /></IconButton>
  </SidebarHeader>
  <SidebarContent class="gap-6 px-2 pt-3 pb-2">
    <SidebarMenu class="gap-1">
      {#each destinations as item (item.label)}
        <SidebarMenuItem>
          <SidebarMenuButton isActive={item.active} tooltip={item.label}>
            <Icon icon={item.icon} />
            <span>{item.label}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      {/each}
    </SidebarMenu>
    <SidebarFolders />
  </SidebarContent>
  <SidebarFooter class="px-2 pb-3">
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg p-1.5"
      >
        <Avatar fallback="Maya Chen" shape="circle" size="xs" />
        <span class="min-w-0 flex-1 truncate text-left text-sm">
          Maya Chen
        </span>
      </button>
      <IconButton label="Settings"><Icon icon="settings-02" /></IconButton>
      <IconButton label="Inbox"><Icon icon="inbox-01" /></IconButton>
    </div>
  </SidebarFooter>
</Sidebar>
