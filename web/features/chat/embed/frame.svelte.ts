import { untrack } from "svelte";
import { appDocumentFrameName } from "../../../../shared/appDocumentProtocol";
import type { Attachment } from "../../../../shared/room";
import type { ChatActions, ChatEmbedControls } from "../../../app/chatTypes";
import { createAppConsent } from "../../apps/consent";

const HEIGHT = 320;
/** The tallest that the app may ask for. */
const maxHeight = () => Math.min(420, Math.round(window.innerHeight * 0.55));

/**
 * An app's frame in a message: its height, whether it opened, and what the app asks the person. Each try has its own
 * frame (`generation`); a word from an older frame changes nothing.
 */
export function createEmbedFrame(
  props: () => {
    file: Attachment;
    messageThread: string;
    actions: Pick<ChatActions, "mountEmbed">;
  },
) {
  let active = true,
    epoch = 0;
  const unmountable = untrack(() => !props().actions.mountEmbed);
  let height = $state.raw(HEIGHT),
    clipped = $state.raw(false),
    generation = $state.raw(0),
    /** Each frame has a name of its own. */
    name = $state.raw(appDocumentFrameName()),
    denied = $state.raw(false),
    revoked = $state.raw(false),
    failed = $state.raw(unmountable),
    ready = $state.raw(unmountable);
  const works = () => !denied && !failed && !revoked;
  const consent = createAppConsent(() => active && works());

  /** What the frame `node` may say, while it is the newest one and on the page. */
  function controls(current: () => boolean): ChatEmbedControls {
    return {
      ask: (what, detail) =>
        current() ? consent.ask(what, detail) : Promise.resolve(false),
      ready: () => {
        if (current() && works()) ready = true;
      },
      cancel: () => {
        if (current()) consent.cancel();
      },
      deny: () => {
        if (!current()) return;
        denied = true;
        consent.cancel();
      },
      fail: () => {
        if (!current()) return;
        failed = true;
        consent.cancel();
      },
      revoked: () => {
        if (current()) revoked = true;
      },
      thread: props().messageThread,
      resize: (requested) => {
        if (!current() || !works() || !Number.isFinite(requested)) return;
        const cap = maxHeight();
        const next = Math.max(Math.ceil(requested) + 2, 40);
        height = Math.min(next, cap);
        clipped = next > cap;
      },
    };
  }

  return {
    consent,
    /** The iframe's action. */
    attach(node: HTMLIFrameElement) {
      const ticket = ++epoch;
      const current = () => active && epoch === ticket && node.isConnected;
      const { actions, file } = props();
      const detach = actions.mountEmbed?.(node, file, controls(current));
      return {
        destroy() {
          if (epoch === ticket) {
            epoch++;
            consent.cancel();
          }
          detach?.();
        },
      };
    },
    /** A new frame in place of the one that failed: `of` is the generation that the pressed button belongs to. */
    retry(of: number) {
      if (
        !active ||
        of !== generation ||
        !failed ||
        denied ||
        !props().actions.mountEmbed
      )
        return;
      // Revoke old callbacks before publishing the new generation: the retired
      // iframe stays connected until Svelte flushes its keyed DOM replacement.
      epoch++;
      consent.cancel();
      failed = false;
      revoked = false;
      ready = false;
      height = HEIGHT;
      clipped = false;
      generation++;
      name = appDocumentFrameName();
    },
    dispose() {
      active = false;
      epoch++;
      consent.dispose();
    },
    get height() {
      return height;
    },
    /** The app is taller than its frame. */
    get clipped() {
      return clipped;
    },
    get generation() {
      return generation;
    },
    get name() {
      return name;
    },
    /** You have no access to the room. */
    get denied() {
      return denied;
    },
    /** The app was open, and was closed. */
    get revoked() {
      return revoked;
    },
    get failed() {
      return failed;
    },
    get ready() {
      return ready;
    },
  };
}
