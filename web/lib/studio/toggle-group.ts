import { getContext, setContext } from "svelte";
import { cn } from "./cn";
import { toggleClass, type ToggleVariants } from "./toggle";

const KEY = Symbol("studio-toggle-group");

/** The group's variant and size, read by each item. A getter keeps it reactive. */
export function setToggleGroupContext(read: () => ToggleVariants): void {
  setContext(KEY, read);
}

export function getToggleGroupContext(): ToggleVariants {
  return getContext<(() => ToggleVariants) | undefined>(KEY)?.() ?? {};
}

/** One item of a group: the group's look when it has one, else the item's own. */
export const toggleItemClass = (
  variant: ToggleVariants["variant"],
  size: ToggleVariants["size"],
  className?: string,
) =>
  toggleClass(
    variant,
    size,
    cn(
      "relative z-10 min-w-0 flex-1 shrink-0 rounded-none first:rounded-l-full last:rounded-r-full focus:z-10 focus-visible:z-10 data-[icon-only]:aspect-square data-[icon-only]:px-0",
      "data-[state=on]:[anchor-name:--studio-toggle-active] data-[variant=segmented]:flex-none data-[variant=segmented]:rounded-full supports-[anchor-scope:--a]:in-data-sliding:data-[state=on]:bg-transparent supports-[anchor-scope:--a]:in-data-sliding:data-[state=on]:shadow-none",
      "data-[variant=outline]:border-hairline data-[variant=outline]:shadow-none data-[variant=outline]:not-first:border-l",
      className,
    ),
  );
