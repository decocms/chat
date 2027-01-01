/** What the chat box says of itself: the caret, the dictation and why it stopped. */
export class FieldState {
  textarea = $state.raw<HTMLTextAreaElement | null>(null);
  /** The caret and the end of the selection, in the stored text. */
  caret = $state.raw(0);
  selectionEnd = $state.raw(0);
  dictating = $state.raw(false);
  refining = $state.raw(false);
  /** A send waits for the dictation to end. */
  waiting = $state.raw(false);
  voiceIssue = $state.raw("");
}
