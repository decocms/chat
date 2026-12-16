import type { ApplicationLanguage } from "../application/copy";

/** The words of the onboarding flow preview (`/?preview=onboarding-flow`): a design board, not the product. */
const pt = {
  title: "Onboarding: prints do produto",
  hint: "Arraste para mover. Roda ou pinça para zoom. Prints do app rodando local, com dados de teste.",
  fit: "Ajustar",
  zoomIn: "Aproximar",
  zoomOut: "Afastar",
  proposal: "proposta",
  changed: "muda neste PR",
  laneWeb: "Web",
  laneWebNote: "Uma ação: Copiar prompt. A pessoa cola no agent dela.",
  laneDesk: "Desktop",
  laneDeskNote:
    "Build web no tamanho do app: o app desktop (Rust) não roda aqui. Computador e runner simulados.",
  frameLogin: "Login",
  frameWelcome: "Onboarding 1 de 2: nome e @",
  frameRooms: "Onboarding 2 de 2: salas da empresa",
  frameTour: "Tour",
  frameWebInbox: "Inbox sem agent e sem runner: só Copiar prompt",
  frameWebCopied: "Copiado: a pessoa cola no agent dela",
  frameWebConsent: "O agent pede acesso: Permitir",
  frameDeskInbox: "Runner online neste computador: Ligar agent",
  frameDeskAgents:
    "Seus agents: Ligar como @claude. Proposta: o app liga sozinho ao achar a CLI",
  frameAgentOnline: "Agent online na sala",
  frameInbox: "Inbox com a primeira revisão do agent",
  arrowEnter: "Entrar com a deco",
  arrowContinue: "Continuar",
  arrowWeb: "está na web",
  arrowDesk: "está no app",
  arrowCopy: "clicou Copiar prompt",
  arrowPasted: "colou no agent",
  arrowAllow: "clicou Permitir",
  arrowLigar: "clicou Ligar agent",
  arrowOnline: "agent online",
  arrowInbox: "abriu a Inbox",
} as const;
export type FlowCopyKey = keyof typeof pt;
const en: Record<FlowCopyKey, string> = {
  title: "Onboarding: product screenshots",
  hint: "Drag to move. Wheel or pinch to zoom. Screens of the app running locally, with test data.",
  fit: "Fit",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  proposal: "proposal",
  changed: "changes in this PR",
  laneWeb: "Web",
  laneWebNote:
    "One action: Copy prompt. The person pastes it into their agent.",
  laneDesk: "Desktop",
  laneDeskNote:
    "Web build at the app's size: the desktop app (Rust) does not run here. Computer and runner faked.",
  frameLogin: "Sign-in",
  frameWelcome: "Onboarding 1 of 2: name and @",
  frameRooms: "Onboarding 2 of 2: company rooms",
  frameTour: "Tour",
  frameWebInbox: "Inbox with no agent and no runner: only Copy prompt",
  frameWebCopied: "Copied: the person pastes it into their agent",
  frameWebConsent: "The agent asks for access: Allow",
  frameDeskInbox: "Runner online on this computer: Turn on agent",
  frameDeskAgents:
    "Your agents: Turn on as @claude. Proposal: the app turns it on by itself when it finds the CLI",
  frameAgentOnline: "Agent online in the room",
  frameInbox: "Inbox with the agent's first review",
  arrowEnter: "Sign in with deco",
  arrowContinue: "Continue",
  arrowWeb: "is on the web",
  arrowDesk: "is in the app",
  arrowCopy: "clicked Copy prompt",
  arrowPasted: "pasted into the agent",
  arrowAllow: "clicked Allow",
  arrowLigar: "clicked Turn on agent",
  arrowOnline: "agent online",
  arrowInbox: "opened the Inbox",
};
export const flowText = (lang: ApplicationLanguage, key: FlowCopyKey) =>
  lang === "en" ? en[key] : pt[key];
