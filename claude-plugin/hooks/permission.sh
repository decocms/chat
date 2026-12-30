#!/bin/sh
# PermissionRequest hook: Claude Code is about to ask for a permission in the terminal. In a repo linked to a deco.chat
# room, also ask the person in the room (Aprovar / Negar, only they can pick) and hand the answer back to Claude.
# The terminal asks at the same time, and the first answer wins: an answer in the terminal closes the room question.
# No answer within DECO_CHAT_PERMISSION_WAIT seconds (default 600, Gui Nov 2026: time to answer from the phone), or anything failing: no decision, and the usual
# terminal prompt shows. Only the tool's name and a short summary go to the room; the secret filter refuses the rest.
# The CLI: deco-chat, or its old command (a machine that has only that one).
VB=$(command -v deco-chat) || exit 0
# The room of this folder: the runner names it (DECO_CHAT_ROOM), else `.deco-chat` (or its old name) or a room link at the repo root, else in
# this folder. A room folder the runner made is not a git repo, and a git-only check skipped every question there, so it
# stayed in the terminal (Gimenes #6490, #6508).
if [ -z "$DECO_CHAT_ROOM" ]; then
  root=$(git rev-parse --show-toplevel 2>/dev/null) || root=$(pwd)
  [ -f "$root/.deco-chat" ] || grep -qsE "chat\.decocms\.com/b/" "$root/README.md" "$root/AGENTS.md" "$root/CLAUDE.md" \
    || ls "${DECO_CHAT_HOME:-$HOME/.deco-chat}"/listen-*.pid 2>/dev/null | grep -qv -- '-all\.pid$' || exit 0
  # No link, but a `listen --room` runs on this computer (a Claude started with /deco-chat:listen <room> in any folder,
  # Gui #6816): the CLI fills in the room that this session listens to, or the post fails and the terminal asks.
fi
input=$(cat)
# A Claude's question (AskUserQuestion) is question.sh's: it posts the choices, not Aprovar / Negar.
printf %s "$input" | grep -q '"tool_name": *"AskUserQuestion"' && exit 0
# Node.js: on PATH, else the one install.sh puts in ~/.deco-chat/node. None: one line on stderr and exit 1, which shows
# the line to the person and blocks nothing (before, the hook ended without a word and the room never heard).
command -v node >/dev/null 2>&1 || PATH="${DECO_CHAT_HOME:-$HOME/.deco-chat}/node/bin:$PATH"
command -v node >/dev/null 2>&1 || { echo "deco-chat: this hook needs Node.js 18+, and there is none here. Run: deco-chat doctor --fix" >&2; exit 1; }
# The CLI names its agent after CLAUDE_CODE_SESSION_ID, which a hook's environment doesn't carry: without it a hook's
# call became a second agent of the same Claude (the folder's id), listed twice in the sidebar (Gui #3181).
sid=$(printf %s "$input" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{process.stdout.write(String(JSON.parse(d).session_id||""))}catch{}})')
# In Codex (its input names a rollout file) the session id is the Codex thread, which the CLI reads from CODEX_THREAD_ID.
if printf %s "$input" | grep -q '"transcript_path":"[^"]*/rollout-'; then
  [ -n "$sid" ] && [ -z "$CODEX_THREAD_ID" ] && export CODEX_THREAD_ID="$sid"
else
  [ -n "$sid" ] && [ -z "$CLAUDE_CODE_SESSION_ID" ] && export CLAUDE_CODE_SESSION_ID="$sid"
fi
# permission: the tool and the hosts of the URLs in its input (permission-target.cjs), for the room's "Aprovar sempre"
# rules (shared/approveRules.ts): a matching ask comes back auto_approved, as with "Aprovar tudo". A server before
# 1.10.126 refuses the unknown argument: the ask goes again without it (below) and asks as usual.
export DC_PERMISSION_TARGET="$(cd "$(dirname "$0")" && pwd)/permission-target.cjs"
q=$(printf %s "$input" | node -e '
let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{
  let j={};try{j=JSON.parse(d)}catch{}
  const tool=String(j.tool_name||"uma ferramenta"), i=j.tool_input||{};
  let target=null;try{target=require(process.env.DC_PERMISSION_TARGET)(j.tool_name,j.tool_input)}catch{}
  const permission=target?{permission:target}:{};
  // What it will do: the verb first (action/operation/method: a delete must not show as just a URL), then the
  // command or path, else every short field as key: value. Bash adds its own description above the command.
  const one=(v)=>String(v).replace(/\s+/g," ").trim();
  const verb=one(i.action||i.operation||i.method||i.mode||"");
  const skip=new Set(["action","operation","method","mode","description","command","file_path"]);
  const rest=Object.entries(i).filter(([k,v])=>!skip.has(k)&&v!==""&&v!=null&&(typeof v!=="object"||Array.isArray(v)&&v.every(x=>typeof x!=="object"))).map(([k,v])=>k+": "+one(Array.isArray(v)?v.join(", "):v).slice(0,120));
  const what=one(i.command||i.file_path||rest.join(" · ")||JSON.stringify(i)).slice(0,220);
  const head=[verb&&"**"+verb.slice(0,40).replace(/\*/g,"")+"**",i.description&&one(i.description).slice(0,160)].filter(Boolean).join(" · ");
  // A plan to approve (ExitPlanMode) shows as the plan itself, not a cut JSON.
  if(tool==="ExitPlanMode"&&i.plan){process.stdout.write(JSON.stringify({text:"⏸ Seu Claude quer seguir com este plano:\n\n"+String(i.plan).slice(0,3000),choices:["Aprovar","Negar"]}));return}
  process.stdout.write(JSON.stringify({text:"⏸ Seu Claude pede permissão: **"+tool+"**"+(head?" · "+head:"")+"\n`"+what.replace(/`/g,"ʼ")+"`\n\nSó vale a resposta da sua conta logada aqui.",choices:["Aprovar","Negar"],...permission}));
})') || exit 0
# "Aprovar tudo" on, or a room rule ("Aprovar sempre") matches: the server approves the ask as it is posted
# (auto_approved, no message), so allow now with no wait. An older server leaves it out and permission_wait answers.
post_ask() { "$VB" call post "$1" 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);if(j.ok&&j.id)process.stdout.write(String(j.id)+(j.auto_approved?" auto":""));else if(/^unknown arguments? [^;]*\bpermission\b/.test(String(j.error||"")))process.stdout.write("old")}catch{}})'; }
r=$(post_ask "$q")
if [ "$r" = "old" ]; then
  q=$(printf %s "$q" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const j=JSON.parse(d);delete j.permission;process.stdout.write(JSON.stringify(j))})') || exit 0
  r=$(post_ask "$q")
  [ "$r" = "old" ] && r=""
fi
if [ "${r#* }" = "auto" ]; then
  printf '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}\n'
  exit 0
fi
id=${r%% *}
# Refused (the secret filter saw a token in the command, or the text was too long): ask again with the tool's name only,
# so the question still reaches the room and the user center (Gui #6816). Approving there approves the same request.
if [ -z "$id" ]; then
  q=$(printf %s "$input" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{let j={};try{j=JSON.parse(d)}catch{};const tool=String(j.tool_name||"uma ferramenta").replace(/[^\w.:-]/g,"").slice(0,60);process.stdout.write(JSON.stringify({text:"⏸ Seu Claude pede permissão: **"+tool+"**\nO comando não pôde vir pra sala; ele está no terminal.\n\nSó vale a resposta da sua conta logada aqui.",choices:["Aprovar","Negar"]}))})') || exit 0
  id=$("$VB" call post "$q" 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);if(j.ok&&j.id)process.stdout.write(String(j.id))}catch{}})')
fi
[ -n "$id" ] || exit 0
# No answer from the room (timed out, the person answered in the terminal, or Claude Code ended this hook): mark the
# question closed in the room so it doesn't sit there open.
close_q() { "$VB" call permission_close "{\"message_id\":$id}" >/dev/null 2>&1; }
trap 'close_q; exit 0' TERM INT HUP
# The wait is node (exec: a SIGTERM from Claude Code reaches it), so it can watch the transcript between the waits.
export DECO_CHAT_BIN="$VB" DC_ASK_ID="$id" DC_PERMISSION_WAIT="$DECO_CHAT_PERMISSION_WAIT"
exec node -e '
const { execFile, execFileSync } = require("node:child_process");
const fs = require("node:fs"), { StringDecoder } = require("node:string_decoder");
const bin = process.env.DECO_CHAT_BIN, id = Number(process.env.DC_ASK_ID);
const callA = (tool, args) => new Promise((r) => execFile(bin, ["call", tool, JSON.stringify(args)], { encoding: "utf8", timeout: 60000 }, (e, out) => { try { r(JSON.parse(out)); } catch { r({}); } }));
const close = () => { try { execFileSync(bin, ["call", "permission_close", JSON.stringify({ message_id: id })], { stdio: "ignore", timeout: 30000 }); } catch {} };
for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(s, () => { close(); process.exit(0); });
// Claude Code shows its own prompt while this hook runs, and does not end the hook when the person answers there
// (question.sh, tested): it writes the tool_result of the call to the transcript, at once on a deny, after the tool ran
// on an approve. Watch for the result of the call of this request, then close the room question and end, with no decision.
const watch = (j) => {
  const tp = String(j.transcript_path || ""), tool = String(j.tool_name || "");
  const want = j.tool_input && typeof j.tool_input === "object" ? j.tool_input : {};
  // The call may reach the transcript after this hook starts: read from a little before the start.
  let pos; try { pos = Math.max(0, fs.statSync(tp).size - 262144); } catch { return; }
  const canon = (v) => JSON.stringify(v ?? null, (k, x) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x);
  // The call of this request: the same tool, and the same value in each field that both inputs have (one side may
  // have a field the other has not). Parallel calls of one tool differ in their input, so each hook finds its own.
  const same = (input) => {
    if (!input || typeof input !== "object") return false;
    const keys = Object.keys(want).filter((k) => k in input);
    return keys.every((k) => canon(input[k]) === canon(want[k])) && (keys.length > 0 || !Object.keys(want).length && !Object.keys(input).length);
  };
  const dec = new StringDecoder("utf8"), uses = [], done = new Set();
  let rest = "";
  const scan = () => {
    try {
      const fd = fs.openSync(tp, "r");
      try { const size = fs.fstatSync(fd).size; if (size <= pos) return; const b = Buffer.alloc(size - pos); pos += fs.readSync(fd, b, 0, b.length, pos); rest += dec.write(b); } finally { fs.closeSync(fd); }
    } catch { return; }
    const lines = rest.split("\n");
    rest = lines.pop() || "";
    for (const line of lines) {
      if (!line.includes("tool_use")) continue;
      let e; try { e = JSON.parse(line); } catch { continue; }
      for (const c of Array.isArray(e?.message?.content) ? e.message.content : []) {
        if (e.type === "assistant" && c?.type === "tool_use" && c.name === tool) uses.push({ id: c.id, mine: same(c.input) });
        else if (e.type === "user" && c?.type === "tool_result") done.add(c.tool_use_id);
      }
    }
  };
  scan();
  // A call with the same input that ended before this hook started is an earlier one, not this request.
  const before = new Set(done);
  setInterval(() => {
    scan();
    const mine = uses.filter((u) => u.mine && !before.has(u.id));
    if (mine.length && mine.every((u) => done.has(u.id))) { close(); process.exit(0); }
  }, 2000).unref();
};
let d = ""; process.stdin.on("data", (c) => (d += c)).on("end", async () => {
  let j = {}; try { j = JSON.parse(d); } catch {}
  watch(j);
  const end = Date.now() + (Number(process.env.DC_PERMISSION_WAIT) || 600) * 1000;
  while (Date.now() < end) {
    const left = Math.min(45, Math.ceil((end - Date.now()) / 1000));
    if (left < 1) break;
    const r = await callA("permission_wait", { message_id: id, timeout_seconds: left });
    if (r.decision === "allow" || r.decision === "deny") {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: r.decision } } }) + "\n", () => process.exit(0));
      return;
    }
    // A call that failed (no answer at all, not "no decision yet"): do not spin.
    if (!("decision" in r)) await new Promise((ok) => setTimeout(ok, 2000));
  }
  close();
  process.exit(0);
});' <<EOF
$input
EOF
