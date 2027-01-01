import type { IconName } from "./icons";

/** `icon` is an icon from `./icons`, where React took a component. */
export interface Option {
  label: string;
  value: string;
  icon?: IconName;
}

/** The selection without the option, or with it at the end. */
export const toggled = (selected: string[], value: string) =>
  selected.includes(value)
    ? selected.filter((entry) => entry !== value)
    : [...selected, value];

export const optionOf = (options: Option[], value: string) =>
  options.find((option) => option.value === value);
