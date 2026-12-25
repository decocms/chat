import { syntaxTree } from "@codemirror/language";
import { Prec, type EditorState } from "@codemirror/state";
import {
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { get } from "svelte/store";
import { reportDocSlash } from "./api";
import {
  bindSlashApply,
  bindSlashDismiss,
  closeSlash,
  filterSlash,
  slashInsert,
  slashMenu,
  slashRange,
  type SlashId,
} from "./slash";

function inCode(state: EditorState, pos: number) {
  let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, -1);
  while (node) {
    if (
      node.name === "FencedCode" ||
      node.name === "CodeBlock" ||
      node.name === "CodeText" ||
      node.name === "InlineCode"
    )
      return true;
    node = node.parent;
  }
  return false;
}

function typedSlash(update: ViewUpdate) {
  return update.transactions.some((tr) => {
    if (!tr.isUserEvent("input.type")) return false;
    let hit = false;
    tr.changes.iterChanges((_a, _b, _c, _d, inserted) => {
      if (inserted.toString().includes("/")) hit = true;
    });
    return hit;
  });
}

export function slashExtension(roomId: string) {
  let view: EditorView | undefined;
  let live = false;
  let liveAt: number | null = null;
  const stop = () => {
    live = false;
    liveAt = null;
  };
  const pick = (id?: SlashId) => {
    if (!view || !view.hasFocus) return false;
    const menu = get(slashMenu);
    const chosen = id ?? menu.ids[menu.index];
    if (!menu.open || !chosen) return false;
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    const found = slashRange(line.text, head - line.from);
    if (!found) return false;
    const from = line.from + found.from;
    const block = slashInsert(chosen);
    view.dispatch({
      changes: { from, to: head, insert: block.text },
      selection: { anchor: from + block.cursor },
      userEvent: "input",
    });
    stop();
    closeSlash();
    view.focus();
    return true;
  };
  const move = (delta: number) => {
    const menu = get(slashMenu);
    if (!menu.open || !menu.ids.length) return false;
    const index = (menu.index + delta + menu.ids.length) % menu.ids.length;
    slashMenu.set({ ...menu, index });
    return true;
  };
  const sync = (editor: EditorView, typed: boolean) => {
    const menu = get(slashMenu);
    const sel = editor.state.selection.main;
    if (!editor.hasFocus || !sel.empty) {
      stop();
      if (menu.open) closeSlash();
      return;
    }
    const line = editor.state.doc.lineAt(sel.head);
    const found = slashRange(line.text, sel.head - line.from);
    if (!found || inCode(editor.state, sel.head)) {
      stop();
      if (menu.open) closeSlash();
      return;
    }
    const slashAt = line.from + found.from;
    if (typed) {
      if (!live) reportDocSlash(roomId);
      live = true;
      liveAt = slashAt;
    }
    if (!live || liveAt !== slashAt) {
      stop();
      if (menu.open) closeSlash();
      return;
    }
    const ids = filterSlash(found.query);
    if (!ids.length) {
      closeSlash();
      return;
    }
    const coords = editor.coordsAtPos(sel.head);
    if (!coords) return;
    const same =
      menu.open && menu.query === found.query && menu.ids.join() === ids.join();
    const next = {
      open: true,
      ids,
      index: same ? Math.min(menu.index, ids.length - 1) : 0,
      query: found.query,
      left: coords.left,
      top: coords.top,
      bottom: coords.bottom,
    };
    if (
      menu.open === next.open &&
      menu.index === next.index &&
      menu.query === next.query &&
      menu.left === next.left &&
      menu.top === next.top &&
      menu.bottom === next.bottom &&
      menu.ids.join() === next.ids.join()
    )
      return;
    slashMenu.set(next);
  };
  return [
    Prec.highest(
      keymap.of([
        {
          key: "ArrowDown",
          run: () => get(slashMenu).open && move(1),
        },
        {
          key: "ArrowUp",
          run: () => get(slashMenu).open && move(-1),
        },
        {
          key: "Enter",
          run: () => get(slashMenu).open && pick(),
        },
        {
          key: "Tab",
          run: () => get(slashMenu).open && pick(),
        },
        {
          key: "Escape",
          run: () => {
            if (!get(slashMenu).open) return false;
            stop();
            closeSlash();
            return true;
          },
        },
      ]),
    ),
    EditorView.updateListener.of((update) => {
      view = update.view;
      if (
        update.docChanged ||
        update.selectionSet ||
        update.focusChanged ||
        update.geometryChanged
      )
        sync(update.view, typedSlash(update));
    }),
    EditorView.domEventHandlers({
      blur(event) {
        const next = event.relatedTarget;
        if (
          next instanceof Node &&
          document.getElementById("doc-slash-menu")?.contains(next)
        )
          return false;
        stop();
        closeSlash();
        return false;
      },
    }),
    ViewPlugin.define((editor) => {
      view = editor;
      const unbind = bindSlashApply((id) => {
        pick(id);
      });
      const unbindDismiss = bindSlashDismiss(stop);
      return {
        destroy() {
          stop();
          unbind();
          unbindDismiss();
          closeSlash();
        },
      };
    }),
  ];
}

export function slashAria() {
  const menu = get(slashMenu);
  if (!menu.open) return {};
  const id = menu.ids[menu.index];
  return {
    "aria-controls": "doc-slash-menu",
    ...(id ? { "aria-activedescendant": `doc-slash-${id}` } : {}),
  };
}
