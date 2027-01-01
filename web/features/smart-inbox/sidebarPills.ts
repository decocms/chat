/** The pills of the smart Inbox's sidebar, in their order; `counts`: the numbers of Não lidas and Esperando você. */
export const sidebarPills = (
  t: (pt: string) => string,
  counts: { unread: number; waiting: number } | undefined,
) => [
  {
    id: "all" as const,
    label: t("Pra você"),
    tooltip: t("Threads e conversas para você, de todas as salas"),
  },
  {
    id: "dms" as const,
    label: t("DMs"),
    tooltip: t("Suas mensagens diretas e grupos"),
  },
  {
    id: "unread" as const,
    label: t("Não lidas"),
    tooltip: t("Só o que tem novidade para você"),
    count: counts?.unread,
  },
  {
    id: "waiting" as const,
    label: t("Esperando você"),
    tooltip: t("Pedem algo a você"),
    count: counts?.waiting,
  },
  {
    id: "open" as const,
    label: t("Abertas"),
    tooltip: t("Threads abertas, sem as DMs"),
  },
];

/** The people of a search with no room: a person is their email. */
export const noPeople = (
  t: (pt: string, vars?: Record<string, string | number>) => string,
) => ({
  me: "",
  members: [],
  vb: { t, name: (email: string) => email, avatarVersion: () => null },
});
