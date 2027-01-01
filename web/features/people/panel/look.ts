/** A person's row in the people panel; its actions wait behind `group-hover/member`. */
export const memberRow =
  "group/member flex h-9 min-w-0 items-center gap-2 rounded-lg pr-1 pl-2 transition-colors duration-150 hover:bg-sidebar-accent focus-within:bg-sidebar-accent";

/** Actions on a person's row wait behind hover (always shown on touch screens). */
export const quietAction =
  "hidden group-hover/member:inline-flex group-focus-within/member:inline-flex [@media(hover:none)]:inline-flex";
