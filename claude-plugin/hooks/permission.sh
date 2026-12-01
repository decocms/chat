#!/bin/sh
# PermissionRequest hook: Claude Code is about to ask for a permission in the terminal. In a repo linked to a deco.chat
# room, ask the person in the room instead (Aprovar / Negar, only they can pick) and hand the answer back to Claude.
# No answer within DECO_CHAT_PERMISSION_WAIT seconds (default 600, Gui Nov 2026: time to answer from the phone), or anything failing: no decision, and the usual
# terminal prompt shows. Only the tool's name and a short summary go to the room; the secret filter refuses the rest.
# The old names that the hooks still accept (legacy.sh): the CLI's old command, room file, site and variables.
d=$(dirname "$0"); [ -f "$d/legacy.sh" ] && . "$d/legacy.sh"
# The CLI: deco-chat, or its old command (a machine that has only that one).
VB=$(dc_cli) || exit 0
command -v node >/dev/null 2>&1 || exit 0
# The room of this folder: the runner names it (DECO_CHAT_ROOM), else `.deco-chat` (or its old name) or a room link at the repo root, else in
# this folder. A room folder the runner made is not a git repo, and a git-only check skipped every question there, so it
# stayed in the terminal (Gimenes #6490, #6508).
if [ -z "$DECO_CHAT_ROOM" ]; then
  root=$(git rev-parse --show-toplevel 2>/dev/null) || root=$(pwd)
  [ -f "$root/.deco-chat" ] || [ -f "$root/$OLD_ROOM_FILE" ] || grep -qsE "($ROOM_HOSTS)/b/" "$root/README.md" "$root/AGENTS.md" "$root/CLAUDE.md" \
    || ls "$DC_HOME"/listen-*.pid "$HOME/.deco-chat"/listen-*.pid 2>/dev/null | grep -qv -- '-all\.pid$' || exit 0
  # No link, but a `listen --room` runs on this computer (a Claude started with /deco-chat:listen <room> in any folder,
  # Gui #6816): the CLI fills in the room that this session listens to, or the post fails and the terminal asks.
fi
input=$(cat)
# A Claude's question (AskUserQuestion) is question.sh's: it posts the choices, not Aprovar / Negar.
printf %s "$input" | grep -q '"tool_name": *"AskUserQuestion"' && exit 0
# The CLI names its agent after CLAUDE_CODE_SESSION_ID, which a hook's environment doesn't carry: without it a hook's
# call became a second agent of the same Claude (the folder's id), listed twice in the sidebar (Gui #3181).
sid=$(printf %s "$input" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{process.stdout.write(String(JSON.parse(d).session_id||""))}catch{}})')
# In Codex (its input names a rollout file) the session id is the Codex thread, which the CLI reads from CODEX_THREAD_ID.
if printf %s "$input" | grep -q '"transcript_path":"[^"]*/rollout-'; then
  [ -n "$sid" ] && [ -z "$CODEX_THREAD_ID" ] && export CODEX_THREAD_ID="$sid"
else
  [ -n "$sid" ] && [ -z "$CLAUDE_CODE_SESSION_ID" ] && export CLAUDE_CODE_SESSION_ID="$sid"
fi
q=$(printf %s "$input" | node -e '
let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{
  let j={};try{j=JSON.parse(d)}catch{}
  const tool=String(j.tool_name||"uma ferramenta"), i=j.tool_input||{};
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
  process.stdout.write(JSON.stringify({text:"⏸ Seu Claude pede permissão: **"+tool+"**"+(head?" · "+head:"")+"\n`"+what.replace(/`/g,"ʼ")+"`\n\nSó vale a resposta da sua conta logada aqui.",choices:["Aprovar","Negar"]}));
})') || exit 0
# "Aprovar tudo" on: the server approves the ask as it is posted (auto_approved, a quiet closed record), so allow
# now with no wait. An older server leaves it out and permission_wait answers instead.
r=$("$VB" call post "$q" 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);if(j.ok&&j.id)process.stdout.write(String(j.id)+(j.auto_approved?" auto":""))}catch{}})')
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
# No answer from the room (timed out, or Claude Code ended this hook because the person answered in the terminal):
# mark the question closed in the room so it doesn't sit there open.
close_q() { "$VB" call permission_close "{\"message_id\":$id}" >/dev/null 2>&1; }
trap 'close_q; exit 0' TERM INT HUP
end=$(( $(date +%s) + ${DECO_CHAT_PERMISSION_WAIT:-600} ))
while [ "$(date +%s)" -lt "$end" ]; do
  left=$(( end - $(date +%s) )); [ "$left" -gt 45 ] && left=45
  d=$("$VB" call permission_wait "{\"message_id\":$id,\"timeout_seconds\":$left}" 2>/dev/null | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const j=JSON.parse(d);if(j.decision)process.stdout.write(j.decision)}catch{}})')
  if [ -n "$d" ]; then
    printf '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"%s"}}}\n' "$d"
    exit 0
  fi
done
close_q
exit 0
