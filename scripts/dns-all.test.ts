// Node's one-address lookups get the name's other DNS records (cli/dnsAll.ts), so a dead address is skipped.
import { expect, test } from "bun:test";
import { withOtherAddresses } from "../cli/dnsAll";

const v4 = (address: string) => ({ address, family: 4 });

test("a one-address answer gets the other records of its family after it", async () => {
  const resolve = async (_h: string, family: number) =>
    family === 4 ? ["104.26.10.240", "172.67.75.39", "104.26.11.240"] : ["2606:4700::1"];
  expect(await withOtherAddresses("chat.decocms.com", v4("172.67.75.39"), resolve)).toEqual([
    v4("172.67.75.39"),
    v4("104.26.10.240"),
    v4("104.26.11.240"),
  ]);
});

test("an answer DNS does not give (hosts file) and a resolver error keep the system's answer", async () => {
  expect(await withOtherAddresses("chat.decocms.com", v4("127.0.0.1"), async () => ["104.26.10.240"])).toEqual([
    v4("127.0.0.1"),
  ]);
  expect(
    await withOtherAddresses("chat.decocms.com", v4("104.26.10.240"), async () => {
      throw new Error("ENOTFOUND");
    }),
  ).toEqual([v4("104.26.10.240")]);
});
