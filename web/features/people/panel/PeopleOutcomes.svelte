<script lang="ts">
  import type { ChatBridge } from "../../../app/chatTypes";
  import { waitingFor, type PeopleState } from "../session";
  import { issueText } from "../words";
  import { copiedInviteText } from "./words";

  /** At the panel's foot: what waits for the server, what failed, and the invite message that was copied. A sent
   *  invite needs no line of its own: the person shows up in Invited, "waiting". */
  let { view, vb }: { view: PeopleState; vb: Pick<ChatBridge, "t" | "name"> } =
    $props();
  const waiting = $derived(waitingFor(view));
  const failed = $derived(Object.entries(view.issues));
  const copy = $derived(view.clipboard);
</script>

{#each waiting as email (email)}<p
    role="status"
    class="m-0 px-2 break-words text-xs text-muted-foreground"
  >
    {email} · {vb.t("Aguardando confirmação…")}
  </p>{/each}
{#each failed as [email, issue] (email)}<p
    role="alert"
    class="m-0 px-2 whitespace-pre-wrap break-words text-xs text-destructive-text"
  >
    {email} · {issueText(issue, "Não deu para atualizar a equipe.", vb.t)}
  </p>{/each}
{#if copy}<p
    role={copy.status === "failed" ? "alert" : "status"}
    class="m-0 px-2 break-words text-xs text-muted-foreground"
    data-invite-clipboard={copy.status}
  >
    {copy.status === "failed"
      ? vb.t("Não deu para copiar.")
      : copiedInviteText(vb.name(copy.email), vb.t)}
  </p>{/if}
