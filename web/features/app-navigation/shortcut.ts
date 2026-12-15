/** The keys that open the search dialog, as this computer writes them. */
export const searchShortcut =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
    ? "⌘K"
    : "Ctrl+K";
/** Alt as this computer writes it in a key hint (Option on a Mac): "⌥↓", "Alt+↓". */
export const altShortcut =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
    ? "⌥"
    : "Alt+";
/** A key in a list's hints (the Inbox's notice and the foot of its list). */
export const KBD_CLASS =
  "rounded border border-border bg-background px-1.5 font-sans text-[11px] leading-[18px] text-muted-foreground";
