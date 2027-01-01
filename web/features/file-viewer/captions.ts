import type { Room } from "../../../shared/room";
import { voiceCaptions, voicePhrases } from "../voice/captions";

/** What is said in an opened voice message, as captions: its message's text. None for a sound whose words the app does
 *  not have: an audio file someone attached, a voice message with no transcript, or a message that is not loaded. */
export function fileCaptions(
  room: Pick<Room, "messages" | "origins"> | null,
  id: string,
): string | undefined {
  if (!room) return;
  for (const message of [...room.messages, ...(room.origins ?? [])]) {
    const voice = message.files?.find((file) => file.id === id)?.voice;
    if (voice && message.text.trim() && !message.deleted)
      return voiceCaptions(
        message.text,
        voicePhrases(message.text, voice.words, voice.ms),
        voice.ms,
      );
  }
}
