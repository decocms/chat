<script lang="ts" module>
  import type { SearchFilter } from "./roomSearch";
  type RoomSearchFieldProps = {
    value: SearchFilter;
    onchange: (next: SearchFilter) => void;
    members: readonly string[];
    me: string;
    placeholder: string;
    vb: {
      t: (text: string, vars?: Record<string, string | number>) => string;
      name: (email: string) => string;
      avatarVersion: (email: string) => number | null | undefined;
    };
    /** Takes the focus when it is drawn (the phone's search). */
    focus?: boolean;
    /** A phone's top bar: 44px buttons, and the keyboard's "Buscar" only hides the keyboard. */
    phone?: boolean;
    /** The inline sidebar closes on Esc and returns focus to its opener. */
    onclose?: () => void;
    /** A key that focuses the field (the sidebar's always-open search, "/"), shown at its end while it is empty. */
    hint?: string;
    /** The input, for the bar that focuses it on its key. */
    field?: HTMLInputElement | null;
    /** Its name for a screen reader when the placeholder is shorter ("Buscar" in the sidebar's bar). */
    label?: string;
    class?: string;
  };
</script>

<script lang="ts">
  import { cn } from "../../lib/studio/cn";
  import Icon from "../../lib/studio/Icon.svelte";
  import IconButton from "../../lib/studio/IconButton.svelte";
  import { NO_SEARCH } from "./roomSearch";
  import PersonChip from "./search/PersonChip.svelte";
  import PersonFilter from "./search/PersonFilter.svelte";
  /**
   * The room's search field: the words, and a person picked from the room's members ("Filtrar por pessoa"). The
   * person shows as a chip before the words. Esc and the × clear both; Backspace in an empty field takes the person
   * out. The sidebar's search (`onclose`: rooms, DMs, the Inbox) has no clear ×, only its close × (Gimenes, 2026-12-18).
   * A phone draws it in the top bar (`phone`), with the clear × and 44px buttons (docs/design.md).
   */
  let { field = $bindable(null), ...props }: RoomSearchFieldProps = $props();
  const clearClass = () =>
    cn(
      "text-muted-foreground hover:text-foreground",
      props.phone && "size-11 shrink-0 rounded-full",
    );
  $effect(() => {
    if (props.focus) field?.focus();
  });
  function pick(email: string) {
    props.onchange({
      ...props.value,
      person: email === props.value.person ? "" : email,
    });
    queueMicrotask(() => field?.focus());
  }
  const withoutPerson = () => props.onchange({ ...props.value, person: "" });
  function removePerson() {
    withoutPerson();
    field?.focus();
  }
  function clear() {
    props.onchange(NO_SEARCH);
    if (props.phone) field?.focus();
  }
  type FieldEvent<E extends Event> = E & { currentTarget: HTMLInputElement };
  const typeWords = (event: FieldEvent<Event>) =>
    props.onchange({ ...props.value, text: event.currentTarget.value });
  function escape(event: FieldEvent<KeyboardEvent>) {
    event.preventDefault();
    if (props.onclose) {
      event.stopPropagation();
      props.onclose();
    } else {
      props.onchange(NO_SEARCH);
      event.currentTarget.blur();
    }
  }
  function keys(event: FieldEvent<KeyboardEvent>) {
    if (event.key === "Escape") escape(event);
    else if (
      event.key === "Backspace" &&
      props.value.person &&
      !event.currentTarget.value
    ) {
      event.preventDefault();
      withoutPerson();
    } else if (props.phone && event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }
</script>

<div
  data-room-search-field
  class={[
    "flex shrink-0 items-center gap-1.5 rounded-lg bg-muted text-muted-foreground focus-within:text-foreground",
    props.class,
  ]}
>
  <!-- A phone's chip takes the icon's place: the words keep their space. -->
  {#if !(props.phone && props.value.person)}<Icon
      icon="search-md"
      size={props.phone ? 18 : 14}
      class="shrink-0"
    />{/if}{#if props.value.person}<PersonChip
      person={props.value.person}
      phone={!!props.phone}
      vb={props.vb}
      remove={removePerson}
    />{/if}<input
    bind:this={field}
    data-inbox-search-input={props.onclose || props.hint ? "" : undefined}
    autocomplete="off"
    type="text"
    inputmode="search"
    enterkeyhint={props.phone ? "search" : undefined}
    value={props.value.text}
    placeholder={props.value.person
      ? props.vb.t("Buscar palavras")
      : props.placeholder}
    aria-label={props.label ?? props.placeholder}
    class="h-full min-w-0 flex-1 border-0 bg-transparent font-sans text-sm text-foreground outline-none placeholder:text-muted-foreground"
    oninput={typeWords}
    onkeydown={keys}
  />{#if props.hint && !props.value.text && !props.value.person}<kbd
      data-search-hint
      aria-hidden="true"
      class="shrink-0 rounded border border-border px-1.5 font-sans text-[11px] leading-4 text-muted-foreground"
      >{props.hint}</kbd
    >{/if}{#if !props.onclose && (props.value.text || props.value.person)}<IconButton
      label={props.vb.t("Limpar busca")}
      tooltipSide="bottom"
      size="icon-xs"
      data-search-clear
      class={clearClass()}
      onclick={clear}><Icon icon="x" size={props.phone ? 18 : 14} /></IconButton
    >{/if}<PersonFilter
    picked={props.value.person}
    members={props.members}
    me={props.me}
    phone={!!props.phone}
    vb={props.vb}
    onpick={pick}
  />
</div>
