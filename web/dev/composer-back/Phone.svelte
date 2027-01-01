<script lang="ts" module>
  // The mic shows; the mock has no recording.
  if (!navigator.mediaDevices)
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: () => Promise.reject(new DOMException("mock", "NotAllowedError")) },
    });
</script>

<script lang="ts">
  import { flushSync, tick, untrack } from "svelte";
  import type { Room } from "../../../shared/room";
  import type { ChatMessage } from "../../app/chatTypes";
  import Chat from "../../features/chat/Chat.svelte";
  import Composer from "../../features/composer/Composer.svelte";
  import { createComposerDrafts } from "../../features/composer/drafts";
  import PhoneBarRow from "../../features/phone-bar/PhoneBarRow.svelte";
  import { PILL, PILL_FOOT, PILL_WIDTH } from "../../features/phone-bar/look";
  import { barLine, draftText } from "../../features/phone-bar/model";
  import DrawerHandle from "../../lib/studio/DrawerHandle.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import { chatActions, chatBridge, noop } from "../gallery/fixture";
  import Keyboard from "./Keyboard.svelte";

  export type Option = "0" | "1" | "2" | "3";
  // MOCK, not for main: three ways back from the composer to the bar, on the real bar, composer and chat.
  let {
    option,
    start = "rest",
    board = false,
    page,
  }: {
    option: Option;
    start?: string;
    /** A frame of the picture: a drawn keyboard, no focus. */
    board?: boolean;
    page: {
      params: URLSearchParams;
      language: "pt" | "en";
      t: (text: string, vars?: Record<string, string | number>) => string;
    };
  } = $props();

  const me = "ana@example.test",
    bia = "bia@example.test",
    caio = "caio@example.test",
    thread = "lancamento",
    title = "Lançamento de janeiro",
    DRAFT = "Vou revisar hoje à tarde";
  let id = 100;
  const said = (author: string, text: string): ChatMessage =>
    ({
      id: ++id,
      thread: "main",
      author,
      text,
      ts: new Date().setHours(9, id - 60, 0, 0),
      files: [],
    }) as unknown as ChatMessage;
  let messages = $state.raw([
    said(bia, "Subi a nova versão da página inicial. O topo agora carrega primeiro e as imagens entram depois."),
    said(caio, "Ficou ótimo! Testei no meu telefone e abriu na hora."),
    said(bia, "Falta só o texto do banner. Ana, você prefere “Tudo novo para janeiro” ou “Comece o ano leve”?"),
    said(me, "Comece o ano leve 💛"),
    said(caio, "Gostei também. Atualizo o banner e aviso aqui quando estiver no ar."),
    said(bia, "Perfeito. Depois disso a gente fecha a lista e manda para revisão."),
  ]);
  const room = $derived({
    id: "sala",
    me,
    book: { id: "sala", title: "Produto", owner: me },
    members: [me, bia, caio],
    online: [],
    names: {},
    messages,
    typing: {},
    suggestions: [],
    epics: [],
    acks: [],
    receipts: [],
  } as unknown as Room);
  const vb = untrack(() => chatBridge(page, { [me]: "Ana Souza", [bia]: "Bia Ramos", [caio]: "Caio Reis" }));
  const t = untrack(() => page.t);
  const actions = chatActions();
  const drafts = createComposerDrafts();
  const entry = drafts.entry({ account: me, roomId: "sala", thread: "main" });
  const draft = entry.state;
  const never = () => new Promise<never>(noop);

  let open = $state(false),
    returned = $state(false),
    drag = $state(0),
    dragging = $state(false),
    foot = $state<HTMLElement | null>(null),
    scroller = $state<HTMLElement | null>(null),
    openedAt = 0,
    said2 = $state("");
  const text = $derived(draftText({ text: $draft.text, quotes: 0, attachments: [], voice: false }));
  const line = $derived(barLine({ waiting: false, draft: text, normal: "Produto · 0 de 2 tarefas" }, t));
  const filled = $derived(/\S/.test($draft.text));
  const field = () => foot?.querySelector<HTMLTextAreaElement>("[data-composer-field] textarea");

  function wake() {
    if (open) return;
    flushSync(() => (open = true));
    openedAt = performance.now();
    if (!board) {
      field()?.focus();
      try {
        history.pushState({ composer: 1 }, "");
      } catch {}
    }
    void end();
  }
  function shut(fromHistory = false) {
    if (!open) return;
    field()?.blur();
    open = false;
    returned = true;
    drag = 0;
    dragging = false;
    said2 = filled ? "Caixa de mensagem fechada. O rascunho ficou." : "Caixa de mensagem fechada.";
    if (!fromHistory && !board && history.state?.composer) history.back();
    if (!coarse) void tick().then(() => foot?.querySelector<HTMLElement>("[data-phone-bar-write]")?.focus({ preventScroll: true }));
  }
  const end = async () => {
    await tick();
    scroller?.scrollTo({ top: scroller.scrollHeight });
  };
  $effect(() => {
    void messages;
    void keyboard;
    void open;
    void end();
  });

  // The height that the phone's keyboard leaves.
  let height = $state(window.innerHeight),
    top = $state(0);
  const coarse = matchMedia("(pointer: coarse)").matches;
  let tallest = window.innerHeight,
    wasUp = false;
  $effect(() => {
    const view = window.visualViewport;
    if (!view || untrack(() => board)) return;
    const read = () => {
      height = view.height;
      top = view.offsetTop;
      tallest = Math.max(tallest, view.height);
      const up = tallest - view.height > 140;
      // Option 1: the keyboard goes, and the field goes back to the bar with it.
      if (wasUp && !up && option === "1" && open) shut();
      wasUp = up;
    };
    read();
    view.addEventListener("resize", read);
    view.addEventListener("scroll", read);
    return () => {
      view.removeEventListener("resize", read);
      view.removeEventListener("scroll", read);
    };
  });
  const keyboard = $derived(open && (board || !coarse));

  // The state a frame starts in.
  $effect(() => {
    untrack(() => {
      if (start === "rest") return;
      if (start !== "draft") wake();
      if (start !== "open") entry.edit(option === "3" && start === "back" ? "" : DRAFT);
      if (start === "typed") entry.edit(DRAFT);
      if (start === "back" && (option === "1" || option === "2")) drag = 26;
    });
  });

  // The swipe down: 1 on the whole field, 2 on its top strip.
  let from = 0;
  function down(event: PointerEvent) {
    if (!open || (option !== "1" && option !== "2")) return;
    from = event.clientY;
    dragging = true;
  }
  function move(event: PointerEvent) {
    if (!dragging) return;
    drag = Math.max(0, event.clientY - from);
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (drag > 36) shut();
    else drag = 0;
  }
  /** 1 and 3: a tap on the conversation, where there is nothing to press. */
  function chatTap(event: MouseEvent) {
    if (!open || option === "0" || performance.now() - openedAt < 300) return;
    if ((event.target as Element).closest("a,button,[role=button],input")) return;
    shut();
  }
  function send() {
    const words = $draft.text.trim();
    if (!words) return;
    messages = [...messages, said(me, words)];
    entry.edit("");
    if (!board) field()?.focus();
  }
  const request = (async (command: { t: string; text?: string }) => {
    if (command.text) messages = [...messages, said(me, command.text)];
    return { ok: true };
  }) as never;
</script>

<svelte:window
  onpopstate={() => shut(true)}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={(event) => event.key === "Escape" && shut()}
/>

<div
  class="fixed inset-x-0 overflow-hidden bg-background font-sans text-sm text-foreground"
  style="top:{top}px;height:{height}px;--phone-bar:{open && option === '2' ? 116 : 80}px"
>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    bind:this={scroller}
    class="h-full overflow-y-auto overscroll-contain px-1 pt-14"
    style="padding-bottom:calc(var(--phone-bar) + {keyboard ? 'var(--keys)' : '0px'})"
    onclick={chatTap}
  >
    <div class="flex min-h-full flex-col justify-end">
      <Chat {room} thread="main" list={messages} {vb} {actions} onloadolder={noop} rum={false} />
    </div>
  </div>

  <div
    bind:this={foot}
    class="pointer-events-none absolute inset-x-0 z-10"
    style="bottom:{keyboard ? 'var(--keys)' : '0px'}"
  >
    {#if !open}
      <PhoneBarRow
        {t}
        {title}
        {line}
        pencil={{ label: t("Escrever mensagem"), draft: text !== null }}
        onplace={noop}
        onwrite={wake}
        returns={returned}
      />
    {/if}
    <!-- The composer stays in the page, as in the app. -->
    <div class={["pt-2", open ? (coarse && !board ? "pb-2" : keyboard ? "pb-2" : PILL_FOOT) : "hidden"]}>
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        data-option={option}
        onpointerdown={option === "1" ? down : undefined}
        class={[
          "pointer-events-auto relative bg-background",
          PILL,
          PILL_WIDTH,
          !dragging && "transition-[translate,opacity] duration-200 ease-[var(--vb-ease-out-cubic)] motion-reduce:transition-none",
          "[&_[data-composer]]:w-full [&_[data-composer]]:shadow-none [&_[data-composer]]:outline-0 [&_[data-composer]]:animate-none",
          option !== "0" && "[&_[data-composer-close]]:sr-only [&_[data-composer-close]]:focus-visible:not-sr-only [&_[data-chat-box]>div]:pl-1.5!",
          option === "3" && "[&_[data-chat-box]>div]:pr-14! [&_[data-composer-send]]:hidden!",
          option === "3" && filled && "[&_[data-voice-record]]:hidden!",
          option === "1" && "touch-none",
        ]}
        style="translate:0 {option === '1' || option === '2' ? drag : 0}px"
      >
        {#if option === "2"}<button
            type="button"
            aria-label="Fechar a caixa de mensagem"
            class="relative flex w-full cursor-pointer touch-none flex-col items-center gap-1 rounded-t-[1.875rem] pt-2 before:absolute before:inset-x-0 before:-top-2 before:h-3"
            onpointerdown={down}
            onclick={() => drag < 5 && shut()}
            ><span class="h-1 w-10 rounded-full bg-muted-foreground/40"></span><span
              class="flex h-5 items-center gap-1 text-xs font-medium text-muted-foreground"
              >{title}<Icon icon="chevron-down" size={14} /></span
            ></button
          >{/if}
        <Composer
          {room}
          thread="main"
          {vb}
          {drafts}
          navigate={noop}
          upload={never}
          speechFactory={null}
          {request}
          rest={{ on: !open, wake, close: () => shut() }}
        />
        {#if option === "3"}<button
            type="button"
            aria-label={filled ? t("Enviar") : "Fechar a caixa de mensagem"}
            class={[
              "absolute right-2 bottom-2 flex size-11 cursor-pointer items-center justify-center rounded-full transition-[background-color,color] duration-150 motion-reduce:transition-none",
              filled ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground",
            ]}
            onpointerdown={(event) => event.preventDefault()}
            onclick={() => (filled ? send() : performance.now() - openedAt > 400 && shut())}
            >{#key filled}<Icon
                icon={filled ? "arrow-up" : "x"}
                size={20}
                class="size-5 animate-in duration-150 zoom-in-75 motion-reduce:animate-none"
              />{/key}</button
          >{/if}
      </div>
    </div>
  </div>
  <p role="status" class="sr-only">{said2}</p>
  {#if keyboard}<Keyboard />{/if}
  {#if board && start === "back"}<span
      class={[
        "pointer-events-none absolute z-30 size-12 rounded-full border-2 border-brand-purple bg-brand-purple/30",
        option === "0" && "bottom-[calc(var(--keys)+0.85rem)] left-4",
        option === "1" && "bottom-[calc(var(--keys)-2.4rem)] left-1/2",
        option === "2" && "bottom-[calc(var(--keys)+0.6rem)] left-1/2 -translate-x-1/2",
        option === "3" && "right-5.5 bottom-[calc(var(--keys)+0.85rem)]",
      ]}
    ></span>{/if}
</div>

<style>
  :global(:root) {
    --keys: 291px;
  }
</style>
