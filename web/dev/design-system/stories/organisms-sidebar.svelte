<script lang="ts" module>
  export const layouts = {
    "project-first": "fullscreen",
    default: "fullscreen",
    collapsed: "fullscreen",
    loading: "fullscreen",
  };
</script>

<script lang="ts">
  import Avatar from "../../../lib/studio/AvatarTile.svelte";
  import Sidebar from "../../../lib/studio/Sidebar.svelte";
  import SidebarContent from "../../../lib/studio/SidebarContent.svelte";
  import SidebarGroup from "../../../lib/studio/SidebarGroup.svelte";
  import SidebarGroupContent from "../../../lib/studio/SidebarGroupContent.svelte";
  import SidebarHeader from "../../../lib/studio/SidebarHeader.svelte";
  import SidebarInset from "../../../lib/studio/SidebarInset.svelte";
  import SidebarLayout from "../../../lib/studio/SidebarLayout.svelte";
  import SidebarMenu from "../../../lib/studio/SidebarMenu.svelte";
  import SidebarMenuItem from "../../../lib/studio/SidebarMenuItem.svelte";
  import SidebarMenuSkeleton from "../../../lib/studio/SidebarMenuSkeleton.svelte";
  import SidebarProvider from "../../../lib/studio/SidebarProvider.svelte";
  import TooltipProvider from "../../../lib/studio/TooltipProvider.svelte";
  import SidebarOrgRail from "../parts/SidebarOrgRail.svelte";
  import SidebarProjectNav from "../parts/SidebarProjectNav.svelte";
  import SidebarStudioNav from "../parts/SidebarStudioNav.svelte";

  let { story }: { story: string } = $props();
</script>

{#snippet sidebarDemo(defaultOpen: boolean)}
  <TooltipProvider>
    <div class="h-screen">
      <SidebarProvider {defaultOpen}>
        <SidebarLayout class="bg-sidebar">
          <SidebarStudioNav />
          <SidebarInset class="m-1.5 ml-0 rounded-2xl shadow-edge">
            <header class="flex h-12 items-center gap-2 px-4">
              <span class="text-sm font-medium">Home</span>
            </header>
            <div
              class="text-muted-foreground flex flex-1 items-center justify-center text-sm"
            >
              Page content
            </div>
          </SidebarInset>
        </SidebarLayout>
      </SidebarProvider>
    </div>
  </TooltipProvider>
{/snippet}

{#if story === "project-first"}
  <TooltipProvider>
    <SidebarProvider defaultOpen>
      <div class="bg-sidebar flex h-screen w-full">
        <SidebarOrgRail />
        <SidebarLayout class="bg-sidebar flex-1">
          <SidebarProjectNav />
          <SidebarInset class="m-1.5 ml-0 rounded-2xl shadow-edge">
            <header class="flex h-12 items-center px-4">
              <span class="text-sm font-medium">Today</span>
            </header>
          </SidebarInset>
        </SidebarLayout>
      </div>
    </SidebarProvider>
  </TooltipProvider>
{:else if story === "default"}
  {@render sidebarDemo(true)}
{:else if story === "collapsed"}
  {@render sidebarDemo(false)}
{:else if story === "loading"}
  <div class="h-screen">
    <SidebarProvider defaultOpen>
      <SidebarLayout>
        <Sidebar>
          <SidebarHeader>
            <div class="flex items-center gap-2 p-2">
              <Avatar fallback="Acme Inc" size="xs" />
              <span class="text-sm font-medium">Acme Inc</span>
            </div>
          </SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {#each { length: 6 }, index (index)}
                    <SidebarMenuItem>
                      <SidebarMenuSkeleton showIcon />
                    </SidebarMenuItem>
                  {/each}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
        <SidebarInset>
          <div
            class="flex flex-1 items-center justify-center text-sm text-muted-foreground"
          >
            Page content
          </div>
        </SidebarInset>
      </SidebarLayout>
    </SidebarProvider>
  </div>
{/if}
