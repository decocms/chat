import type { MeResult } from "../../../../shared/schemas";
import { navRow } from "../../../lib/components/navRow";
import { homeText, type HomeLanguage } from "../../home/copy";
import { isEmail } from "../../people/model";
import { contacts, matchContacts, type Contact } from "../contacts";

/** Who matches what you typed, without the people that you picked. `stranger`: what you typed is one email outside your
 *  rooms. A message request goes to one email alone: not while you pick people for a conversation. */
export function findPeople(
  me: MeResult,
  query: string,
  picked: readonly Contact[],
) {
  const all = contacts(me);
  const typed = query.trim().toLowerCase();
  const isPicked = (person: Contact) =>
    picked.some((chip) => chip.email === person.email);
  const unknown =
    !picked.length &&
    isEmail(typed) &&
    typed !== me.email &&
    !all.some((person) => person.email === typed);
  return {
    people: matchContacts(
      all.filter((person) => !isPicked(person)),
      query,
    ),
    typed,
    stranger: unknown ? typed : null,
  };
}

/** Your message requests that wait for an answer. */
export const waitingRequests = (me: MeResult) =>
  me.sent.filter((request) => !request.declined);

const ROW = "w-full min-w-0 flex-1 text-left";
/** A row of the "+". In the phone's sheet the rows are as tall as the Chats list's, for the thumb. */
export const rowClass = (sheet: boolean) =>
  navRow({ class: sheet ? `min-h-14 ${ROW}` : ROW });

export const personName = (person: Contact) => person.name || person.email;

/** Where you know this person from: your rooms, or your company. */
export function personDetail(person: Contact, lang: HomeLanguage) {
  if (person.rooms.length)
    return homeText(lang, "inRooms", { rooms: person.rooms.join(", ") });
  return person.domain
    ? homeText(lang, "sameDomain", {
        domain: person.email.split("@")[1] ?? "",
      })
    : "";
}

export const writeTo = (email: string, lang: HomeLanguage) =>
  homeText(lang, "writeTo", { email });
export const removePerson = (person: Contact, lang: HomeLanguage) =>
  homeText(lang, "removePerson", { name: personName(person) });
export const addToGroup = (person: Contact, lang: HomeLanguage) =>
  homeText(lang, "addToGroup", { name: personName(person) });
/** The button of a group: with one person it still waits for another. */
export const groupAction = (n: number, lang: HomeLanguage) =>
  n > 1 ? homeText(lang, "createGroup", { n }) : homeText(lang, "startGroup");
