import { tick, untrack } from "svelte";
import type {
  ChatActions,
  ChatBridge,
  ChatMessage,
} from "../../../app/chatTypes";
import type { Room } from "../../../../shared/room";
import { flatText } from "../../../../shared/inline/flatten";
import { markdownShortcut } from "../../composer/markdownShortcuts";
import { failureText } from "../../snackbar/model";
import { keepEdit, stopEditing, takeEdit } from "../editing";
import { createEditorMentions } from "./mentions.svelte";

export type EditorProps = {
  message: ChatMessage;
  actions: ChatActions;
  vb: ChatBridge;
  room: Room;
};
/** Its mention links read as the current @names (mentions-as-links plan, PR 2): you edit what you see, and the server
 *  links the @names again on save, so they are chips again. */
const editable = ({ message, vb }: EditorProps) =>
  flatText(
    message.text ?? "",
    (kind, id) => (kind === "agent" ? vb.agentsById?.[id]?.full : undefined),
    undefined,
    // A time token stays as written, so the save keeps its instant.
    null,
  );

export type MessageEditing = ReturnType<typeof createMessageEditor>;
/** Your message, edited in place: its text, its @ list, and the same "msg.edit" the edit dialog sent. */
export function createMessageEditor(props: () => EditorProps) {
  const shown = untrack(() => editable(props()));
  const edited = () => {
    const { message, room } = props();
    return { room: room.id, id: message.id, me: room.me };
  };
  let text = $state.raw(takeEdit(untrack(edited), shown) ?? shown),
    busy = $state.raw(false),
    error = $state.raw("");
  let active = true,
    box: HTMLTextAreaElement | undefined;

  async function put(start: number, end: number, inserted: string) {
    text = text.slice(0, start) + inserted + text.slice(end);
    await tick();
    if (!active || !box) return;
    const caret = start + inserted.length;
    box.focus();
    box.setSelectionRange(caret, caret);
  }
  const mentions = createEditorMentions(props, {
    get text() {
      return text;
    },
    put,
  });
  const cancel = () => stopEditing(props().message.id);
  /** The phone's Back. Nobody said Cancelar, so the words wait for the next time. */
  function leave() {
    keepEdit(edited(), shown, text);
    cancel();
  }
  async function save() {
    // An empty text does not delete the message: that is the delete button, which asks first.
    if (busy || !text.trim()) return;
    if (text === shown) return cancel();
    busy = true;
    error = "";
    const { actions, message } = props();
    const outcome = await actions.request({
      t: "msg.edit",
      id: message.id,
      text,
    });
    if (!active) return;
    busy = false;
    if (outcome.ok) return cancel();
    // The room's reason in the person's words (snackbar/refusals.ts: "Você só pode editar…"), never its own text.
    error = props().vb.t(
      failureText(outcome, "Não deu para editar a mensagem."),
    );
  }
  $effect(() => () => {
    active = false;
  });
  return {
    mentions,
    get text() {
      return text;
    },
    set text(value) {
      text = value;
    },
    get busy() {
      return busy;
    },
    get error() {
      return error;
    },
    cancel,
    leave,
    save,
    emoji(value: string) {
      if (box) void put(box.selectionStart, box.selectionEnd, value);
    },
    keydown(event: KeyboardEvent) {
      if (event.isComposing || mentions.key(event) || markdownShortcut(event))
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      } else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void save();
      }
    },
    /** The box opens with the caret at the end of the text. */
    attach(node: HTMLTextAreaElement) {
      box = node;
      node.focus();
      node.setSelectionRange(node.value.length, node.value.length);
      // The whole editor in view, its "esc / enter" line too (ArrowUp from the composer opens it at the list's foot).
      node
        .closest("[data-message-editor]")
        ?.scrollIntoView({ block: "nearest" });
      return () => {
        box = undefined;
      };
    },
  };
}
