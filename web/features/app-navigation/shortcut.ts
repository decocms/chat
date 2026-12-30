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
/** ⌘ is this computer's modifier (a Mac), else Ctrl. */
export const macKeys =
  typeof navigator !== "undefined" &&
  /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
/** The keys that open "Nova thread" (newThreadLauncher.ts isLauncherShortcut), as this computer writes them. */
export const newThreadShortcut = macKeys ? "⌥⌘N" : "Ctrl+Alt+N";
/** The keys that close the room's threads bar or pin it open again (RoomLayoutFrame), as this computer writes them. */
export const threadsBarShortcut = macKeys ? "⌘\\" : "Ctrl+\\";
/** The keys that show or hide the rooms' names on the rail (railNames.ts), as this computer writes them. */
export const railNamesShortcut = macKeys ? "⌘⇧D" : "Ctrl+Shift+D";
/** The keys of the history's Back and Forward (navigation/historyKeys.ts), as this computer writes them. */
export const backShortcut = macKeys ? "⌘[" : "Alt+←";
export const forwardShortcut = macKeys ? "⌘]" : "Alt+→";
