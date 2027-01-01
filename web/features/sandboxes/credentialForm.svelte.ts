import type { SandboxCopyKey } from "./copy";
import type { SandboxCredentials } from "./credentials";
import type { SandboxSession, SandboxState } from "./session";

/** What the person types for the key and the token, and the copy of their commands. Nothing typed outlives a save, the
 *  account or the panel. */
export function createCredentialForm(
  props: () => {
    owner: SandboxSession;
    credentials: SandboxCredentials;
    data: SandboxState["data"];
    busy: boolean;
    text: (key: SandboxCopyKey) => string;
  },
) {
  let key = $state.raw(""),
    token = $state.raw(""),
    notice = $state.raw("");
  let active = true,
    copyTicket = 0;
  const clear = () => {
    key = "";
    token = "";
  };
  const data = $derived(props().data);
  $effect(() => {
    void data;
    if (props().owner.current()) return;
    clear();
    notice = "";
    copyTicket++;
  });
  const leave = () => {
    active = false;
    copyTicket++;
    clear();
  };
  $effect(() => leave);
  return {
    get key() {
      return key;
    },
    set key(next) {
      key = next;
    },
    get token() {
      return token;
    },
    set token(next) {
      token = next;
    },
    /** How the copy of a command went. */
    get notice() {
      return notice;
    },
    async save(action: "key" | "token") {
      const { owner, credentials, busy } = props();
      if (busy || !owner.current()) return;
      const input = action === "key" ? key : token;
      clear();
      await credentials.write(action, input);
    },
    async copy(command: string) {
      const { owner, text } = props();
      if (!owner.current()) return;
      const ticket = ++copyTicket;
      const tell = (next: "copied" | "copyFailed") => {
        if (active && owner.current() && ticket === copyTicket)
          notice = text(next);
      };
      notice = "";
      try {
        await navigator.clipboard.writeText(command);
        tell("copied");
      } catch {
        tell("copyFailed");
      }
    },
  };
}
export type CredentialForm = ReturnType<typeof createCredentialForm>;
