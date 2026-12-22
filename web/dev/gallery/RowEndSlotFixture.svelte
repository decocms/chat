<script lang="ts">
  // MOCK (branch mock/thread-row-end-slot): the thread row with one slot at the end of its preview line, beside the
  // row of today. The rows are the real ThreadRow. `dev/gallery.html?probe=row-end-slot`:
  //   &style=inbox|room  the Inbox's row (room tile and name) or a room's
  //   &theme=dark        the dark theme
  //   &only=today|number|dot|messages  one column at the page's width (a phone)
  //   &view=phones       four 390px phones side by side
  //   &view=detail       today and A, for a close look and the row under the pointer with its tooltip
  //   &view=axis         the @ flush right (before) and centered on the circles' axis (now)
  import ThreadRow from "../../features/room-sidebar/ThreadRow.svelte";
  import { rowShortcut } from "../../features/room-sidebar/threadRow";
  import { createApplicationCopy } from "../../features/application/copy";
  import { cn } from "../../lib/studio/utils";
  import EndSlot from "./EndSlot.svelte";
  const params = new URL(location.href).searchParams;
  const theme = params.get("theme") === "dark" ? "dark" : "light";
  const style = params.get("style") === "room" ? "room" : "inbox";
  const only = params.get("only");
  const view = params.get("view");
  document.documentElement.dataset.theme = theme;
  const t = createApplicationCopy("pt");
  const me = "ana@example.test";
  const NAMES: Record<string, string> = {
    [me]: "Ana",
    "bruno@example.test": "Bruno",
    "carla@example.test": "Carla",
    "davi@example.test": "Davi",
  };
  type Variant = "today" | "number" | "dot" | "messages";
  const VARIANTS: { id: Variant; title: string; note: string }[] = [
    { id: "today", title: "Hoje", note: "badge e tasks lado a lado" },
    {
      id: "number",
      title: "A: número 1 no círculo",
      note: "1 = thread não lida",
    },
    {
      id: "dot",
      title: "B: bolinha sem número",
      note: "só diz que tem novidade",
    },
    {
      id: "messages",
      title: "C: conta mensagens",
      note: "mensagens não lidas",
    },
  ];
  type State = {
    label: string;
    title: string;
    who: string;
    text: string;
    ago: string;
    tasks: [number, number];
    mention?: boolean;
    unread?: number;
    done?: boolean;
    selected?: boolean;
    agent?: boolean;
    room: string;
  };
  const STATES: State[] = [
    {
      label: "Menção + tasks",
      title: "Página de preços",
      who: "bruno@example.test",
      text: "@Ana, aprova o texto?",
      ago: "2 min",
      tasks: [3, 7],
      mention: true,
      unread: 2,
      room: "Site",
    },
    {
      label: "Não lida + tasks",
      title: "Login no Android",
      who: "carla@example.test",
      text: "Subi a correção",
      ago: "8 min",
      tasks: [2, 5],
      unread: 4,
      agent: true,
      room: "App",
    },
    {
      label: "Só tasks",
      title: "Busca por voz",
      who: "davi@example.test",
      text: "Falta testar no iPhone",
      ago: "25 min",
      tasks: [3, 7],
      room: "App",
    },
    {
      label: "Tasks completas",
      title: "Exportar relatório",
      who: me,
      text: "Tudo pronto",
      ago: "1 h",
      tasks: [5, 5],
      agent: true,
      room: "Dados",
    },
    {
      label: "Nada",
      title: "Ideias para a festa",
      who: "carla@example.test",
      text: "Pode ser na sexta",
      ago: "2 h",
      tasks: [0, 0],
      room: "Geral",
    },
    {
      label: "Thread feita",
      title: "Trocar o logo",
      who: "bruno@example.test",
      text: "No ar",
      ago: "3 h",
      tasks: [4, 4],
      done: true,
      room: "Site",
    },
    {
      label: "Texto longo",
      title: "Migrar o catálogo inteiro para a nova busca antes do Natal",
      who: "davi@example.test",
      text: "Terminei a primeira parte e deixei as dúvidas anotadas no documento",
      ago: "5 h",
      tasks: [12, 14],
      unread: 128,
      room: "Catálogo e busca",
    },
    {
      label: "Selecionada",
      title: "Convite por e-mail",
      who: "carla@example.test",
      text: "@Ana, olha isso?",
      ago: "6 h",
      tasks: [1, 4],
      mention: true,
      unread: 1,
      selected: true,
      room: "App",
    },
  ];
  const badgeOf = (s: State) =>
    s.done
      ? null
      : {
          waits: s.mention ? [{ ref: "m1", text: s.text, author: s.who }] : [],
          count: s.unread ? 1 : 0,
          level: "mentions" as const,
        };
  const shown = VARIANTS.filter((v) => !only || v.id === only);
</script>

{#snippet row(
  s: State,
  variant: Variant,
  digit: number,
  align: "center" | "end" = "center",
)}
  {#snippet end()}{#if variant !== "today"}<EndSlot
        {variant}
        {align}
        badge={badgeOf(s)}
        messages={s.unread ?? 0}
        progress={{ done: s.tasks[0], total: s.tasks[1] }}
        done={!!s.done}
        {t}
      />{/if}{/snippet}
  <ThreadRow
    data-mock-row={`${variant}-${digit}`}
    title={s.title}
    at={1}
    ago={() => s.ago}
    done={!!s.done}
    selected={!!s.selected}
    strong={!!s.unread}
    progress={{ done: s.tasks[0], total: s.tasks[1] }}
    creator={{ author: s.who, agent: s.agent ? { via: "claude" } : null }}
    last={{ author: s.who, text: s.text }}
    about={{ status: s.done ? "done" : "doing" }}
    room={style === "inbox"
      ? { title: s.room, icon: null, lang: "pt" }
      : undefined}
    badge={badgeOf(s)}
    end={variant === "today" ? undefined : end}
    {me}
    name={(email) => NAMES[email] ?? email}
    avatarVersion={() => null}
    shortcut={rowShortcut(digit, true, t)}
    onopen={() => {}}
    {t}
  />
{/snippet}

{#if view === "phones"}
  <main class="flex w-max gap-4 bg-muted p-4 font-sans">
    {#each VARIANTS as v (v.id)}<iframe
        title={v.title}
        src={`?probe=row-end-slot&only=${v.id}&style=${style}&theme=${theme}`}
        class="h-[600px] w-[390px] rounded-lg border border-border"
      ></iframe>{/each}
  </main>
{:else if view === "axis"}
  <main
    class="flex min-h-screen w-full gap-6 bg-sidebar p-3 font-sans text-sidebar-foreground"
  >
    {#each [{ title: "Antes: à direita", align: "end" }, { title: "Agora: centralizado", align: "center" }] as const as v (v.align)}
      <section class="w-60 shrink-0" data-mock-axis={v.align}>
        <h2 class="px-3 pb-1 text-sm font-semibold">{v.title}</h2>
        {#each [0, 1, 2] as i (i)}{@render row(
            STATES[i]!,
            "number",
            i + 1,
            v.align,
          )}{/each}
      </section>
    {/each}
  </main>
{:else if view === "detail"}
  <main
    data-mock-detail
    class="flex min-h-screen w-full gap-3 bg-sidebar p-3 font-sans text-sidebar-foreground"
  >
    {#each [{ title: "Hoje", id: "today" }, { title: "A: número 1 no círculo", id: "number" }] as const as v (v.id)}
      <section class="w-68 shrink-0">
        <h2 class="px-3 pb-1 text-xs font-semibold">{v.title}</h2>
        {#each [0, 1, 2, 3, 7] as i (i)}{@render row(
            STATES[i]!,
            v.id,
            i + 1,
          )}{/each}
      </section>
    {/each}
  </main>
{:else}
  <main
    class={cn(
      "bg-sidebar font-sans text-sidebar-foreground",
      only ? "min-h-screen max-md:bg-background" : "flex w-max gap-3 p-4",
    )}
  >
    {#if !only}
      <div class="w-28 shrink-0 pt-12">
        {#each STATES as s (s.label)}<div
            class="flex h-[60px] items-center text-xs font-medium text-muted-foreground"
          >
            {s.label}
          </div>{/each}
      </div>
    {/if}
    {#each shown as v (v.id)}
      <section class={only ? "w-full" : "w-68 shrink-0"}>
        <header class="flex h-12 flex-col justify-center px-3">
          <h2 class="text-sm font-semibold">{v.title}</h2>
          <p class="text-xs text-muted-foreground">{v.note}</p>
        </header>
        {#each STATES as s, i (s.label)}{@render row(s, v.id, i + 1)}{/each}
      </section>
    {/each}
  </main>
{/if}
