import type { Snippet } from "svelte";

/** Extra keys are allowed so `renderItem` can draw more than the label. */
export interface ComboboxOption {
  value: string;
  label: string;
  [key: string]: unknown;
}

export interface ComboboxListProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  renderItem?: Snippet<[ComboboxOption, boolean]>;
  emptyMessage?: string;
  searchPlaceholder?: string;
  /** Override how the search matches. Omitted keeps the fuzzy default, which scores subsequences: noisy once there are dozens of similarly-worded options. */
  filter?: (value: string, search: string, keywords?: string[]) => number;
  /** Trailing control on the search row. Receives a close, since whatever it opens replaces this popover. */
  renderSearchAction?: Snippet<[() => void]>;
  /** The search text as typed, for options fetched by query. Reset to "" on close. */
  onSearchChange?: (search: string) => void;
}

export interface ComboboxTriggerProps {
  placeholder?: string;
  triggerClassName?: string;
  width?: string;
  renderTrigger?: Snippet<[ComboboxOption | undefined]>;
  /** The trigger's accessible name, for a combobox without a visible label. */
  ariaLabel?: string;
}

export const optionOf = (options: ComboboxOption[], value: string) =>
  options.find((option) => option.value === value);
