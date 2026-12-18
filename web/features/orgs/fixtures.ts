// Test data for the orgs preview (`?preview=orgs`). Fictional orgs, people and emails on `.test` domains (docs/workflow.md:
// "Use test data only"). Each export is a seam that the real data replaces (see the pull request, "Para o Viktor conectar").
import type { RoomSummary } from "../home/model";
import type { Org, OrgPerson, OrgRoom } from "./model";

export const ME = "rafa@deco.test";

/** Seam: `GET /api/_me/organizations` (Studio's orgs of the person, with role and domain). */
export const ORGS: readonly Org[] = [
  {
    id: "org-deco",
    slug: "deco",
    name: "deco",
    logo: null,
    domain: "deco.test",
    role: "admin",
    personal: false,
    mainRoomId: "r-deco-geral",
    members: 42,
  },
  {
    id: "org-aurora",
    slug: "aurora-moda",
    name: "Aurora Moda",
    logo: null,
    domain: "aurora.test",
    role: "user",
    personal: false,
    mainRoomId: "r-aurora-geral",
    members: 18,
  },
  {
    id: "org-pessoal",
    slug: "rafa",
    name: "Pessoal",
    logo: null,
    domain: null,
    role: "owner",
    personal: true,
    mainRoomId: null,
    members: 1,
  },
];

/** An org you are not a member of: you are an external guest in one of its rooms. Seam: the room's org (`books.org_id`)
 *  with its name and logo, sent with the room, because `/api/_me/organizations` lists only your own orgs. */
export const GUEST_ORGS: readonly Org[] = [
  {
    id: "org-brisa",
    slug: "brisa-cafe",
    name: "Brisa Café",
    logo: null,
    domain: "brisa.test",
    role: "user",
    personal: false,
    mainRoomId: null,
    members: 9,
  },
];

/** Seam: the org ids of each person you meet in a room (Studio membership, else the email's domain). */
export const PEOPLE: readonly OrgPerson[] = [
  {
    email: ME,
    name: "Rafa Teste",
    orgIds: ["org-deco", "org-aurora", "org-pessoal"],
  },
  { email: "ana@deco.test", name: "Ana Lima", orgIds: ["org-deco"] },
  {
    email: "bruno@deco.test",
    name: "Bruno Lima",
    orgIds: ["org-deco", "org-aurora"],
  },
  { email: "carla@aurora.test", name: "Carla Souza", orgIds: ["org-aurora"] },
  { email: "davi@aurora.test", name: "Davi Rocha", orgIds: ["org-aurora"] },
  { email: "lia@estudio.test", name: "Lia Martins", orgIds: [] },
  { email: "marina@brisa.test", name: "Marina Prado", orgIds: ["org-brisa"] },
  { email: "theo@brisa.test", name: "Theo Alves", orgIds: ["org-brisa"] },
  { email: "joao@amigos.test", name: "João Reis", orgIds: [] },
];

/** Seam: `/api/me` books with `org_id` and "Aberta para membros da <org>" (`openToOrg`). */
export const ROOMS: readonly OrgRoom[] = [
  {
    id: "r-deco-geral",
    title: "Geral",
    orgId: "org-deco",
    openToOrg: true,
    members: [ME, "ana@deco.test", "bruno@deco.test"],
  },
  {
    id: "r-aurora-site",
    title: "Site novo",
    orgId: "org-aurora",
    openToOrg: false,
    members: [
      ME,
      "carla@aurora.test",
      "davi@aurora.test",
      "bruno@deco.test",
      "lia@estudio.test",
    ],
  },
  {
    id: "r-deco-produto",
    title: "Produto chat",
    orgId: "org-deco",
    openToOrg: true,
    members: [ME, "ana@deco.test", "bruno@deco.test"],
  },
  {
    id: "r-brisa-campanha",
    title: "Campanha de inverno",
    orgId: "org-brisa",
    openToOrg: false,
    members: ["marina@brisa.test", "theo@brisa.test", ME],
  },
  {
    id: "r-aurora-geral",
    title: "Geral",
    orgId: "org-aurora",
    openToOrg: true,
    members: [ME, "carla@aurora.test", "davi@aurora.test", "bruno@deco.test"],
  },
  {
    id: "r-deco-design",
    title: "Design",
    orgId: "org-deco",
    openToOrg: false,
    members: [ME, "ana@deco.test", "lia@estudio.test"],
  },
  {
    id: "r-pessoal-ideias",
    title: "Ideias",
    orgId: "org-pessoal",
    openToOrg: false,
    members: [ME, "joao@amigos.test"],
  },
];

/** The single-org person of the scenario "Em 1 org": only deco's rooms, and nothing about orgs shows. */
export const ONE_ORG: readonly Org[] = ORGS.filter((o) => o.id === "org-deco");

/** The rail's tile of a fixture room: a `/api/me` book with only what the tile reads. */
export function railBook(room: OrgRoom, index: number): RoomSummary {
  return {
    id: room.id,
    title: room.title,
    folder: null,
    summary: null,
    updated_at: 0,
    created_at: index,
    icon: null,
    busy_until: room.id === "r-aurora-site" ? Number.MAX_SAFE_INTEGER : null,
    position: index,
    tint: null,
    opened_at: null,
    last_human_id: room.id === "r-brisa-campanha" ? 9 : 1,
    last_agent_id: 1,
    read_id: 1,
    sandboxes_running: 0,
    members: room.members.join(","),
  };
}

export type PreviewMessage = {
  id: number;
  author: string;
  agent?: string;
  text: string;
  time: string;
};

/** Seam: the room's messages (the real chat draws them; only the author line gets the badge). */
export const MESSAGES: Readonly<Record<string, readonly PreviewMessage[]>> = {
  "r-aurora-site": [
    {
      id: 1,
      author: "carla@aurora.test",
      text: "Subi as fotos novas da coleção na pasta. Dá pra trocar o banner da home ainda hoje?",
      time: "10:02",
    },
    {
      id: 2,
      author: "lia@estudio.test",
      text: "Mandei duas versões do banner no doc. A segunda tem o texto maior pro celular.",
      time: "10:05",
    },
    {
      id: 3,
      author: "bruno@deco.test",
      text: "Vou com a segunda. @rafa consegue revisar o layout no celular?",
      time: "10:09",
    },
    {
      id: 4,
      author: ME,
      agent: "claude",
      text: "Revisei em 390 px: o título quebra em duas linhas e o botão fica visível sem rolar. Pronto pra publicar.",
      time: "10:12",
    },
  ],
  "r-brisa-campanha": [
    {
      id: 1,
      author: "marina@brisa.test",
      text: "Bem-vindo, Rafa! Aqui é a sala da campanha. O briefing está fixado.",
      time: "09:40",
    },
    {
      id: 2,
      author: ME,
      text: "Obrigado! Li o briefing, mando as primeiras ideias até amanhã.",
      time: "09:44",
    },
  ],
};
