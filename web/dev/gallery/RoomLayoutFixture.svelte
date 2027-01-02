<script lang="ts">
  import RoomLayout from "../../features/room-layout/RoomLayout.svelte";
  import Button from "../../lib/studio/Button.svelte";
  import Heading from "../../lib/ui/Heading.svelte";
  import Textarea from "../../lib/studio/Textarea.svelte";
  import SetupInstructions from "../../features/agents/SetupInstructions.svelte";
  import ConfirmDialog from "../../lib/components/ConfirmDialog.svelte";
  import { labels, LayoutPage } from "./roomLayout.svelte";
  import RoomLayoutBar from "./RoomLayoutBar.svelte";

  const page = new LayoutPage();
  const view = page.owner.state;
  let docDraft = $state.raw("");
  $effect(() => page.listen());
  const stay = (event: SubmitEvent) => event.preventDefault();
  function overlayWidth(node: HTMLElement) {
    return { destroy: page.owner.bindDocumentWidth(node) };
  }
</script>

{#snippet surface()}<div class="flex min-h-0 flex-1 flex-col gap-2 p-3">
    <Heading level={2}>Document surface</Heading
    >{#if page.docMode === "edit"}<form
        class="flex min-h-0 flex-1 flex-col gap-2"
        onsubmit={stay}
      >
        <label for="layout-doc-draft">Document draft</label><Textarea
          id="layout-doc-draft"
          bind:value={docDraft}
          class="min-h-0 flex-1"
        /><Button onclick={page.cancelEdit}>Cancel document form</Button>
      </form>{:else}<p>Readonly fixture preview</p>{/if}
  </div>{/snippet}

<main
  data-room-layout-fixture
  class="fixed inset-0 grid grid-rows-[auto_minmax(0,1fr)] overflow-hidden bg-background font-sans text-sm text-foreground"
>
  <RoomLayoutBar {page} />
  <div
    data-layout-fixture-room
    class={page.rail
      ? "grid min-h-0 grid-cols-[68px_minmax(0,1fr)]"
      : "grid min-h-0 grid-cols-[0_minmax(0,1fr)]"}
  >
    <div class="overflow-hidden bg-muted">Application rail fixture</div>
    <RoomLayout
      controller={page.owner}
      {labels}
      overlayOpen={page.inboxOpen}
      documentPane={surface}
    >
      {#snippet overlay()}<section
          data-layout-inbox
          class="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_auto] bg-background"
        >
          <div class="p-4">Inbox messages</div>
          <aside
            data-layout-inbox-document
            use:overlayWidth
            class={[
              "min-h-0 overflow-auto bg-card p-4",
              view.current.sidebarCollapsed
                ? "md:animate-room-document-width-closed"
                : "md:animate-room-document-width",
            ]}
          >
            Inbox document
          </aside>
        </section>{/snippet}
      {#snippet sidebar()}<nav
          aria-label="Fixture threads"
          class="space-y-3 p-4"
        >
          <Heading level={2}>Room sidebar</Heading><Button onclick={page.pick}
            >Choose fixture thread</Button
          >
        </nav>{/snippet}
      {#snippet header()}<Heading level={1} class="text-base"
          >{page.tallHeader
            ? "Natural room header wraps across several lines without measuring header CSS properties. ".repeat(
                6,
              )
            : "Natural room header"}</Heading
        >{/snippet}
      {#snippet peek()}<div class="flex gap-1 p-2">
          <Button size="sm" onclick={page.toggleDoc}>Doc tab</Button><Button
            size="sm"
            onclick={page.toggleFiles}>Files tab</Button
          ><span
            data-layout-open-drag
            class="ml-auto flex w-16 items-center justify-center">Drag</span
          >
        </div>{/snippet}
      {#snippet attention()}{#if page.capacity}{#if page.setupAttention}<div
              class="px-4"
            >
              <div
                class="relative rounded-surface border border-border p-3 pr-12"
              >
                <SetupInstructions
                  origin={location.origin}
                  roomId="aabbccdd0011"
                  lang="en"
                />
              </div>
            </div>{/if}{:else}<p class="px-4 py-1">
            Fixed attention row outside the message scroller
          </p>{/if}{/snippet}
      {#snippet chat()}<p>
          Neutral geometry fixture; no room, provider or backend data.
        </p>
        {#each Array.from({ length: 50 }, (_, index) => index) as row (row)}<p
            class="py-2"
          >
            Scrollable fixture line {row}
          </p>{/each}{/snippet}
      {#snippet composer()}<div class="p-2">
          <Textarea aria-label="Fixture composer" />
        </div>{/snippet}
      {#snippet documentToolbar()}<div class="flex gap-1 p-2">
          <Button size="sm" onclick={page.pickDoc}>Desktop Doc</Button><Button
            size="sm"
            onclick={page.pickFiles}>Desktop Files</Button
          >
        </div>{/snippet}
    </RoomLayout>
  </div>
</main>
<ConfirmDialog
  bind:open={page.alertOpen}
  title="Nested layout confirmation"
  description="Public fixture; no mutation."
  confirmLabel="Confirm fixture"
  cancelLabel="Cancel fixture"
  onconfirm={page.confirm}
/>
