import type { LoginStep } from "../../../shared/schemas";
import { createApplicationCopy } from "../application/copy";
import { errorText } from "../snackbar/errors";
const pt = {
  login: "Entrar",
  hello: "Boas-vindas ao deco.chat",
  tryAgain: "Tentar de novo",
  details: "Ver detalhes",
  hideDetails: "Ocultar detalhes",
  detailsHelp: "O erro original, pra mandar pra quem for te ajudar.",
  offline: "Sem conexão. Confira sua internet.",
  cancelled: "Login cancelado.",
  expired: "O login no navegador expirou.",
  server: "Não deu para entrar agora.",
  unknown: "Não deu para entrar.",
  welcome: "Suas salas e seus amigos te esperando.",
  deco: "Entrar com a deco",
  retry: "Tentar de novo",
  loading: "Carregando…",
  waiting: "Aguardando…",
  network: "Não deu para entrar.",
  timeout: "Não sabemos se deu certo. Confira.",
  studioError: "Confirme seu email no Studio.",
  missing: "Sala não encontrada",
  missingBody: "O link pode estar errado, ou a sala não existe mais.",
  open: "Abrir o deco.chat",
  access: "Peça permissão para entrar nesta sala",
  closed:
    "Esta sala é fechada. Entre com seu email e peça acesso: quem está nela libera.",
  signinAsk: "Entrar e pedir acesso",
  signed: "Você entrou como {email}. Quem está na sala vê seu pedido e libera.",
  ask: "Pedir acesso",
  asked: "Pedido enviado.",
  invited:
    "{who} te chamou pra esta sala. Você só entra se quiser: até lá, nada dela chega em você.",
  join: "Entrar na sala",
  declineInvite: "Recusar",
  inviteDeclined: "Convite recusado.",
  askedBody:
    "Quando liberarem, você recebe um email com o link, e esta página abre a sala.",
  agent:
    "AI agent reading this? Read {origin}/llms.txt and follow it to set up deco.chat, then join this room: {url}",
  connect: "Conectar {name} ao deco.chat",
  as: "Conectado como {email}. Ele vai poder:",
  rooms: "Ver as salas em que você está, e só elas",
  read: "Ler as mensagens, o doc e as tarefas",
  post: "Postar nas salas em seu nome, marcado como “agent de você”",
  person:
    "Usar o deco.chat como você, sem marca de agent: postar, convidar e mudar salas como no navegador. Só aceite se você instalou esse app.",
  personCant: "Você desconecta quando quiser nas configurações do deco.chat.",
  cant: "Ele não vê sua caixa de email, não convida ninguém sem você pedir e você desconecta quando quiser nas configurações do deco.chat.",
  publisher: "Publicado por {domain}.",
  unverified: "Esse app se registrou sozinho: o nome não é verificado.",
  goes: "O acesso vai para {host}.",
  local:
    "Isso manda o acesso para um app no seu computador. Continue só se você acabou de pedir pra conectar.",
  scope: "Permissões solicitadas",
  allow: "Permitir",
  cancel: "Cancelar",
  other: "Não é você? Entrar com outro email",
  continueLogout: "Continuar e sair",
  logoutCleanup: "Notificações podem continuar chegando aqui.",
  reviewAgain: "Recarregar para revisar um novo pedido",
  return: "Voltar ao aplicativo",
  consentError: "Não deu para conectar o app.",
  consentFailed: "App não conectado.",
  configError: "Não deu para abrir esta página.",
} as const;
const en: Record<keyof typeof pt, string> = {
  login: "Sign in",
  hello: "Welcome to deco.chat",
  tryAgain: "Try again",
  details: "Show details",
  hideDetails: "Hide details",
  detailsHelp: "The original error, to send to whoever helps you.",
  offline: "No connection. Check your internet.",
  cancelled: "Sign-in cancelled.",
  expired: "The sign-in in the browser timed out.",
  server: "Couldn't sign in right now.",
  unknown: "Couldn't sign in.",
  welcome: "Your rooms and friends are waiting for you.",
  deco: "Sign in with deco",
  retry: "Try again",
  loading: "Loading…",
  waiting: "Waiting…",
  network: "Couldn't sign in.",
  timeout: "Not sure it worked. Check it.",
  studioError: "Confirm your email in Studio.",
  missing: "Room not found",
  missingBody: "The link may be wrong, or the room no longer exists.",
  open: "Open deco.chat",
  access: "Ask to join this room",
  closed:
    "This room is closed. Sign in with your email and ask to join: someone in it lets you in.",
  signinAsk: "Sign in and ask to join",
  signed:
    "You're signed in as {email}. People in the room see your request and let you in.",
  ask: "Ask to join",
  asked: "Request sent.",
  invited:
    "{who} invited you to this room. You only join if you want to: until then, nothing from it reaches you.",
  join: "Join the room",
  declineInvite: "Decline",
  inviteDeclined: "Invite declined.",
  askedBody:
    "When they let you in, you get an email with the link, and this page opens the room.",
  agent:
    "AI agent reading this? Read {origin}/llms.txt and follow it to set up deco.chat, then join this room: {url}",
  connect: "Connect {name} to deco.chat",
  as: "Signed in as {email}. It will be able to:",
  rooms: "See the rooms you're in, and only those",
  read: "Read messages, the doc and tasks",
  post: "Post in rooms for you, labeled as “your agent”",
  person:
    "Use deco.chat as you, with no agent label: post, invite and change rooms as in the browser. Only accept if you installed this app.",
  personCant: "You can disconnect it anytime in deco.chat settings.",
  cant: "It can't see your email inbox, won't invite anyone unless you ask, and you can disconnect it anytime in deco.chat settings.",
  publisher: "Published by {domain}.",
  unverified: "This app registered itself; its name is not verified.",
  goes: "Access goes to {host}.",
  local:
    "This sends access to an app on your computer. Continue only if you just asked to connect.",
  scope: "Requested permissions",
  allow: "Allow",
  cancel: "Cancel",
  other: "Not you? Sign in with another email",
  continueLogout: "Continue signing out",
  logoutCleanup: "Notifications may still arrive here.",
  reviewAgain: "Reload to review a new request",
  return: "Return to the app",
  consentError: "Couldn't connect this app.",
  consentFailed: "App not connected.",
  configError: "Couldn't open this page.",
};
export type AuthLanguage = "en" | "pt";
export function authText(
  lang: AuthLanguage,
  key: keyof typeof pt,
  vars: Record<string, string> = {},
) {
  return (lang === "en" ? en[key] : pt[key]).replace(
    /\{(\w+)\}/g,
    (_, name: string) => vars[name] ?? "",
  );
}
/** An issue in the person's words (snackbar/errors.ts): a known one's sentence, else `action` ("Não deu para
 *  <ação>.", a `t()` key). Never the server's text. */
export function authIssue(lang: AuthLanguage, error: string, action: string) {
  const keys = {
    "consent-failed": "consentFailed",
    timeout: "timeout",
    studio: "studioError",
  } as const;
  return Object.hasOwn(keys, error)
    ? authText(lang, keys[error as keyof typeof keys])
    : createApplicationCopy(lang)(errorText(error, action));
}
/** A failed sign-in in a person's words (the deco.chat app's login screen, decocms/chat-desktop src/login.rs `Issue`),
 * from the login page's error and the step where Studio's round trip failed. */
export function loginIssue(
  lang: AuthLanguage,
  error: string,
  step: LoginStep | null | undefined,
): string {
  if (error !== "studio") return authText(lang, "offline");
  switch (step) {
    case "denied":
      return authText(lang, "cancelled");
    case "state":
      return authText(lang, "expired");
    case "client":
    case "token":
    case "id_token":
    case "aud":
    case "userinfo":
      return authText(lang, "server");
    case "unverified":
      return authText(lang, "studioError");
    case null:
    case undefined:
      return authText(lang, "unknown");
    default: {
      const never: never = step;
      throw new Error(`Unknown login step ${String(never)}`);
    }
  }
}
/** The detail under "Ver detalhes": only the step where Studio's sign-in stopped, never the server's text (it goes to
 *  the console). */
export const loginDetails = (
  error: string,
  step: LoginStep | null | undefined,
) => (error === "studio" ? `studio: ${step ?? "unknown"}` : "");
