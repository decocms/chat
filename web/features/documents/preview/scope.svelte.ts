import { get } from "svelte/store";
import type { PanelProps } from "../../../app/panels";
import type { AppTarget } from "../../apps/model";
import type { RichActions } from "../../rich-text/types";
import { createDocumentAppAuthority } from "../appMarkers";
import type { DocumentSession } from "../session";
import type { DocumentProps } from "../types";

/** What the drawn doc may do: only while the session still has the doc that this preview was made for (its account, room
 *  and thread), and it is on screen. */
export function createDocumentScope(
  owner: DocumentSession,
  epicId: string | null,
  props: () => DocumentProps,
) {
  const { me: account, id: roomId } = props().room;
  let active = true;
  const stop = () => {
    active = false;
  };
  $effect(() => stop);
  const current = () => {
    const target = owner.target();
    return (
      active &&
      owner.authorized() &&
      target?.account === account &&
      target.roomId === roomId &&
      target.epicId === epicId
    );
  };
  const actions: RichActions = {
    navigate: (id, thread) => {
      if (current()) props().actions.navigate(id, thread);
    },
    openFile: (file) => {
      if (current()) props().actions.openFile(file);
    },
    navigateRich: (target) => {
      if (current()) props().actions.navigateRich?.(target);
    },
    openFileReference: (file) => {
      if (current()) props().actions.openFileReference?.(file);
    },
    openAppLink: (link) => {
      if (current()) props().actions.openAppLink?.(link);
    },
    ensureFileIndex: () => {
      if (current()) props().actions.ensureFileIndex?.();
    },
  };
  const taskProps: PanelProps = $derived({
    ...props().taskProps,
    send: (command) => (current() ? props().taskProps.send(command) : false),
    request: (command) =>
      current()
        ? props().taskProps.request(command)
        : Promise.resolve({ ok: false, error: "disconnected" }),
  });
  return {
    epicId,
    current,
    /** Whether the app with this key is still in the live text. */
    appCurrent: createDocumentAppAuthority(
      () => get(owner.state).text,
      current,
    ),
    actions,
    openApp: (target: AppTarget) => {
      if (current()) props().openApp?.(target);
    },
    /** `next` in place of `from`, when the live text is still `from`. */
    rewrite: (from: string, next: string) => {
      const target = current() ? owner.target() : null;
      if (target) owner.rewrite(target, from, next);
    },
    get taskProps() {
      return taskProps;
    },
  };
}
export type DocumentScope = ReturnType<typeof createDocumentScope>;
