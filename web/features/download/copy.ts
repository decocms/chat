// Download page words in both languages (the auth pages' pattern: a plain table, the Portuguese one is the key set).
import type { Download } from "./platform";
const pt = {
  title: "Baixe o app do deco.chat",
  lead: "Suas salas num app no seu computador. Na barra de menu, ele mantém seus agents ligados, sem terminal aberto.",
  loading: "Procurando a versão mais nova…",
  failed:
    "Não deu pra ler a versão mais nova agora. Os arquivos estão na página da versão no GitHub.",
  github: "Abrir no GitHub",
  version: "Versão {version}",
  "macos-aarch64.dmg": "Mac (Apple Silicon)",
  "macos-x86_64.dmg": "Mac (Intel)",
  "windows-x86_64.msi": "Windows",
  "linux-x86_64.AppImage": "Linux (AppImage)",
  "linux-x86_64.deb": "Linux (.deb, Debian e Ubuntu)",
  get: "Baixar para {system}",
  whichMac:
    "Qual é o seu Mac? Menu Apple › Sobre este Mac: “Chip Apple M1” (ou M2, M3…) é Apple Silicon, “Processador Intel” é Intel.",
  phone:
    "O app é para computador: macOS, Windows ou Linux. Abra esta página no computador.",
  play: "Baixar no Google Play",
  android:
    "No celular, o app do deco.chat é para Android. No computador, abra esta página para baixar o app para macOS, Windows ou Linux.",
  other: "Outros sistemas",
  all: "Todos os sistemas",
  first: "Na primeira vez",
  mac1: "Abra o .dmg e arraste o deco.chat para Aplicativos.",
  mac2: "Abra o app. O macOS bloqueia na primeira vez, porque o app não tem assinatura paga da Apple.",
  mac3: "Vá em Ajustes do Sistema › Privacidade e Segurança e clique em “Abrir Mesmo Assim”. No macOS 14 ou anterior, também dá: botão direito no app › Abrir.",
  win1: "Abra o .msi e instale.",
  win2: "Se o Windows SmartScreen avisar (o app não tem assinatura paga), clique em “Mais informações” › “Executar assim mesmo”.",
  win3: "Abra o deco.chat pelo menu Iniciar.",
  linux1: "Dê permissão de execução: chmod +x deco.chat-linux-x86_64.AppImage",
  linux2:
    "Abra o arquivo. Precisa de glibc 2.35 ou mais nova (Ubuntu 22.04 ou mais novo).",
  then: "Depois, entre com sua conta e ligue seu agent numa sala.",
  terminal: "Pelo Terminal (macOS e Linux)",
  terminalHelp:
    "Instala o app, a CLI deco-chat e o plugin do Claude Code, e faz o login. Também atualiza o que já está instalado.",
  copy: "Copiar",
  copied: "Copiado",
  copyFailed: "Não deu pra copiar. Selecione o comando acima.",
  open: "Abrir o deco.chat no navegador",
} as const;
export type DownloadCopyKey = keyof typeof pt;
const en: Record<DownloadCopyKey, string> = {
  title: "Download the deco.chat app",
  lead: "Your rooms in an app on your computer. From the menu bar, it keeps your agents running, with no terminal open.",
  loading: "Looking for the newest version…",
  failed:
    "Could not read the newest version now. The files are on the release page on GitHub.",
  github: "Open on GitHub",
  version: "Version {version}",
  "macos-aarch64.dmg": "Mac (Apple Silicon)",
  "macos-x86_64.dmg": "Mac (Intel)",
  "windows-x86_64.msi": "Windows",
  "linux-x86_64.AppImage": "Linux (AppImage)",
  "linux-x86_64.deb": "Linux (.deb, Debian and Ubuntu)",
  get: "Download for {system}",
  whichMac:
    "Which Mac do you have? Apple menu › About This Mac: “Chip Apple M1” (or M2, M3…) is Apple Silicon, “Processor Intel” is Intel.",
  phone:
    "The app is for computers: macOS, Windows or Linux. Open this page on your computer.",
  play: "Get it on Google Play",
  android:
    "On phones, the deco.chat app is for Android. On a computer, open this page to download the app for macOS, Windows or Linux.",
  other: "Other systems",
  all: "All systems",
  first: "The first time",
  mac1: "Open the .dmg and drag deco.chat to Applications.",
  mac2: "Open the app. macOS blocks it the first time, because the app has no paid Apple signature.",
  mac3: "Go to System Settings › Privacy & Security and click “Open Anyway”. On macOS 14 or older you can also right-click the app › Open.",
  win1: "Open the .msi and install it.",
  win2: "If Windows SmartScreen warns you (the app has no paid signature), click “More info” › “Run anyway”.",
  win3: "Open deco.chat from the Start menu.",
  linux1: "Make it executable: chmod +x deco.chat-linux-x86_64.AppImage",
  linux2:
    "Open the file. It needs glibc 2.35 or newer (Ubuntu 22.04 or newer).",
  then: "Then sign in and turn on your agent in a room.",
  terminal: "From the Terminal (macOS and Linux)",
  terminalHelp:
    "Installs the app, the deco-chat CLI and the Claude Code plugin, and signs you in. It also updates what is already installed.",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Could not copy. Select the command above.",
  open: "Open deco.chat in the browser",
};
export type DownloadLang = "pt" | "en";
export function downloadText(
  lang: DownloadLang,
  key: DownloadCopyKey | Download,
  vars: Record<string, string> = {},
) {
  return (lang === "en" ? en : pt)[key].replace(
    /\{(\w+)\}/g,
    (_, name: string) => vars[name] ?? "",
  );
}
