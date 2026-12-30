<script lang="ts">
  import { onMount, type Snippet } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { cn } from "../../lib/studio/utils";
  import { connection, retryConnection } from "../snackbar/link";
  import { attachSlotHost, slotHost, snackbar } from "../snackbar/store";
  import {
    decide,
    linkKey,
    pressKey,
    resultKey,
    SLOT_EMPTY,
    SLOT_GUARD_MS,
    SLOT_TOUCH_MS,
    type SlotView,
  } from "./slotMachine";
  import {
    linkRow,
    noteRow,
    resultRow,
    type SlotCard,
    type SlotNeedView,
    type SlotRowView,
  } from "./slotRows";
  import SlotRow from "./SlotRow.svelte";

  /**
   * The one place of the app for what asks something of you, for the result of what you did and for the connection. It
   * shows one thing at a time (slotMachine.ts says which) and the rest waits. In a composer (`place` "field") it is the
   * first row of the box. Where no composer is on screen it is a card at the foot: of the app ("foot"), or of the call's
   * stage ("stage"). There it has only the results and the connection: the list on that screen has the requests.
   */
  let {
    t,
    place = "field",
    needs = [],
    card,
    covered = false,
    active = true,
    class: className = "",
  }: {
    t: (text: string, vars?: Record<string, string | number>) => string;
    place?: "field" | "foot" | "stage";
    /** What waits for you here (Composer.svelte). */
    needs?: readonly SlotNeedView[];
    /** The open request, under its row. */
    card?: Snippet<[SlotCard]>;
    /** A phone's sheet is over the composer: the results go to the foot. */
    covered?: boolean;
    /** The stage: only while no composer is on screen with it. */
    active?: boolean;
    class?: string;
  } = $props();
  const snacks = snackbar.state;

  // Which slot draws the results: this one while it is on screen (a hidden composer has no width).
  let root = $state<HTMLElement | null>(null),
    slot = $state<HTMLElement | null>(null),
    wide = $state(false),
    host = $state<number | null>(null);
  onMount(() => {
    const box = root?.parentElement;
    if (place === "foot" || !box) return;
    const measure = () => (wide = box.offsetWidth > 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  });
  // One value: the composer gets its props again at each update of the room, and that alone must not detach the slot,
  // which ends the field's error.
  const hosts = $derived(place !== "foot" && wide && !covered && active);
  $effect(() => {
    if (!hosts) return;
    const { id, detach } = attachSlotHost();
    host = id;
    return () => {
      // The slot that draws the results next does not show the field's error again.
      dropNote();
      host = null;
      detach();
    };
  });
  const own = $derived(
    place === "foot" ? $slotHost === null : host !== null && $slotHost === host,
  );

  let open = $state(false),
    // Changes when a hold ends, so what waited is decided again.
    released = $state(0);
  let last: SlotView = SLOT_EMPTY,
    mounted = false,
    touchedAt = -SLOT_TOUCH_MS,
    swappedAt = -SLOT_GUARD_MS,
    // Your own press: the row may change at once, whatever has the focus.
    pressed = false,
    pushedBefore = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  function touched() {
    if (performance.now() - touchedAt < SLOT_TOUCH_MS) return true;
    const focus = document.activeElement;
    return (
      !pressed &&
      !!focus &&
      !!slot?.contains(focus) &&
      focus.matches(":focus-visible")
    );
  }
  const view = $derived.by((): SlotView => {
    void released;
    const next = decide(
      {
        results: own ? $snacks : [],
        link: own ? $connection : "hidden",
        needs,
      },
      last,
      open || touched(),
    );
    if (next.shown !== null) pushedBefore = next.pushed;
    last = next;
    return next;
  });
  onMount(() => {
    mounted = true;
    return () => clearTimeout(timer);
  });
  const release = () => released++;
  function touch() {
    pressed = false;
    touchedAt = performance.now();
    clearTimeout(timer);
    timer = setTimeout(release, SLOT_TOUCH_MS + 20);
  }
  /** Runs what a button of the row does: nothing is held for your own press. */
  function ownPress(run?: () => void) {
    pressed = true;
    touchedAt = -SLOT_TOUCH_MS;
    run?.();
    release();
  }
  const changed = () => void (swappedAt = performance.now());
  /** What is under the finger changed a moment ago: a press now was for what was there before. */
  const early = () => performance.now() - swappedAt < SLOT_GUARD_MS;
  const slotCard: SlotCard = {
    fold: () => ownPress(() => (open = false)),
    left: () => (open = false),
    changed,
    early,
  };
  function stop(event: Event) {
    event.preventDefault();
    event.stopPropagation();
  }
  const guard = (event: MouseEvent) => {
    if (early()) stop(event);
  };
  /** The same for the keys that press. A key that is held is one press: its repeats would answer what it opened. */
  function guardKey(event: KeyboardEvent) {
    if (pressKey(event.key) && (event.repeat || early())) stop(event);
  }

  const result = $derived(
    own
      ? $snacks.find((snack) => resultKey(snack.id) === view.shown)
      : undefined,
  );
  const need = $derived(needs.find((one) => one.id === view.shown));
  // The field's error in the detail of the row that you answer. It is over when its time ends, when a newer one comes,
  // and when you send or go back.
  const note = $derived(
    view.note === null
      ? undefined
      : $snacks.find((snack) => resultKey(snack.id) === view.note),
  );
  const noteId = $derived(note?.id);
  let dropNote = () => {};
  $effect(() => {
    const id = noteId;
    if (id === undefined) return;
    const drop = () => snackbar.dismiss({ id });
    dropNote = drop;
    return () => {
      if (dropNote === drop) dropNote = () => {};
      drop();
    };
  });
  const opened = $derived(open && need?.kind === "ask" && !!card);
  $effect(() => {
    if (open && need?.kind !== "ask") open = false;
  });
  // Another row, another request in it, or the card open or shut: the buttons under the finger are not the same.
  const under = $derived(`${view.shown} ${need?.about ?? ""} ${opened}`);
  $effect.pre(() => {
    void under;
    if (mounted) changed();
  });
  const wrap = (row: SlotRowView): SlotRowView => ({
    ...row,
    actions: row.actions.map((action) => ({
      ...action,
      run: () => ownPress(action.run),
    })),
    ...(row.close
      ? {
          close: {
            ...row.close,
            // The card folds with it, so if the close fails the slot can say so.
            run: () =>
              ownPress(() => {
                open = false;
                row.close?.run();
              }),
          },
        }
      : {}),
  });
  const row = $derived.by((): SlotRowView | null => {
    if (result) {
      const { id } = result;
      return wrap(
        resultRow(
          result,
          t,
          () => snackbar.retry(id),
          () => snackbar.dismiss({ id }),
        ),
      );
    }
    if (need?.kind === "ask") {
      // Without its own button (you are writing the answer), the row has the one it came with.
      const toggle = {
        key: "open",
        label: t(opened ? "Recolher" : "Responder"),
        expanded: opened,
        disabled: need.close?.disabled,
        run: () => (open = !opened),
      };
      return wrap({
        ...need,
        ...(opened ? { detail: need.openDetail } : {}),
        actions: need.actions.length ? need.actions : [toggle],
      });
    }
    if (need) return wrap(need);
    const phase = own ? $connection : "hidden";
    return phase !== "hidden" && linkKey(phase) === view.shown
      ? wrap(linkRow(phase, t, retryConnection))
      : null;
  });
  const kind = $derived(result ? "result" : need ? need.kind : "link");
  const failed = $derived(result?.tone === "failed");
  // The row that follows another one steps in; the first one opens (or covers) instead.
  const shown = $derived(view.shown);
  let before: string | null = null;
  const enter = $derived.by(() => {
    const swap = before !== null && shown !== null;
    before = shown;
    return swap;
  });
  // What leaves is drawn until it is gone.
  let drawnLast: SlotRowView | null = null;
  const drawn = $derived(
    (drawnLast = row ? (note ? noteRow(row, note, t) : row) : drawnLast),
  );

  // The time of a result with a button runs only while it is here, and not under the finger.
  const seen = $derived(result?.id ?? noteId ?? null);
  $effect(() => {
    if (!own) return;
    return snackbar.watch(seen, touched);
  });
  // A short result covers the end of the conversation; what lasts pushes it, once.
  // The row opens and shuts in 180 ms when it pushes the conversation; what covers it comes and goes at once.
  let closing = $state(false);
  $effect(() => {
    if (shown !== null || !mounted) return;
    if (place !== "field" || !pushedBefore || prefersReducedMotion.current)
      return;
    closing = true;
    const end = setTimeout(() => (closing = false), 180);
    return () => {
      clearTimeout(end);
      closing = false;
    };
  });
  const said = $derived(
    row && !failed ? [row.title, row.detail].filter(Boolean).join(". ") : "",
  );
</script>

<!-- Always there, so a screen reader hears what comes; a failure is an alert on its own row, or in its detail. -->
<p
  bind:this={root}
  role="status"
  aria-live="polite"
  data-slot-said
  class="sr-only"
>
  {said}
</p>
<div
  class={place === "field"
    ? [
        "grid",
        row ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        (row ? view.pushed : closing) &&
          "transition-[grid-template-rows] duration-180 ease-(--vb-ease-out-cubic) motion-reduce:transition-none",
      ]
    : "contents"}
>
  {#if (row || closing) && drawn}<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
    <div
      bind:this={slot}
      inert={!row}
      data-composer-slot={kind}
      data-slot-place={place}
      data-slot-covers={place === "field" && row && !view.pushed
        ? ""
        : undefined}
      data-slot-waiting={view.waiting.length || undefined}
      role={failed ? "alert" : need ? "group" : undefined}
      aria-label={need ? drawn.title : undefined}
      onclickcapture={guard}
      onkeydowncapture={guardKey}
      onpointerdown={touch}
      onpointermove={touch}
      onfocusin={() => (pressed = false)}
      onfocusout={() => queueMicrotask(release)}
      class={cn(
        "flex min-w-0 flex-col overflow-hidden font-sans text-sm text-foreground",
        place === "field"
          ? "min-h-0 border-b border-border"
          : "pointer-events-auto left-1/2 w-[min(30rem,calc(100%-1.5rem))] -translate-x-1/2 rounded-xl bg-muted shadow-lg outline-1 outline-hairline",
        className,
      )}
    >
      {#key shown}<SlotRow row={drawn} {enter} />{/key}
      {#if opened && card}<div
          data-slot-card
          class="grid min-h-0 grid-rows-[1fr] transition-[grid-template-rows] duration-180 ease-(--vb-ease-out-cubic) motion-reduce:transition-none starting:grid-rows-[0fr]"
        >
          <div class="min-h-0 overflow-hidden">
            <div
              class="max-h-[60dvh] overflow-y-auto px-3 pb-3 md:px-2 md:pb-2"
            >
              {@render card(slotCard)}
            </div>
          </div>
        </div>{/if}
    </div>{/if}
</div>
