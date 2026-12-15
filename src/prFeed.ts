// The PR feed (decentralized code review room): each new pull request of the deco GitHub orgs becomes one @vibe line
// and one thread in one room (PR_FEED_ROOM). The line @names the reviewer role, so every reviewer agent in the room
// wakes (Book.roleWake); the first doing ack claims it for the whole room (Book.agentAckClaim). Which reviewer acks
// first is the agents' own election (agents/reviewer.md in that room), not decided here.
//
// One GitHub GraphQL search per org per tick (the cron in wrangler.jsonc), no pagination and no retry: the worst case
// is ORGS reads per tick, also when every one fails. A failed org waits (10 min doubling, at most 6 h) before its next
// read, and from the 3rd failure in a row the room gets one alert line. A tick posts at most MAX_PER_TICK threads;
// the rest waits for the next tick (sorted oldest first, so `since` only moves past what was handled).
// State (since per org, the last SEEN urls, failures) is one meta key of the room's Book.
import { findSecret } from "./secrets";

export type PrFeedConfig = {
  orgs: string[];
  /** GitHub logins never fed (besides any Bot account and any login ending in "[bot]"). */
  skip: string[];
  maxPerTick: number;
};
export type PrFeedState = {
  since: Record<string, string>;
  seen: string[];
  fails: Record<string, { n: number; until: number }>;
};
export type Pr = {
  url: string;
  title: string;
  repo: string;
  author: string;
  bot: boolean;
  draft: boolean;
  additions: number;
  deletions: number;
  createdAt: string;
};
export type PrFeedDeps = {
  /** One search of an org's PRs created at or after `since`, oldest first. Throws on any failure. */
  search: (org: string, since: string) => Promise<Pr[]>;
  post: (text: string, title?: string) => Promise<unknown>;
  now: number;
};

export const MAX_PER_TICK = 20;
const SEEN_MAX = 500;
const BACKOFF_MS = 10 * 60_000;
const BACKOFF_MAX_MS = 6 * 3600_000;
const ALERT_AT = 3;
const DEFAULT_SKIP = ["dependabot", "renovate", "deco-cms", "github-actions"];

export function prFeedConfig(env: {
  PR_FEED_ORGS?: string;
  PR_FEED_SKIP?: string;
  PR_FEED_MAX?: string;
}): PrFeedConfig {
  const list = (s?: string) =>
    (s ?? "")
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
  const max = Number(env.PR_FEED_MAX);
  return {
    orgs: list(env.PR_FEED_ORGS),
    skip: [...DEFAULT_SKIP, ...list(env.PR_FEED_SKIP)],
    maxPerTick: max > 0 ? Math.min(max, 50) : MAX_PER_TICK,
  };
}

export const isBotPr = (pr: Pr, skip: string[]) =>
  pr.bot ||
  /\[bot\]$/i.test(pr.author) ||
  skip.includes(pr.author.toLowerCase().replace(/\[bot\]$/, ""));

/** The line in main. The title and login are GitHub data: every "@" gets a zero-width space, so it wakes and mails
 *  no one, and a title that looks like a secret is not shown. */
export function prLine(pr: Pr, role = "reviewer") {
  const safe = (s: string) => s.replace(/@/g, "@​").replace(/\s+/g, " ");
  const title = findSecret(pr.title) ? "(título oculto)" : safe(pr.title);
  const num = pr.url.match(/\/pull\/(\d+)/)?.[1] ?? "";
  return {
    text: `@${role} PR novo / new PR: [${pr.repo}#${num}](${pr.url}) **${title}** · \`${safe(pr.author)}\` · +${pr.additions} −${pr.deletions}`,
    title: `${pr.repo}#${num} ${title}`.slice(0, 200),
  };
}

export async function pollPrs(
  config: PrFeedConfig,
  state: PrFeedState,
  deps: PrFeedDeps,
) {
  const seen = new Set(state.seen);
  const out = { ok: 0, failed: 0, skipped: 0, posted: 0, alerts: 0 };
  let budget = config.maxPerTick;
  for (const org of config.orgs) {
    // First tick for an org: start now, no backfill of its history.
    if (!state.since[org]) {
      state.since[org] = new Date(deps.now).toISOString();
      continue;
    }
    const fail = state.fails[org];
    if (fail && deps.now < fail.until) {
      out.skipped++;
      continue;
    }
    let prs: Pr[];
    try {
      prs = await deps.search(org, state.since[org]);
    } catch (e) {
      out.failed++;
      const n = (fail?.n ?? 0) + 1;
      state.fails[org] = {
        n,
        until: deps.now + Math.min(BACKOFF_MS * 2 ** (n - 1), BACKOFF_MAX_MS),
      };
      console.error("pr feed", org, n, String(e));
      if (n === ALERT_AT) {
        out.alerts++;
        await deps.post(
          `A leitura de PRs de \`${org}\` falhou ${n} vezes seguidas; tento de novo sozinho. / Reading the PRs of \`${org}\` failed ${n} times in a row; it retries by itself. (${String(e).slice(0, 120)})`,
        );
      }
      continue;
    }
    out.ok++;
    delete state.fails[org];
    for (const pr of prs) {
      if (budget <= 0) break;
      if (!seen.has(pr.url) && !pr.draft && !isBotPr(pr, config.skip)) {
        const line = prLine(pr);
        await deps.post(line.text, line.title); // raw-text: the line to store, built here from GitHub data
        seen.add(pr.url);
        budget--;
        out.posted++;
      }
      // Only past what was handled: a post that throws leaves this PR for the next tick.
      state.since[org] = pr.createdAt;
    }
  }
  state.seen = [...seen].slice(-SEEN_MAX);
  return out;
}

export const emptyState = (): PrFeedState => ({
  since: {},
  seen: [],
  fails: {},
});

/** The cron's tick: off unless PR_FEED_ROOM, PR_FEED_ORGS and GITHUB_TOKEN are all set. The state is saved also when
 *  a post throws, so what was posted is never posted again. */
export async function runPrFeed(
  env: {
    PR_FEED_ROOM?: string;
    PR_FEED_ORGS?: string;
    PR_FEED_SKIP?: string;
    PR_FEED_MAX?: string;
    GITHUB_TOKEN?: string;
  },
  stub: (bookId: string) => {
    prFeedState(bookId: string): Promise<string | null> | string | null;
    prFeedSave(bookId: string, state: string): unknown;
    prFeedPost(bookId: string, text: string, title?: string): unknown;
  },
) {
  const config = prFeedConfig(env);
  const bookId = env.PR_FEED_ROOM?.trim();
  if (!bookId || !config.orgs.length || !env.GITHUB_TOKEN) return null;
  const room = stub(bookId);
  let state = emptyState();
  try {
    state = {
      ...state,
      ...JSON.parse((await room.prFeedState(bookId)) ?? "{}"),
    };
  } catch {}
  try {
    return await pollPrs(config, state, {
      search: githubSearch(env.GITHUB_TOKEN),
      post: async (text, title) => room.prFeedPost(bookId, text, title),
      now: Date.now(),
    });
  } finally {
    await room.prFeedSave(bookId, JSON.stringify(state));
  }
}

const QUERY = `query($q: String!) { search(query: $q, type: ISSUE, first: 50) { nodes { ... on PullRequest {
  url title isDraft additions deletions createdAt author { login __typename } repository { nameWithOwner } } } } }`;

/** GitHub GraphQL search: one request, additions and deletions included (REST search has no line counts). */
export function githubSearch(token: string) {
  return async (org: string, since: string): Promise<Pr[]> => {
    const r = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        authorization: `bearer ${token}`,
        "content-type": "application/json",
        "user-agent": "deco-chat-pr-feed",
      },
      body: JSON.stringify({
        query: QUERY,
        variables: {
          q: `org:${org} is:pr created:>=${since} sort:created-asc`,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new Error(`github ${r.status}`);
    const j = (await r.json()) as {
      errors?: { message: string }[];
      data?: {
        search: {
          nodes: {
            url?: string;
            title: string;
            isDraft: boolean;
            additions: number;
            deletions: number;
            createdAt: string;
            author: { login: string; __typename: string } | null;
            repository: { nameWithOwner: string };
          }[];
        };
      };
    };
    if (j.errors?.length || !j.data)
      throw new Error(`github: ${j.errors?.[0]?.message ?? "no data"}`);
    return j.data.search.nodes
      .filter((n) => n.url)
      .map((n) => ({
        url: n.url!,
        title: n.title,
        repo: n.repository.nameWithOwner,
        author: n.author?.login ?? "ghost",
        bot: n.author?.__typename === "Bot",
        draft: n.isDraft,
        additions: n.additions,
        deletions: n.deletions,
        createdAt: n.createdAt,
      }));
  };
}
