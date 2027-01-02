import {
  FEEDBACK_FILES_MAX,
  FEEDBACK_TEXT_MAX,
  isFeedbackFileType,
} from "../../../shared/schemas";
import {
  feedbackSystem,
  feedbackVia,
  sendFeedback,
  uploadFeedbackFile,
  type FeedbackKind,
} from "./api";
import type { FeedbackCopy } from "./copy";

/** A print or a video. It goes up as soon as it is attached; `id` is the server's, null until then. */
export type Attachment = {
  key: string;
  name: string;
  video: boolean;
  preview: string | null;
  id: string | null;
  error: string;
};

const attachmentOf = (file: File): Attachment => ({
  key: crypto.randomUUID(),
  name: file.name,
  video: file.type.startsWith("video/"),
  preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
  id: null,
  error: "",
});
const forget = (list: readonly Attachment[]) => {
  for (const file of list) if (file.preview) URL.revokeObjectURL(file.preview);
};
const status = (reason: unknown) =>
  reason instanceof Error ? reason.message : "";

/** The feedback being written: its kind, its text, its files, and where it is on its way to the team. */
export function createFeedbackReport(copy: () => FeedbackCopy) {
  const system = feedbackSystem();
  let kind = $state.raw<FeedbackKind>("problem"),
    text = $state.raw(""),
    withSystem = $state.raw(true),
    files = $state.raw<readonly Attachment[]>([]),
    phase = $state.raw<"edit" | "sending" | "sent">("edit"),
    error = $state.raw(""),
    clientId = "";
  const change = (key: string, next: Partial<Attachment>) => {
    files = files.map((file) =>
      file.key === key ? { ...file, ...next } : file,
    );
  };
  const uploading = () => files.some((file) => !file.id && !file.error);
  const ready = () => !!text.trim() && phase === "edit" && !uploading();
  async function upload(key: string, file: File) {
    try {
      change(key, { id: await uploadFeedbackFile(file) });
    } catch (reason) {
      change(key, {
        error: status(reason) === "413" ? copy().tooBig : copy().uploadFailed,
      });
    }
  }
  return {
    system,
    get kind() {
      return kind;
    },
    get text() {
      return text;
    },
    set text(next) {
      text = next;
    },
    get withSystem() {
      return withSystem;
    },
    set withSystem(next) {
      withSystem = next;
    },
    get files() {
      return files;
    },
    get phase() {
      return phase;
    },
    get error() {
      return error;
    },
    /** It has a text, its files are up, and it is not on its way. */
    get ready() {
      return ready();
    },
    /** Each opening is a new send: all starts over, and a retry keeps the same client id. Returns what ends it. */
    start() {
      kind = "problem";
      text = "";
      withSystem = true;
      files = [];
      phase = "edit";
      error = "";
      clientId = crypto.randomUUID().replace(/-/g, "");
      return () => forget(files);
    },
    /** The chosen kind pressed again gives "": one stays chosen. */
    chooseKind(next: string) {
      if (next) kind = next as FeedbackKind;
    },
    /** A pick, a paste or a drop. */
    attach(list: FileList | null) {
      if (!list) return;
      error = "";
      for (const file of Array.from(list)) {
        if (files.length >= FEEDBACK_FILES_MAX) {
          error = copy().tooMany;
          break;
        }
        if (!isFeedbackFileType(file.type)) {
          error = copy().onlyMedia;
          continue;
        }
        const item = attachmentOf(file);
        files = [...files, item];
        void upload(item.key, file);
      }
    },
    detach(key: string) {
      forget(files.filter((file) => file.key === key));
      files = files.filter((file) => file.key !== key);
    },
    async send() {
      if (!ready()) return;
      phase = "sending";
      error = "";
      try {
        await sendFeedback({
          kind,
          text: text.trim().slice(0, FEEDBACK_TEXT_MAX),
          via: feedbackVia(),
          page: location.pathname.slice(0, 300),
          system: withSystem ? system : undefined,
          files: files.flatMap((file) => (file.id ? [file.id] : [])),
          client_id: clientId,
        });
        phase = "sent";
      } catch (reason) {
        phase = "edit";
        error = status(reason) === "429" ? copy().limited : copy().failed;
      }
    },
  };
}
export type FeedbackReport = ReturnType<typeof createFeedbackReport>;
