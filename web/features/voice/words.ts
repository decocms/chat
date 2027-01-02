import type { ChatBridge } from "../../app/chatTypes";
import { voiceClock } from "./wave";

// The voice messages' texts that have a value in them.
type Translate = ChatBridge["t"];

export const voiceMessageText = (who: string, ms: number, t: Translate) =>
  t("Mensagem de voz de {who}, {time}", { who, time: voiceClock(ms) });
export const positionText = (
  pos: number,
  ms: number,
  t: Translate,
  said?: string,
) => {
  const at = t("{at} de {total}", {
    at: voiceClock(pos),
    total: voiceClock(ms),
  });
  return said ? `${at}. ${said}` : at;
};
export const speedText = (speed: string, t: Translate) =>
  t("Velocidade {speed}", { speed });
