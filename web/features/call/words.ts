// The call's texts that have a value in them.
export type Translate = (
  text: string,
  vars?: Record<string, string | number>,
) => string;

export const joinCallText = (people: string, t: Translate) =>
  t("Entrar na call: {people}", { people });
export const inCallText = (n: number, t: Translate) =>
  t("Na call · {n}", { n });
export const callingText = (name: string, t: Translate) =>
  t("{name} está ligando", { name });
export const screenText = (name: string, t: Translate) =>
  t("Tela de {name}", { name });
export const seeScreenText = (name: string, t: Translate) =>
  t("Ver a tela de {name}", { name });
export const putOnStageText = (name: string, t: Translate) =>
  t("Destacar {name}", { name });
export const volumeText = (name: string, t: Translate) =>
  t("Volume de {name}", { name });
// A device with no name: the browser gives the names after it was allowed one.
export const microphoneText = (index: number, t: Translate) =>
  t("Microfone {n}", { n: index + 1 });
export const speakerText = (index: number, t: Translate) =>
  t("Saída {n}", { n: index + 1 });
export const cameraText = (index: number, t: Translate) =>
  t("Câmera {n}", { n: index + 1 });
