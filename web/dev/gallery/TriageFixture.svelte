<script lang="ts">
  import ComposerSlot from "../../features/composer/ComposerSlot.svelte";
  import SmartBrief from "../../features/smart-inbox/SmartBrief.svelte";
  import AvatarTile from "../../lib/studio/AvatarTile.svelte";
  import { galleryPage } from "./fixture";
  import { triagePage } from "./triage";
  // chat's summary of the day in the Inbox, with test data and a port that answers at once, for the triage's
  // screenshots and design review (`dev/gallery.html?probe=triage&theme=dark&lang=en`): the frame as the app draws
  // it (rail, sidebar, the "chat" conversation), so "Triar agora" opens the focus mode over it. `?state=` starts the
  // summary somewhere else: `end` ("Tudo em dia"), `endline` (it, once seen: one line), `continue` (left midway:
  // "Continuar triagem"). `?dismissed=1`: what you dismissed today ("N dispensadas · ver"). `?arrive=1`: the summary
  // built again after your first action has a new answer in the first thread and one new thread (the continuous queue).
  // `?arrive=batch`: built again as the triage opens, with a newer line in a "parece concluída" thread and a new ask in
  // a "parada" one (what "Concluir todas" and "Dispensar N paradas" settled). `?undo=fail`: "Desfazer" is refused.
  const page = galleryPage();
  const { t } = page;
  const { brief, message, port, vb } = triagePage(page);
  const rows = [
    "Plano do Q1: qual canal entra primeiro",
    "Preço do plano anual",
    "Paridade do layout",
    "Review #1308",
  ];
</script>

<div
  class="grid h-dvh grid-cols-[minmax(0,1fr)] bg-sidebar font-sans text-sm text-foreground md:grid-cols-[68px_minmax(0,1fr)]"
>
  <nav class="hidden flex-col items-center gap-3 py-4 md:flex">
    {#each ["Produto", "Loja", "Time"] as room (room)}<AvatarTile
        fallback={room}
        size="md"
      />{/each}
  </nav>
  <div
    class="flex min-h-0 overflow-hidden bg-background md:my-2 md:mr-2 md:rounded-surface md:shadow-edge"
  >
    <aside
      class="hidden w-[273px] shrink-0 flex-col gap-1 border-r border-border bg-sidebar p-2 md:flex"
    >
      {#each ["chat", ...rows] as title (title)}<div
          class="flex items-center gap-2.5 rounded-lg px-2 py-2 first:bg-sidebar-accent"
        >
          <AvatarTile fallback={title} shape="circle" size="sm" /><span
            class="truncate">{title}</span
          >
        </div>{/each}
    </aside>
    <main class="flex min-w-0 flex-1 flex-col">
      <header
        class="flex h-13 shrink-0 items-center gap-2.5 border-b border-border px-4"
      >
        <span class="font-medium">chat</span>
      </header>
      <!-- mt-auto, not justify-end: a summary taller than a phone still scrolls to its top. -->
      <div class="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div class="mx-auto mt-auto flex w-full max-w-190 gap-3 px-4 py-4">
          <AvatarTile fallback="chat" shape="circle" size="sm" />
          <div class="min-w-0 flex-1">
            <div class="text-xs leading-5 text-muted-foreground">
              <b class="text-sm font-medium text-foreground">chat</b> 08:00
            </div>
            <SmartBrief
              brief={brief.current}
              {message}
              roomId="inbox"
              {port}
              {vb}
            />
          </div>
        </div>
      </div>
    </main>
  </div>
</div>
<ComposerSlot {t} place="foot" class="fixed bottom-4 z-60" />
