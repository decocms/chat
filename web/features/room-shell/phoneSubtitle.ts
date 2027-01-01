import type { Room } from "../../../shared/room";

/** The line under a room's or a group's name on a phone, as a WhatsApp group's (B, Gimenes #6016, #6030, #6052). With
 *  someone online, "3 online · 2 agentes"; with only agents, "2 agentes trabalhando"; else the members' names. */
export function roomSubtitle(
  room: Pick<Room, "members" | "me" | "names" | "online">,
  agents: number,
  t: (text: string, vars?: Record<string, string | number>) => string,
) {
  const online = room.members.filter(
    (email) => email !== room.me && room.online.includes(email),
  ).length;
  if (online)
    return [
      t("{n} online", { n: online }),
      agents ? t(agents === 1 ? "1 agente" : "{n} agentes", { n: agents }) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  if (agents)
    return t(
      agents === 1 ? "1 agente trabalhando" : "{n} agentes trabalhando",
      { n: agents },
    );
  const names = room.members
    .filter((email) => email !== room.me)
    .map(
      (email) =>
        (room.names?.[email] ?? email.split("@")[0] ?? "").split(" ")[0],
    );
  const shown = names.slice(0, 5).join(", ");
  return names.length > 5
    ? t("{names} e mais {n}", { names: shown, n: names.length - 5 })
    : shown;
}
