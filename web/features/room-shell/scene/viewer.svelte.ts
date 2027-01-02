import { untrack } from "svelte";
import type { DeferredModuleState } from "../../deferred-view/module";
import type { FileViewer } from "../../file-viewer/session";
import { viewerText } from "../../file-viewer/copy";
import { holdNotice } from "../../snackbar/store";
import type { OpenedRoom } from "./openRoom";

type ViewerRead = {
  /** The file that the viewer has. */
  readonly file: Parameters<Parameters<FileViewer["state"]["subscribe"]>[0]>[0];
  readonly module: DeferredModuleState<unknown>;
};
/** How long the viewer's code can take before its loading dialog shows. */
const SLOW_MS = 400;
/** A chat's image or file: a press on it loads the viewer. */
const OPENS_FILE = "[data-message-image], [data-file-open]";

/** The file viewer while its code is not here: what to draw, and what to say. */
export class ViewerWait {
  #room: OpenedRoom;
  #read: ViewerRead;
  #slow = $state(false);
  constructor(room: OpenedRoom, read: ViewerRead) {
    this.#room = room;
    this.#read = read;
    $effect(() => {
      if (read.file.open) void room.views.viewer.ensure();
    });
    // The room says "O arquivo não fechou." (catalogue C22) until it is solved.
    $effect(() => {
      if (this.#loaded || !read.file.closingUnconfirmed) return;
      return untrack(() => this.#sayClosing());
    });
    const waiting = $derived.by(() => read.file.open && !this.#loaded);
    $effect(() => {
      this.#slow = false;
      if (!waiting) return;
      const timer = setTimeout(() => {
        this.#slow = true;
      }, SLOW_MS);
      return () => clearTimeout(timer);
    });
  }
  get #loaded() {
    return !!this.#read.module.component;
  }
  /** The loading dialog shows only when the viewer is slow or failed: a fast load opens the viewer at once. */
  get shows() {
    return this.#slow || this.#read.module.phase === "error";
  }
  #sayClosing() {
    const { services, current } = this.#room;
    return holdNotice(viewerText(services.language, "closing"), {
      label: viewerText(services.language, "reload"),
      run: () => {
        if (current()) services.actions.reload();
      },
    });
  }
  /** A press on an image or a file of the chat loads the viewer before the click opens it. Else the first open shows
   *  the loading dialog, then the viewer: a flash on a phone (Gimenes #6014). */
  preload = ({ target }: Event) => {
    if (target instanceof Element && target.closest(OPENS_FILE))
      void this.#room.views.viewer.ensure();
  };
}
