// Pamela's notice (Gimenes, Inbox v3): the desktop Home's page while nothing is open (HomeNotice). The date line, a
// short title and one sentence about the Inbox's threads unread for you (a thread's red number), each one a link to
// it. Plain rules, no phrase bank. Pure.
import type { ThreadInboxRow } from "./threadInbox";

export type NoticeCopy = (
  pt: string,
  vars?: Record<string, string | number>,
) => string;

/** At most this many threads are named in the sentence; the rest are "e mais N". */
export const NOTICE_NAMES = 3;

/** The weekday as the date line and the title say it ("Sábado", "Saturday"). */
export function noticeDay(date: Date, locale: string) {
  const day = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date);
  return day.charAt(0).toLocaleUpperCase(locale) + day.slice(1);
}

/** The date line: "Sábado, 12 de dezembro". */
export const noticeDate = (date: Date, locale: string) =>
  `${noticeDay(date, locale)}, ${new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
  }).format(date)}`;

/** The sky beside the date: the sun by day, the moon at night. */
export const noticeSky = (hour: number) =>
  hour >= 6 && hour < 19 ? ("sun" as const) : ("moon-01" as const);

/** A part of the sentence: text, or a thread's title that opens it (`key`). */
export type NoticePart = { text: string; key?: string };

export type Notice = {
  title: string;
  /** The sentence, in parts (the threads' titles are links). */
  sentence: NoticePart[];
  /** The quiet line under it. */
  quiet: string;
  /** How many threads are unread for you. */
  unread: number;
};

/** The notice for the Inbox's rows (open threads, the list's order) on `day` ("Sábado"). */
export function notice(
  rows: readonly ThreadInboxRow[],
  day: string,
  t: NoticeCopy,
): Notice {
  const unread = rows.filter((row) => row.strong);
  const n = unread.length;
  if (!n)
    return {
      title: t("{day} sem novidades", { day }),
      sentence: [
        {
          text: rows.length
            ? t(
                "Nada novo pra você. As threads em que você está continuam no Inbox.",
              )
            : t(
                "Quando alguém falar com você numa thread, ela aparece no Inbox.",
              ),
        },
      ],
      quiet: t("Se chegar algo, aparece lá e o número sobe."),
      unread: 0,
    };
  const named = unread.slice(0, NOTICE_NAMES);
  const more = n - named.length;
  const sentence: NoticePart[] = [
    {
      text:
        n === 1
          ? t("Uma thread tem mensagem nova:")
          : t("{n} threads têm mensagem nova:", { n }),
    },
    { text: " " },
  ];
  named.forEach((row, index) => {
    if (index > 0)
      sentence.push({
        text: index === named.length - 1 && !more ? ` ${t("e")} ` : ", ",
      });
    sentence.push({ text: row.item.title, key: row.key });
  });
  if (more) sentence.push({ text: ` ${t("e mais {n}", { n: more })}` });
  sentence.push({ text: "." });
  return {
    title:
      n === 1
        ? t("{day} com uma novidade", { day })
        : t("{day} com {n} novidades", { day, n }),
    sentence,
    quiet:
      n === 1
        ? t("Ela está no Inbox. Se chegar algo, aparece lá e o número sobe.")
        : t("Elas estão no Inbox. Se chegar algo, aparece lá e o número sobe."),
    unread: n,
  };
}
