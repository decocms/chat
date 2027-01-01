export type TabsVariant = "pill" | "underline" | "canvas";

/** The look of a list and its tabs when the caller does not say one. */
export const tabsLook = (variant: TabsVariant | undefined): TabsVariant =>
  variant || "pill";
