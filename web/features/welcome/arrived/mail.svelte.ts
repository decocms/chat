import { untrack } from "svelte";
import type { ApplicationLanguage } from "../../application/copy";
import { createPeopleRequest } from "../../people/api";
import { inviteIssue, splitEmails, type PeopleRoom } from "../../people/model";
import { createPeopleSession } from "../../people/session";
import { welcomeText } from "../copy";

/** "Convidar por e-mail": each email is the room's invite (POST /api/books/:id/members), as the Equipe's dialog sends
 *  it. */
export function createMail(
  props: () => { room: PeopleRoom; lang: ApplicationLanguage },
) {
  const { id } = untrack(props).room;
  const people = createPeopleSession(id),
    http = createPeopleRequest(id);
  let emails = $state.raw(""),
    sending = $state.raw(false),
    result = $state.raw<{ ok: boolean; text: string } | null>(null);
  $effect(() => people.sync(props().room));
  let alive = true;
  const stop = () => {
    alive = false;
    people.dispose();
  };
  $effect(() => stop);
  const say = (
    ...[key, vars]: [
      Parameters<typeof welcomeText>[1],
      Record<string, string | number>,
    ]
  ) => welcomeText(props().lang, key, vars);
  const refuse = (text: string) => (result = { ok: false, text });
  return {
    get emails() {
      return emails;
    },
    /** What you typed; it takes the last result away. */
    set emails(next) {
      emails = next;
      result = null;
    },
    get sending() {
      return sending;
    },
    get result() {
      return result;
    },
    forget() {
      result = null;
    },
    async send() {
      if (sending) return;
      const { room } = props();
      const list = splitEmails(emails);
      if (!list.length) return;
      const bad = list.filter((email) => inviteIssue(room, email));
      if (bad.length) {
        refuse(say("inviteInvalid", { emails: bad.join(", ") }));
        return;
      }
      sending = true;
      result = null;
      const results = await Promise.all(
        list.map((email) =>
          people.mutate(
            room.pending?.includes(email) ? "resend" : "invite",
            email,
            http,
          ),
        ),
      );
      if (!alive) return;
      sending = false;
      const failed = list.filter((_, index) => !results[index]).join(", ");
      emails = failed;
      if (failed) {
        refuse(say("inviteFailed", { emails: failed }));
        return;
      }
      result = {
        ok: true,
        text:
          list.length === 1
            ? say("inviteSent", { who: list[0]! })
            : say("inviteSentMany", { n: list.length }),
      };
    },
  };
}
export type Mail = ReturnType<typeof createMail>;
