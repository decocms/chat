<script module lang="ts">
  /** The last room and thread a composer mounted for (`me:room:thread`). */
  let lastEntered = "";
</script>

<script lang="ts">
  import { roomIconUrl } from "../../../shared/avatar";
  import Avatar from "../../lib/components/Avatar.svelte";
  import { visibleMessage } from "../chat/privacy";
  import { isBot, lastEditable } from "../chat/model";
  import { startEditing } from "../chat/editing";
  import { roomHasThread } from "../../../shared/call";
  import {
    COMPOSER_CLOSE,
    COMPOSER_OPEN,
    COMPOSER_COVERS,
    COMPOSER_FRAME,
    COMPOSER_REST,
  } from "./shape";
  import ComposerSlot from "./ComposerSlot.svelte";
  import { foldHandle } from "../../../shared/mention";
  import { browserSpeech } from "./speech";
  import { browserFireCapture } from "./fireAudio";
  import type { VoiceIssue, VoiceRecording } from "../voice/recorder";
  import { VOICE_MAX_MS } from "../../../shared/composition";
  import { onDestroy, onMount, untrack } from "svelte";
  import { get } from "svelte/store";
  import { snackbar } from "../snackbar/store";
  import { MOBILE_QUERY } from "../../lib/breakpoints";
  import type { ComposerProps } from "./types";
  import type { PendingAttachment } from "./model";
  import {
    knownMention,
    mentionInvitesIn,
    mentionPicks,
    emojiTyped,
    roomPicks,
    roomReference,
    roomLinks,
    mentionFieldLinks,
    mentionInsert,
    appLinksIn,
    quoteSnippet,
    composerError,
    composerLine,
    composedText,
    goesAsFile,
  } from "./model";
  import Button from "../../lib/studio/Button.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import Spinner from "../../lib/studio/Spinner.svelte";
  import Icon from "../../lib/studio/Icon.svelte";
  import Chip from "../../lib/studio/Chip.svelte";
  import OrphanDrafts from "./OrphanDrafts.svelte";
  import ChatField from "./ChatField.svelte";
  import { linkResolver } from "../rich-text/linkResolver";
  import { dialogLayer } from "./restDialog.svelte";
  import PollCreateDialog from "./PollCreateDialog.svelte";
  import ComposerMenuItems from "./ComposerMenuItems.svelte";
  import MentionOptions from "./MentionOptions.svelte";
  import AttachmentCards from "./AttachmentCards.svelte";
  import { createTypingSender, typingLine } from "./typing";
  import TypingLine from "./TypingLine.svelte";
  import { previewImage } from "../../../shared/composition";
  let {
    room,
    thread,
    vb,
    drafts,
    request,
    upload,
    navigate,
    agents = [],
    agentsByFull = {},
    rooms = [],
    colleagues = [],
    hidden = false,
    placeholder,
    typing = [],
    sendTyping,
    speechFactory,
    mediaFactory,
    voice: voicePort,
    voiceMessages = true,
    onvoiceback,
    onsend,
    suggestions = "field",
    needs = [],
    card,
    answering = false,
    covered = false,
    schedule,
    rest,
  }: ComposerProps = $props();
  const entry = untrack(() =>
    drafts.entry({ account: room.me, roomId: room.id, thread }),
  );
  const draft = entry.state;
  const uid = $props.id();
  // Yours to the others (typing.start / typing.end); a refused or lost one only shows less.
  const typingSender = untrack(() =>
    createTypingSender(thread, (command) => sendTyping?.(command)),
  );
  const typingNow = $derived(typingLine(typing, vb.t));
  let dictating = $state(false),
    refining = $state(false),
    voiceWaiting = $state(false),
    voiceIssue = $state("");
  // Nothing under the composer (warnings pass 2): a draft's error and the mic's are results in the slot, once each
  // time they change. The send that failed stays in the thread ("Não enviada"). `field`: while you write an answer, they
  // are the detail of its row (slotMachine.ts `note`).
  let shownError = "";
  $effect(() => {
    const error = $draft.error;
    if (error === shownError) return;
    shownError = error;
    if (!composerLine(error)) return;
    untrack(() =>
      snackbar.show("generic", undefined, composerError(error, vb.t), {
        field: true,
      }),
    );
  });
  $effect(() => {
    const issue = voiceIssue;
    if (!issue) return;
    untrack(() =>
      snackbar.show(
        "generic",
        undefined,
        vb.t(
          issue === "not-allowed"
            ? "Sem acesso ao microfone."
            : issue === "invalid-result"
              ? "O ditado parou."
              : "Não deu para ditar.",
        ),
        { ms: issue === "invalid-result" ? 4_000 : undefined, field: true },
      ),
    );
  });
  let active = true,
    field = $state<ChatField | null>(null),
    textarea = $state<HTMLTextAreaElement | null>(null),
    fileInput = $state<HTMLInputElement | null>(null),
    root = $state<HTMLElement | null>(null),
    poll = $state(false),
    dragging = $state(false),
    caret = $state(0),
    selectionEnd = $state(0),
    pickAt = $state(0),
    mentionClosed = $state(false);
  const ownedSpeechFactory = untrack(() =>
    speechFactory === undefined ? browserSpeech(window) : speechFactory,
  );
  const ownedCaptureFactory = untrack(() =>
    mediaFactory === undefined ? browserFireCapture(window) : mediaFactory,
  );
  const voiceFactory = untrack(() =>
    !voiceMessages || mediaFactory === null
      ? null
      : (browserFireCapture(window, true) ?? null),
  );
  const keptVoice = entry.keptVoice,
    unsent = entry.outbox;
  const VOICE_ISSUES: Record<VoiceIssue, string> = {
    denied: "Sem acesso ao microfone.",
    "no-mic": "Nenhum microfone encontrado.",
    failed: "Não deu para gravar.",
    short: "Gravação curta demais.",
    limit: "A gravação chegou ao limite de {n} minutos.",
  };
  // What a voice message's send reads. The props of a composer that is gone can be gone too, and a recording closes its
  // file after that when you leave at once.
  const voiceWords = () => ({
    name: vb.t("voz"),
    lang: vb.locale?.split("-")[0] || "pt",
    back: onvoiceback,
  });
  let words = untrack(voiceWords);
  $effect(() => {
    words = voiceWords();
  });
  /** Not fenced by `canInteract`: a recording that ends after you left the thread is kept, never dropped. */
  function sendVoice(recording: VoiceRecording) {
    const two = (value: number) => String(value).padStart(2, "0"),
      now = new Date(),
      name = `${words.name}-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`,
      type = recording.blob.type;
    if (active) onsend?.();
    if (
      !entry.sendVoice(recording, {
        name: `${name}.${/mp4/.test(type) ? "m4a" : /ogg/.test(type) ? "ogg" : "webm"}`,
        textName: `${name}.md`,
        lang: words.lang,
        back: words.back,
      })
    )
      keptVoice.set(recording);
  }
  const ownedVoicePort = untrack(() => voicePort);
  const transcribe = ownedVoicePort
    ? (audio: Blob, signal: AbortSignal) =>
        ownedVoicePort.transcribe(audio, signal)
    : undefined;
  const detachVoice = untrack(() =>
    ownedVoicePort?.beforeLeave(() => field?.cancel()),
  );
  let previews: readonly { id: number; file: File; url: string }[] = [];
  const allowed = $derived(
    $draft.error !== "draft-limit" &&
      entry.available() &&
      room.members.includes(room.me) &&
      roomHasThread(room, thread),
  );
  const reply = $derived(
    $draft.replyId
      ? [...room.messages, ...(room.origins || [])].find(
          (message) =>
            message.id === $draft.replyId &&
            message.thread === thread &&
            visibleMessage(room, message),
        )
      : undefined,
  );
  const mentions = $derived(
    !hidden && !mentionClosed
      ? mentionPicks(
          $draft.text,
          caret,
          room,
          vb.knownNames,
          agents,
          colleagues,
        )
      : null,
  );
  // Over the room's limit the text goes as a .md file (drafts.ts submit): a quiet line says so, not an error.
  const asFile = $derived(goesAsFile(composedText($draft)));
  // The people picked with "Convidar" in this draft (@handle → email): the send brings the ones still named in.
  let invitePicks = $state(new Map<string, string>());
  // Any link to this app in the draft asks the chat's resolver where it goes, so the field draws its chip (the plain
  // link shows until the answer comes). A link still being typed at the end of the text waits for what comes after
  // it; a paste or a drop asks at once.
  /** "Programar envio": why what is in the box cannot wait for a time, or nothing. */
  const scheduleOff = $derived(
    answering
      ? vb.t("responda agora")
      : $draft.attachments.length
        ? vb.t("sem anexos por enquanto")
        : asFile
          ? vb.t("texto longo demais")
          : /\S/.test(composedText($draft)) || schedule?.count
            ? undefined
            : vb.t("escreva antes"),
  );
  async function scheduleAt(at: number): Promise<string | null> {
    if (!canInteract() || scheduleOff) return scheduleOff ?? "";
    typingSender.stop();
    const invite = mentionInvitesIn($draft.text, invitePicks, room);
    const refused = await entry.schedule(at, { invite });
    if (refused) return composerError(refused, vb.t);
    if (!active) return null;
    if (invite.length) invitePicks = new Map();
    schedule?.scheduled(at);
    // On a touch screen the focus opens the keyboard over the messages.
    if (!window.matchMedia("(pointer: coarse)").matches) void field?.focus();
    return null;
  }
  $effect(() => schedule?.attach(scheduleAt));
  let linkText = "";
  $effect(() => {
    const text = $draft.text,
      grew = text.length - linkText.length > 1;
    linkText = text;
    untrack(() => {
      for (const { end, link } of appLinksIn(text, window.location.href))
        if (end < text.length || grew) linkResolver.request(link, room);
    });
  });
  // `#sal` suggests rooms and this room's threads, `:sho` emoji, the same way `@par` suggests people (same list,
  // keys and close rules).
  const places = $derived(
    !hidden && !mentionClosed && !mentions
      ? roomPicks($draft.text, caret, rooms, room, window.location.origin)
      : null,
  );
  const emojis = $derived(
    !hidden && !mentionClosed && !mentions && !places
      ? emojiTyped($draft.text, caret)
      : null,
  );
  const items = $derived(
    mentions?.items || places?.items || emojis?.items || [],
  );
  const selected = $derived(items.length ? pickAt % items.length : 0);
  $effect(() => {
    if (hidden) {
      poll = false;
      mentionClosed = true;
    }
  });
  $effect(() => {
    const snapshot = room,
      send = request,
      put = upload;
    untrack(() => entry.sync(snapshot, send, put));
  });
  $effect(() => {
    const items = $draft.attachments;
    untrack(() => {
      const kept = previews.filter(({ id, file }) =>
        items.some((item) => item.id === id && item.file === file),
      );
      for (const preview of previews)
        if (!kept.includes(preview)) URL.revokeObjectURL(preview.url);
      previews = kept;
    });
  });
  function preview(item: PendingAttachment) {
    if (item.meta && previewImage(item.type))
      return `/api/books/${encodeURIComponent(room.id)}/files/${encodeURIComponent(item.meta.id)}`;
    if (!item.file || !previewImage(item.type)) return undefined;
    const previous = previews.find(({ id }) => id === item.id);
    if (previous?.file === item.file) return previous.url;
    if (previous) URL.revokeObjectURL(previous.url);
    const url = URL.createObjectURL(item.file);
    previews = [
      ...previews.filter((other) => other !== previous),
      { id: item.id, file: item.file, url },
    ];
    return url;
  }
  /** The field, from somewhere else: a phone's composer at rest opens first. */
  const focusField = () => {
    rest?.wake();
    void field?.focus();
  };
  const detachFocus = entry.attachFocus(focusField);
  const resting = $derived(!!rest?.on);
  // At rest nothing listens, and nothing said is lost: a dictation ends in the draft, one that you sent goes on, and a
  // recording waits paused.
  $effect(() => {
    if (resting) untrack(() => field?.rest());
  });
  dialogLayer(
    () => rest,
    () => poll,
    () => (poll = false),
  );
  let blurTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => {
    active = false;
    typingSender.stop();
    detachVoice?.();
    clearTimeout(blurTimer);
    detachFocus();
    for (const { url } of previews) URL.revokeObjectURL(url);
    previews = [];
  });
  function canInteract(event?: Event) {
    return (
      active &&
      // RoomScene's live spread may already be null while this outgoing DOM
      // remains connected. Captured authority must fence reads of those props.
      (!ownedVoicePort || ownedVoicePort.current()) &&
      entry.available() &&
      !!root?.isConnected &&
      !hidden &&
      allowed &&
      (!event ||
        (!voiceWaiting &&
          event.currentTarget instanceof HTMLElement &&
          event.currentTarget.isConnected))
    );
  }
  function choose(index: number) {
    if (!active || !allowed) return;
    if (emojis) {
      const pick = emojis.items[index];
      if (!pick) return;
      // Replace the typed ":sho" (from its colon to the caret) with the emoji.
      selectionEnd = caret;
      caret = emojis.start;
      field?.insert(`${pick.emoji} `);
      return;
    }
    if (places) {
      const pick = places.items[index];
      if (!pick) return;
      // Replace the typed "#sal" (from its # to the caret) with the room's link.
      selectionEnd = caret;
      caret = places.start;
      field?.insert(`${roomReference(pick)} `);
      return;
    }
    const pick = mentions?.items[index];
    if (!mentions || !pick) return;
    if (pick.invite)
      invitePicks = new Map([...invitePicks, [pick.handle, pick.email]]);
    // Replace the typed "@par" (from its @ to the caret) with the mention: the link to who was picked, by id
    // (mentions-as-links plan, PR 2), which the field draws as the purple @name. Read before the caret moves: the open
    // @ list is derived from it.
    selectionEnd = caret;
    caret = mentions.start;
    field?.insert(`${mentionInsert(pick, room)} `);
  }
  function keydown(event: KeyboardEvent) {
    if (items.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        pickAt =
          (selected + (event.key === "ArrowDown" ? 1 : items.length - 1)) %
          items.length;
        return true;
      }
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.isComposing
      ) {
        event.preventDefault();
        choose(selected);
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        mentionClosed = true;
        return true;
      }
    }
    // ArrowUp in an empty composer edits your last message here, in place (like Discord).
    if (
      event.key === "ArrowUp" &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.isComposing &&
      !$draft.text &&
      !$draft.attachments.length
    ) {
      const last = lastEditable(room, thread);
      if (last) {
        event.preventDefault();
        startEditing(room.id, last.id);
        return true;
      }
    }
    if (event.key === "Escape" && $draft.replyId) {
      event.preventDefault();
      event.stopPropagation();
      entry.clearReply();
      return true;
    }
    return false;
  }
  onMount(() => {
    // Paste and file drop work anywhere in the room. The Studio layout (#45) has no <main> around the room,
    // so closest("main") alone left paste and drop dead (a room the Home's list opens is a room layout too); any
    // other host keeps at least the composer.
    const main =
      root?.closest<HTMLElement>("[data-room-layout]") ??
      root?.closest("main") ??
      root;
    const paste = (event: ClipboardEvent) => {
      const target = event.target,
        typing =
          target instanceof HTMLElement &&
          (target.isContentEditable ||
            /^(INPUT|TEXTAREA)$/.test(target.tagName));
      if (
        hidden ||
        !active ||
        !allowed ||
        !textarea?.isConnected ||
        (typing && target !== textarea)
      )
        return;
      const focused = document.activeElement;
      const modal = [
        ...document.querySelectorAll<HTMLElement>(
          'dialog[open],[role="dialog"],[role="alertdialog"]',
        ),
      ].find(
        (element) =>
          element.dataset.state !== "closed" &&
          !element.hidden &&
          element.getAttribute("aria-hidden") !== "true",
      );
      if (modal && target !== textarea) return;
      // A DM on a computer: its list is the app shell's (<aside data-home-dms>, #866), beside the room layout, so
      // a paste with the focus on a DM row is the open DM's too. So is a paste while a menu is open (the top bar's
      // ⋮): the menu holds the focus in its content, portalled to <body> (Gimenes).
      const inZone = (node: Node) =>
        !!main?.contains(node) ||
        (node instanceof Element &&
          !!node.closest(
            '[data-home-dms],[data-slot="dropdown-menu-content"]',
          ));
      if (target instanceof Node && target !== document.body && !inZone(target))
        return;
      if (
        focused instanceof HTMLElement &&
        focused !== document.body &&
        !inZone(focused) &&
        target !== textarea
      )
        return;
      let files = [...(event.clipboardData?.files || [])];
      if (!files.length)
        files = [...(event.clipboardData?.items || [])]
          .filter((item) => item.kind === "file")
          .flatMap((item) => {
            const file = item.getAsFile();
            return file ? [file] : [];
          });
      if (files.length) {
        event.preventDefault();
        entry.addFiles(files);
        focusField();
      }
    };
    const drag = (event: DragEvent) => {
      if (
        !active ||
        hidden ||
        !allowed ||
        !event.dataTransfer?.types.includes("Files")
      )
        return;
      event.preventDefault();
      dragging = true;
    };
    const leave = (event: DragEvent) => {
      if (
        !(event.relatedTarget instanceof Node) ||
        !main?.contains(event.relatedTarget)
      )
        dragging = false;
    };
    const drop = (event: DragEvent) => {
      if (!active || hidden || !allowed) return;
      const files = [...(event.dataTransfer?.files || [])];
      if (files.length) {
        event.preventDefault();
        entry.addFiles(files);
        focusField();
      }
      dragging = false;
    };
    document.addEventListener("paste", paste);
    main?.addEventListener("dragover", drag);
    main?.addEventListener("dragleave", leave);
    main?.addEventListener("drop", drop);
    // When you enter a room, a DM or a thread, the composer takes the focus,
    // so you can type at once. It also mounts again when a panel (the Inbox)
    // closes in the same thread: then the focus goes back to the button that
    // opened the panel. On a touch screen a focus opens the keyboard over the
    // messages, and the phone layout hides its tab bar while the composer has
    // the focus, so there you tap the field yourself. Do not take the focus
    // from another field or an open dialog.
    const scope = `${room.me}:${room.id}:${thread}`,
      entered = scope !== lastEntered;
    lastEntered = scope;
    if (
      entered &&
      !window.matchMedia("(pointer: coarse)").matches &&
      !window.matchMedia(MOBILE_QUERY).matches
    )
      void field?.focus(undefined, () => {
        const focused = document.activeElement;
        return (
          active &&
          !hidden &&
          allowed &&
          !(
            focused instanceof HTMLElement &&
            (focused.isContentEditable ||
              /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName) ||
              focused.closest("[role=dialog],[role=alertdialog]"))
          )
        );
      });
    return () => {
      document.removeEventListener("paste", paste);
      main?.removeEventListener("dragover", drag);
      main?.removeEventListener("dragleave", leave);
      main?.removeEventListener("drop", drop);
    };
  });
</script>

<section
  bind:this={root}
  data-composer
  data-composer-rest={resting ? "" : undefined}
  {hidden}
  class={hidden
    ? "hidden"
    : [
        // "panel": not positioned, so the suggestions hang from the host's box (Nova thread's dialog), not this one.
        suggestions !== "panel" && "relative",
        ...(rest
          ? [
              "flex shrink-0 flex-col gap-2 font-sans text-sm text-foreground",
              ...(resting ? [COMPOSER_REST] : [COMPOSER_OPEN, COMPOSER_COVERS]),
            ]
          : [
              "flex shrink-0 flex-col gap-2 bg-background font-sans text-sm text-foreground",
              COMPOSER_FRAME,
              COMPOSER_COVERS,
            ]),
      ]}
>
  {#if rest && !resting && !hidden}<IconButton
      label={vb.t("Fechar a caixa de mensagem")}
      size="icon"
      data-composer-close
      class={COMPOSER_CLOSE}
      onpointerdown={(event) => event.preventDefault()}
      onclick={() => rest.close()}
      ><Icon icon="chevron-down" size={22} /></IconButton
    >{/if}
  {#if dragging}<div
      role="status"
      class="rounded-control border-2 border-dashed border-primary bg-primary/10 p-4 text-center"
    >
      {vb.t("Anexar arquivo")}
    </div>{/if}
  {#if typingNow && !items.length}<TypingLine text={typingNow} />{/if}
  {#if items.length}<div
      id={`${uid}-mentions`}
      role="listbox"
      aria-label={emojis
        ? vb.t("Emoji")
        : places
          ? vb.t("Mencionar sala")
          : vb.t("Mencionar")}
      data-composer-suggestions={suggestions}
      class={suggestions === "below"
        ? "order-last max-h-48 w-full overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-edge-raised"
        : suggestions === "panel"
          ? "absolute bottom-full left-3 z-20 mb-2 max-h-64 max-w-[calc(100%-1.5rem)] overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-edge-raised"
          : "absolute bottom-full left-3 z-20 max-h-64 max-w-[calc(100%-1.5rem)] overflow-auto rounded-xl bg-popover p-1 text-popover-foreground shadow-edge-raised"}
    >
      {#if emojis}{#each emojis.items as item, index (item.emoji)}<button
            id={`${uid}-mention-${index}`}
            type="button"
            role="option"
            aria-selected={selected === index}
            data-emoji-pick={item.emoji}
            class={selected === index
              ? "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-lg bg-accent px-2 py-1.5 text-left"
              : "flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-accent"}
            onpointerdown={(event) => {
              event.preventDefault();
              choose(index);
            }}
            onclick={() => choose(index)}
            ><span aria-hidden="true" class="w-6 text-center text-lg"
              >{item.emoji}</span
            ><span class="text-muted-foreground">:{item.name}:</span></button
          >{/each}{:else if places}{#each places.items as item, index (item.url)}<button
            id={`${uid}-mention-${index}`}
            type="button"
            role="option"
            aria-selected={selected === index}
            data-room-pick={item.kind === "room"
              ? item.id
              : `${room.id}?t=${item.id}`}
            class={selected === index
              ? "flex min-h-8 w-full min-w-56 cursor-pointer items-center gap-2 rounded-lg bg-accent px-2 py-1.5 text-left"
              : "flex min-h-8 w-full min-w-56 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-accent"}
            onpointerdown={(event) => {
              event.preventDefault();
              choose(index);
            }}
            onclick={() => choose(index)}
            ><span
              aria-hidden="true"
              class="flex size-4 shrink-0 items-center justify-center"
              >{#if item.kind === "room"}<Avatar
                  subject={{
                    kind: "room",
                    title: item.title,
                    picture: roomIconUrl(item.id, item.icon),
                  }}
                  size="2xs"
                />{:else}<Icon
                  icon="message-circle-01"
                  size={16}
                  class="text-muted-foreground"
                />{/if}</span
            >{#if item.kind === "thread"}<span
                class="min-w-12 shrink-[999] truncate font-medium text-muted-foreground"
                >{item.room}</span
              ><Icon
                icon="chevron-right"
                size={14}
                class="-mx-0.5 shrink-0 text-muted-foreground"
              />{/if}<span class="min-w-0 truncate font-medium"
              >{item.title}</span
            ></button
          >{/each}{:else}<MentionOptions
          items={mentions?.items || []}
          {selected}
          idPrefix={`${uid}-mention`}
          {vb}
          room={room.id}
          onchoose={choose}
        />{/if}
    </div>{/if}
  {#if refining || voiceWaiting}<p
      role="status"
      data-composer-transcribing
      class="m-0 flex items-center gap-2 text-xs text-muted-foreground"
    >
      <Spinner size="2xs" />
      {vb.locale?.startsWith("en")
        ? "Refining transcription…"
        : "Refinando transcrição…"}
    </p>{/if}
  {#if onvoiceback && $unsent.some((item) => item.voice)}<p
      role="status"
      data-voice-sending
      class="m-0 flex items-center gap-2 text-xs text-muted-foreground"
    >
      <Spinner size="2xs" />{vb.t("Enviando mensagem de voz…")}
    </p>{/if}
  <ChatField
    bind:this={field}
    {resting}
    settles={!!rest}
    closes={!!rest}
    onvoicestate={rest?.onvoice}
    account={room.me}
    bind:textarea
    bind:caret
    bind:selectionEnd
    bind:dictating
    bind:refining
    bind:waiting={voiceWaiting}
    bind:voiceIssue
    value={$draft.text}
    revision={$draft.revision}
    onedit={(text) => {
      entry.edit(text);
      typingSender.edit(text);
      mentionClosed = true;
    }}
    oninputtext={() => {
      clearTimeout(blurTimer);
      pickAt = 0;
      mentionClosed = false;
    }}
    onblurfield={() => {
      typingSender.stop();
      blurTimer = setTimeout(() => {
        if (active) mentionClosed = true;
      }, 100);
    }}
    onsubmit={() => {
      if (!canInteract()) return;
      typingSender.stop();
      if (
        /\S/.test($draft.text) ||
        $draft.quotes.length ||
        $draft.attachments.length
      )
        onsend?.();
      const invite = mentionInvitesIn($draft.text, invitePicks, room);
      if (invite.length) invitePicks = new Map();
      void entry.submit({ invite, fileName: vb.t("mensagem.md") });
    }}
    onkeydown={keydown}
    mention={(handle) =>
      knownMention(handle, room, vb.knownNames) ||
      invitePicks.has(handle.toLowerCase()) ||
      // An agent only by its full form, yours too (Gimenes: no short aliases), as the chat's chips read it
      // (chat/model.ts mentionAuthor); your sandboxes are in it too (room-scope/controller.ts).
      Object.hasOwn(agentsByFull, foldHandle(handle))}
    links={(text) =>
      [
        ...roomLinks(text, rooms, room, window.location.href, {
          read: (link) => {
            const state = linkResolver.read(link, room);
            return state.status === "ready" ? state.value : null;
          },
          t: vb.t,
        }),
        ...mentionFieldLinks(text, room, agents, window.location.href),
      ].sort((a, b) => a.start - b.start)}
    t={vb.t}
    locale={vb.locale || "pt-BR"}
    id="input"
    label={vb.t("Mensagem…")}
    placeholder={placeholder ?? vb.t("Mensagem…")}
    disabled={!allowed || hidden}
    enabled={() => canInteract()}
    ready={/\S/.test($draft.text) ||
      $draft.quotes.length > 0 ||
      $draft.attachments.length > 0}
    sendDisabled={(!/\S/.test($draft.text) &&
      !$draft.quotes.length &&
      !$draft.attachments.length) ||
      $draft.attachments.some(
        (item) => item.phase === "queued" || item.phase === "uploading",
      )}
    speechFactory={ownedSpeechFactory}
    captureFactory={ownedCaptureFactory}
    {transcribe}
    recordFactory={voiceFactory}
    onvoice={sendVoice}
    keptVoice={$keptVoice}
    onkeepvoice={(recording) => keptVoice.set(recording)}
    onrecordissue={(issue) =>
      snackbar.show(
        "generic",
        undefined,
        vb.t(VOICE_ISSUES[issue], { n: VOICE_MAX_MS / 60_000 }),
        { ms: issue === "short" ? 4_000 : undefined, field: true },
      )}
    inputProps={{
      "aria-autocomplete": "list",
      "aria-controls": items.length ? `${uid}-mentions` : undefined,
      "aria-activedescendant": items.length
        ? `${uid}-mention-${selected}`
        : undefined,
      onfocus: () => clearTimeout(blurTimer),
    }}
  >
    {#snippet above()}
      <ComposerSlot t={vb.t} {needs} {card} {covered} />
      {#if $draft.replyId && !answering && !resting}<div
          data-composer-reply
          class="flex items-center gap-2 border-b border-border py-1 pr-1.5 pl-3.5 text-xs text-muted-foreground transition-[opacity,translate] duration-150 ease-[var(--vb-ease-out-cubic)] starting:translate-y-1 starting:opacity-0"
        >
          <Icon icon="reverse-left" size={14} class="shrink-0" />
          {#if reply}<span class="flex min-w-0 flex-1 items-baseline gap-1.5"
              ><span class="shrink-0 whitespace-nowrap"
                ><span class="hidden md:inline"
                  >{vb.t("Respondendo a")}&nbsp;</span
                ><b class="font-semibold text-foreground"
                  >{reply.author === "ai"
                    ? "chat"
                    : isBot(reply)
                      ? reply.agent_name || vb.t("Webhook")
                      : reply.kind === "agent"
                        ? vb.t("{via} de {who}", {
                            via: "Agent",
                            who: vb.name(reply.author),
                          })
                        : vb.name(reply.author)}</b
                ></span
              ><span class="min-w-0 truncate"
                >· {!reply.text && reply.poll
                  ? vb.t("votação")
                  : quoteSnippet(reply)}</span
              ></span
            >{:else}<span class="min-w-0 flex-1 truncate"
              >{vb.t("Essa mensagem não existe mais.")}</span
            >{/if}
          <IconButton
            label={vb.t("Cancelar resposta")}
            size="icon-xs"
            class="shrink-0 text-muted-foreground hover:bg-secondary-hover hover:text-foreground"
            onclick={(event) => {
              if (canInteract(event)) entry.clearReply();
            }}><Icon icon="x" size={14} /></IconButton
          >
        </div>{/if}
      <!-- Passages an app quoted (the content-os reader): chips, like a reference in Notion. Each goes before the
           typed text when the message is sent. -->
      {#if $draft.quotes.length && !resting}<div
          data-composer-quotes
          class="flex flex-wrap gap-1.5 px-2 pt-2"
        >
          {#each $draft.quotes as quote, index (quote.text)}<Chip
              data-composer-quote
              title={quote.text}
              class="max-w-full pr-0.5 transition-[opacity,scale] duration-150 ease-[var(--vb-ease-out-cubic)] starting:scale-95 starting:opacity-0"
              ><Icon icon="align-left" size={12} /><span
                class="min-w-0 truncate text-foreground">{quote.label}</span
              ><IconButton
                label={vb.t("Remover trecho")}
                size="icon-xs"
                class="size-5 shrink-0 rounded-full text-muted-foreground hover:bg-secondary-hover hover:text-foreground"
                onclick={(event) => {
                  if (canInteract(event)) entry.removeQuote(index);
                }}><Icon icon="x" size={12} /></IconButton
              ></Chip
            >{/each}
        </div>{/if}
      <AttachmentCards
        items={resting ? [] : $draft.attachments}
        {preview}
        t={vb.t}
        onremove={(id, event) => {
          if (canInteract(event)) entry.removeFile(id);
        }}
        onretry={(id, event) => {
          if (canInteract(event)) entry.retryUpload(id);
        }}
      />
    {/snippet}
    {#snippet menu(close, _trigger, dictate)}<ComposerMenuItems
        t={vb.t}
        {close}
        allowed={(event) => canInteract(event)}
        onattach={() => fileInput?.click()}
        ondictate={dictate}
        onmention={() => {
          const before = $draft.text.slice(0, caret);
          field?.insert(before && !/\s$/.test(before) ? " @" : "@");
          mentionClosed = false;
        }}
        onroom={() => {
          const before = $draft.text.slice(0, caret);
          field?.insert(before && !/\s$/.test(before) ? " #" : "#");
          mentionClosed = false;
        }}
        onpoll={() => (poll = true)}
        schedule={schedule && {
          locale: vb.locale || "pt-BR",
          off: scheduleOff,
          list:
            !scheduleOff && !/\S/.test(composedText($draft))
              ? schedule.openList
              : undefined,
          pick: (at) =>
            void scheduleAt(at).then((refused) => {
              if (refused)
                snackbar.show("generic", undefined, refused, { field: true });
            }),
          custom: schedule.openPicker,
        }}
      />{/snippet}
  </ChatField>
  <input
    bind:this={fileInput}
    type="file"
    class="hidden"
    multiple
    hidden
    onchange={(event) => {
      if (!canInteract(event)) return;
      entry.addFiles([...(event.currentTarget.files || [])]);
      event.currentTarget.value = "";
    }}
  />
  {#if asFile && !resting}<p
      data-composer-as-file
      role="status"
      class="m-0 flex items-center gap-1 text-xs text-muted-foreground"
    >
      <Icon icon="file-02" size={12} class="shrink-0" />{vb.t(
        "Vai como arquivo .md",
      )}
    </p>{/if}
  <!-- A plain send needs no line under the chat (the message showing up says it): "Sent" is for screen readers only. -->
  {#if $draft.notice && !(resting && $draft.notice !== "sent")}<p
      role="status"
      class={$draft.notice === "sent"
        ? "sr-only"
        : "m-0 text-xs text-muted-foreground"}
    >
      {$draft.notice === "sent"
        ? vb.t("Enviado")
        : $draft.notice === "poll-created"
          ? vb.t("Votação criada")
          : vb.t("Rascunho mantido")}
    </p>{/if}
  {#if dictating}<p
      role="status"
      data-composer-dictating
      class="m-0 text-xs text-destructive-text"
    >
      {vb.t("Ouvindo… Escape para parar.")}
    </p>{/if}
  {#if !resting}<OrphanDrafts {room} {drafts} {vb} />{/if}
  <PollCreateDialog form={entry} t={vb.t} bind:open={poll} />
</section>
