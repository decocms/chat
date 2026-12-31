// The message that app_open posts (src/agent.ts): one card that names an app and opens it. The web draws it as the
// app's attachment card (web/features/chat/AppCard.svelte), the same card as an uploaded room app, so a room shows one
// app card, not two different ones (Pam, deco.chat thread 67ed84b9, msg 10661). The card spec stays for the other
// clients, which draw it as a usual card until they read it with the same test.

/** The card spec of app_open: a Card (title), a muted Text (meta), Actions with one LinkButton to `#app:<ref>`. */
export function appOpenCard(title: string, meta: string, ref: string) {
  return {
    root: "c",
    elements: {
      c: { type: "Card", props: { title }, children: ["t", "a"] },
      t: { type: "Text", props: { text: meta, style: "muted" } },
      a: { type: "Actions", children: ["b"] },
      b: {
        type: "LinkButton",
        props: { label: `Abrir ${title}`, url: `#app:${ref}` },
      },
    },
  };
}

export type AppOpenCard = {
  title: string;
  /** The muted line: "apps/<name>.html · app da sala", or "<connection> · app da sala | app de <who>". */
  meta: string;
  /** The link: `#app:room/<name>` or `#app:<connection id>/<tool>?<args>`. */
  url: string;
};

type El = {
  type?: unknown;
  props?: Record<string, unknown>;
  children?: unknown;
};

/**
 * The app that a message's card opens, when the card is exactly what appOpenCard writes: its shape, its muted meta line
 * and its "Abrir <title>" label (also the messages app_open posted before this test existed). Null for any other card,
 * also an agent's own card with one button to an app: its text must stay.
 */
export function appOpenCardOf(
  card: string | null | undefined,
): AppOpenCard | null {
  if (!card || !card.includes('"#app:') || card.length > 10_000) return null;
  try {
    const spec = JSON.parse(card) as {
      root?: unknown;
      elements?: Record<string, El>;
    };
    const els = spec.elements;
    if (!els || typeof spec.root !== "string") return null;
    const root = els[spec.root];
    const kids = (el: El | undefined) =>
      Array.isArray(el?.children) ? (el.children as unknown[]) : [];
    if (root?.type !== "Card" || kids(root).length !== 2) return null;
    const [textId, actionsId] = kids(root);
    const text = els[String(textId)];
    const actions = els[String(actionsId)];
    if (text?.type !== "Text" || actions?.type !== "Actions") return null;
    if (kids(actions).length !== 1) return null;
    const link = els[String(kids(actions)[0])];
    const title = root.props?.title;
    const meta = text.props?.text ?? text.props?.content; // raw-text: the card's muted line, not a message
    const url = link?.props?.url;
    if (
      link?.type !== "LinkButton" ||
      text.props?.style !== "muted" ||
      typeof title !== "string" ||
      !title ||
      typeof meta !== "string" ||
      typeof url !== "string" ||
      !url.startsWith("#app:") ||
      link.props?.label !== `Abrir ${title}` ||
      !/ · app (da sala|de \S.*)$/.test(meta)
    )
      return null;
    return { title, meta, url };
  } catch {
    return null;
  }
}
