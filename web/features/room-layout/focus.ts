import { writable } from "svelte/store";

/**
 * Expand: the open pane (an app, a file) takes the whole room. The sidebar,
 * the top bar and the chat step aside and the composer floats at its foot, so
 * you keep prompting while you look (Leandro #4340). Desktop only; Esc or the
 * pane's own button puts the room back.
 */
export const paneFocus = writable(false);

/**
 * An app asked to open straight into full screen (the chat's app card), as
 * `<connection>/<tool>` (`room/<name>` for a room app): the apps pane opens it
 * in the file viewer's full-screen stage once that app is its open target.
 */
export const appFocusRequest = writable<string | null>(null);
