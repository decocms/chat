/** Back and Forward from the keyboard: the history's own (AppShell calls history.back() / forward()), never a second
 *  stack.
 *
 *  Alt+← / Alt+→ are the browser's, in a tab and in the installed app (PWA): the app does not take them, so they keep
 *  their native behavior and a text field keeps Option+arrows (a word) on a Mac. ⌘[ / ⌘] are the browser's on a Mac
 *  too, but not in every window without its bar (Safari's web app): the app does them. In the doc's editor, ⌘[ ⌘]
 *  (indent) stay the editor's: CodeMirror's defaultKeymap handles them first and prevents them. On Windows and Linux,
 *  Alt+←/→ are the editor's only while they move the caret: at an edge, where it cannot move, CodeMirror lets them
 *  through and the browser goes Back or Forward.
 *
 *  -1 is Back, 1 is Forward, null is not a history key. */
export function historyStep(
  event: Pick<
    KeyboardEvent,
    "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey" | "defaultPrevented"
  >,
  mac: boolean,
): -1 | 1 | null {
  if (
    !mac ||
    event.defaultPrevented ||
    !event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  )
    return null;
  return event.key === "[" ? -1 : event.key === "]" ? 1 : null;
}
