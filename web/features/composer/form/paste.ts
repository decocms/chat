/** The dialog or the sheet that is open now. */
const openModal = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      'dialog[open],[role="dialog"],[role="alertdialog"]',
    ),
  ].find(
    (element) =>
      element.dataset.state !== "closed" &&
      !element.hidden &&
      element.getAttribute("aria-hidden") !== "true",
  );
const isField = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || /^(INPUT|TEXTAREA)$/.test(target.tagName));
/** A DM on a computer: its list is the app shell's (<aside data-home-dms>, #866), beside the room layout, so a paste
 *  with the focus on a DM row is the open DM's too. So is a paste while a menu is open (the top bar's ⋮): the menu holds
 *  the focus in its content, portalled to <body> (Gimenes). */
const inZone = (node: Node, zone: HTMLElement | null) =>
  !!zone?.contains(node) ||
  (node instanceof Element &&
    !!node.closest('[data-home-dms],[data-slot="dropdown-menu-content"]'));
const outside = (node: Node, zone: HTMLElement | null) =>
  node !== document.body && !inZone(node, zone);

/** A paste in the room is for this composer: not one in another field, in a dialog, or beside the room. */
export function pasteIsOurs(
  { target }: ClipboardEvent,
  field: HTMLTextAreaElement | null,
  zone: HTMLElement | null,
) {
  if (!field?.isConnected) return false;
  if (target !== field && (isField(target) || openModal())) return false;
  if (target instanceof Node && outside(target, zone)) return false;
  const focused = document.activeElement;
  return !(
    target !== field &&
    focused instanceof HTMLElement &&
    outside(focused, zone)
  );
}
/** The files of a paste. Some browsers give them only as items. */
export function pastedFiles({ clipboardData }: ClipboardEvent): File[] {
  const files = [...(clipboardData?.files ?? [])];
  if (files.length) return files;
  return [...(clipboardData?.items ?? [])]
    .filter((item) => item.kind === "file")
    .flatMap((item) => item.getAsFile() ?? []);
}
