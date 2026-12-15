// Every address of a name for Node's connects. On Windows, Node's dns.lookup({ all: true }) can get ONE address from the
// system resolver (Hugo's machine, Dec 2026: one of chat.decocms.com's three A records, the same one for every process
// until the TTL ends, while .NET and Bun get all three). Node's happy eyeballs (autoSelectFamily) then has nothing to
// fall back to: when that address is one the network drops (his ISP drops SYNs to 172.67.75.39, the desktop's fix is
// decocms/chat-desktop#13), every fetch of the hub fails with "fetch failed" for minutes, and the runner never opens the
// room's agent. Here a one-address answer gets the name's other DNS records of the same family after it, so a dead one
// costs 250 ms (autoSelectFamilyAttemptTimeout) instead of the whole request. Bun's fetch (the CLI's only outgoing
// calls) does not use node:dns; Bun's net.connect does, but Bun's lookup already returns every address, so the wrapper
// passes it through.
import dns from "node:dns";
import { isIP } from "node:net";

export type Address = { address: string; family: number };
type Resolve = (host: string, family: number) => Promise<string[]>;

/** `one` first, then the name's other records of its family. Only when DNS also has `one`: an answer DNS does not give
 *  (a hosts file entry, a local override) is kept alone, as the system resolver said. */
export async function withOtherAddresses(host: string, one: Address, resolve: Resolve): Promise<Address[]> {
  try {
    const all = await resolve(host, one.family);
    if (!all.includes(one.address)) return [one];
    return [one, ...all.filter((a) => a !== one.address).map((address) => ({ address, family: one.family }))];
  } catch {
    return [one];
  }
}

// Bounded: the connect's 10 s timeout runs during this query, and a DNS server that does not answer took 22 s with the
// defaults. Now ~1 s, then the system's answer (a machine whose own DNS queries are blocked, Windows DoH for one).
const resolver = new dns.promises.Resolver({ timeout: 500, tries: 1 });
const resolveFamily: Resolve = (host, family) =>
  family === 6 ? resolver.resolve6(host) : resolver.resolve4(host);

/** Wraps dns.lookup for the `all: true` lookups that net.connect's happy eyeballs makes. Others pass through. */
export function lookupAllAddresses() {
  const lookup = dns.lookup as (...args: unknown[]) => void;
  (dns as { lookup: unknown }).lookup = (host: string, options: unknown, callback?: unknown) => {
    if (typeof callback !== "function" || !(options as { all?: boolean } | null)?.all || isIP(host))
      return lookup(host, options, callback);
    lookup(host, options, (err: Error | null, addresses: Address[]) => {
      if (err || addresses.length !== 1) return callback(err, addresses);
      void withOtherAddresses(host, addresses[0]!, resolveFamily).then((all) => callback(null, all));
    });
  };
}
