/** "Convidar pessoas" (web/features/people/invite) without a browser: what goes out, and the step of a Sala privada. */
import { expect, test } from "bun:test";
import type { PeopleRequest } from "../web/features/people/api";
import { createInvite } from "../web/features/people/invite/invite.svelte";
import type { InviteDialogProps } from "../web/features/people/InviteDialog.svelte";
import { svelteHtml } from "./svelte-html";

// The browser build of Svelte, as scripts/svelte-modules.ts compiles our rune modules.
const { effect_root: effectRoot, flush } =
  await import("svelte/internal/client");

const draw = await svelteHtml(["features/people/invite/InvitePending"]);
const ME = "ana@example.com";
/** An invite over a room, with what it asked the server and what it told the person. */
function setup(
  book: Record<string, unknown> = {},
  answer: (email: string) => Promise<void> = async () => {},
  room: object = {},
) {
  const asked: unknown[][] = [],
    notices: string[] = [],
    dialog = { open: true };
  const request: PeopleRequest = async (action, email, confirm) => {
    asked.push([action, email, confirm]);
    await answer(email);
  };
  const props = {
    room: {
      id: "sala",
      me: ME,
      book: { title: "Folha de pagamento", owner: ME, ...book },
      members: [ME],
      online: [],
      pending: ["velho@example.com"],
      invited: ["velho@example.com"],
      ...room,
    },
    friends: [],
    vb: {
      t: (text: string, vars?: Record<string, string | number>) =>
        text.replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
      name: (email: string) => email.split("@")[0] ?? "",
      avatarVersion: () => null,
      notice: (text: string) => void notices.push(text),
    },
    request,
  } as unknown as InviteDialogProps;
  let invite!: ReturnType<typeof createInvite>;
  const stop = effectRoot(() => {
    invite = createInvite(() => props, dialog);
  });
  flush();
  const write = (text: string) => {
    invite.query = text;
    invite.typing();
  };
  return { invite, asked, notices, dialog, write, stop };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test("each email is one request, and a waiting invite is sent again", async () => {
  const { invite, asked, write, stop } = setup();
  write("bia@example.com, velho@example.com ");
  expect(invite.ready).toEqual(["bia@example.com", "velho@example.com"]);
  invite.send();
  expect(invite.sending).toBe(true);
  expect(asked).toEqual([
    ["invite", "bia@example.com", undefined],
    ["resend", "velho@example.com", undefined],
  ]);
  stop();
});

test("a Sala privada asks for the room's name before anything goes out", async () => {
  const { invite, asked, write, stop } = setup({ private: 1 });
  write("bia@example.com ");
  invite.send();
  await settle();
  expect(invite.reviewing).toBe(true);
  expect(asked).toEqual([]);
  expect(invite.canSend).toBe(false);
  // Another name, and Enter: nothing goes out.
  invite.typedName = "Folha";
  invite.confirmName();
  invite.send();
  await settle();
  expect(asked).toEqual([]);
  // "Voltar" keeps who was picked.
  invite.back();
  expect(invite.reviewing).toBe(false);
  expect(invite.ready).toEqual(["bia@example.com"]);
  // The step starts again with an empty name.
  invite.send();
  await settle();
  expect(invite.typedName).toBe("");
  invite.typedName = "Folha de pagamento";
  expect(invite.canSend).toBe(true);
  invite.confirmName();
  await settle();
  expect(asked).toEqual([["invite", "bia@example.com", "Folha de pagamento"]]);
  stop();
});

test("only the owner of a Sala privada invites", async () => {
  const { invite, asked, write, stop } = setup({
    private: 1,
    owner: "outra@example.com",
  });
  write("bia@example.com ");
  expect(invite.ownerOnly).toBe(true);
  expect(invite.canSend).toBe(false);
  invite.send();
  await settle();
  expect(invite.reviewing).toBe(false);
  expect(asked).toEqual([]);
  stop();
});

test("a refused invite stays in the field with its reason", async () => {
  const { invite, write, dialog, stop } = setup({}, async () => {
    throw new Error("no");
  });
  write("bia@example.com ");
  invite.send();
  await settle();
  expect(dialog.open).toBe(true);
  expect(invite.ready).toEqual(["bia@example.com"]);
  expect(Object.keys(invite.failures)).toEqual(["bia@example.com"]);
  stop();
});

test("the list of pending invites draws: one waiting, one declined, and nobody", () => {
  const pending = (more: object) => {
    const { invite, stop } = setup({}, async () => {}, more);
    const html = draw("InvitePending", { invite });
    stop();
    return html;
  };
  const two = pending({
    pending: ["velho@example.com"],
    invited: ["velho@example.com", "nao@example.com"],
    declined: ["nao@example.com"],
  });
  expect(two).toContain("velho@example.com");
  expect(two).toContain("nao@example.com");
  expect(two).not.toContain("data-invite-pending-empty");
  expect(pending({ pending: [], invited: [] })).toContain(
    "data-invite-pending-empty",
  );
});
