import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import {
  claimReconcileOwner,
  RUNNER_PID_NAME,
  type ReconcilePermission,
} from "../runnerOwnership";
import { runnerDesired } from "../runnerDesired";
import { runnerScopeKey } from "../runnerPilot";

const [dir, role, generation] = process.argv.slice(2) as [
  string,
  "legacy" | "hub" | "old" | "manual",
  string,
];
const pidFile = join(dir, RUNNER_PID_NAME);
const send = (event: string, value?: unknown) =>
  process.stdout.write(`${JSON.stringify({ event, value })}\n`);
const machine = `m_${"a".repeat(32)}`;
const room = "fixture-room";
const scope = {
  machine,
  account: "fixture@example.test",
  origin: "https://fixture.test",
  login: "fixture-login",
};
const scopeKey = runnerScopeKey(scope)!;
const current = () => readFileSync(join(dir, `${role}.generation`), "utf8");
const desired = runnerDesired(() => scopeKey);
const ticket = desired.begin(scope, "ws");
const agent = {
  agent_id: `a_${"b".repeat(32)}`,
  room_id: room,
  machine,
  epoch: 2,
  title: "Fixture",
  name: "Fixture",
  kind: "codex",
  token: `a_${"b".repeat(32)}:fixture`,
  session: null,
};
desired.publish(ticket, { machine, agents: [agent] });

function plan(permission: ReconcilePermission) {
  const inventory = {
    supervisor: {},
    scopeKey,
    machine,
    permission,
    terminals: [
      {
        terminal: { name: "my-manual-session", address: "manual" },
        incarnation: {},
      },
    ],
    claims: new Map(),
  };
  return desired
    .plan(desired.current(), inventory, () => inventory)
    .map((action) => action.do);
}

let lease: ReturnType<typeof claimReconcileOwner> = null;
let finish: (() => void) | undefined;
let captured: ReconcilePermission | undefined;
let legacySeesVacant = false;
send("ready");
for await (const command of createInterface({ input: process.stdin })) {
  switch (command) {
    case "claim": {
      if (role === "old" || role === "manual") throw Error("fixture role");
      lease = claimReconcileOwner(
        pidFile,
        { role, scope: scopeKey, generation },
        (owner) => owner.generation === current(),
        () => existsSync(join(dir, "cooperative")),
      );
      send("claim", !!lease);
      break;
    }
    case "run":
      send(
        "run",
        (await lease?.run((permission) => {
          const previous = !!captured?.(
            role === "legacy" ? "legacy" : "hub",
            scopeKey,
          );
          captured = permission;
          return {
            previous,
            mayReconcile: permission(
              role === "legacy" ? "legacy" : "hub",
              scopeKey,
            ),
            actions: plan(permission),
          };
        })) ?? null,
      );
      break;
    case "hold":
      if (!lease) throw Error("fixture is not the owner");
      void lease.run(async (permission) => {
        captured = permission;
        const wait = new Promise<void>((done) => (finish = done));
        send("held", true);
        await wait;
        send(
          "finished",
          permission(role === "legacy" ? "legacy" : "hub", scopeKey),
        );
      });
      break;
    case "drain":
      send("draining");
      void lease?.release().then((released) => send("released", released));
      break;
    case "finish":
      finish?.();
      break;
    case "old-check":
      legacySeesVacant = !existsSync(pidFile);
      send("old-check", legacySeesVacant);
      break;
    case "old-write":
      if (!legacySeesVacant)
        throw Error("fixture did not read a vacant PID file");
      writeFileSync(pidFile, String(process.pid));
      send("old-write");
      break;
    case "old-done":
      unlinkSync(pidFile);
      send("old-done");
      break;
    case "ping":
      send("pong", process.pid);
      break;
    case "exit":
      process.exit(0);
    default:
      throw Error(`unknown fixture command: ${command}`);
  }
}
