import type { SandboxCopyKey } from "./copy";
import type { CredentialState, SandboxCredentials } from "./credentials";
import {
  sandboxIdentity,
  type SandboxCard,
  type SandboxSession,
  type SandboxState,
} from "./session";

type Asked =
  | { kind: "sandbox"; id: string; identity: string }
  | {
      kind: "credential";
      action: "remove-key" | "remove-token";
      identity: string;
    };

/** "Remover" of a sandbox or of a credential: what the person is asked about. It closes when that is not the same any
 *  more. */
export function createRemoval(
  props: () => {
    owner: SandboxSession;
    credentials: SandboxCredentials;
    data: SandboxState["data"];
    saved: CredentialState;
    busy: boolean;
  },
) {
  let asked = $state.raw<Asked | null>(null);
  let trigger: HTMLElement | null = null;
  const credentialIdentity = () => {
    const { connected, claude } = props().saved;
    return JSON.stringify([connected, claude]);
  };
  const same = (what: Asked) =>
    what.kind === "credential"
      ? what.identity === credentialIdentity()
      : (props().data?.sandboxes.some(
          (card) =>
            card.id === what.id && sandboxIdentity(card) === what.identity,
        ) ?? false);
  const valid = () => !!asked && same(asked);
  $effect(() => {
    if (asked && !valid()) asked = null;
  });
  const data = $derived(props().data);
  $effect(() => {
    void data;
    if (!props().owner.current()) asked = null;
  });
  return {
    get open() {
      return asked !== null;
    },
    get disabled() {
      return props().busy || !valid();
    },
    get title(): SandboxCopyKey {
      return asked?.kind === "sandbox"
        ? "removeTitle"
        : "credentialRemoveTitle";
    },
    get body(): SandboxCopyKey {
      if (asked?.kind === "sandbox") return "removeBody";
      return asked?.action === "remove-token"
        ? "removeTokenBody"
        : "removeKeyBody";
    },
    askSandbox(card: SandboxCard, from: HTMLElement) {
      trigger = from;
      asked = { kind: "sandbox", id: card.id, identity: sandboxIdentity(card) };
    },
    askCredential(action: "remove-key" | "remove-token", from: HTMLElement) {
      trigger = from;
      asked = { kind: "credential", action, identity: credentialIdentity() };
    },
    change(open: boolean) {
      if (!open) asked = null;
    },
    confirm() {
      const { owner, credentials, busy } = props();
      if (busy || !asked || !valid() || !owner.current()) return;
      const what = asked;
      asked = null;
      if (what.kind === "sandbox") void owner.remove(what.id, what.identity);
      else void credentials.write(what.action);
    },
    returnFocus: () => (trigger?.isConnected ? trigger : null),
  };
}
