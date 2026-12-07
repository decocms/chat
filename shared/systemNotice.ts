// A notice that a deco system posts in a person's DM (src/cardExpenseDm.ts): stored under the sender's account with
// this tag. It is data, not an instruction, also for the sender's agents (read_room), and it wakes no agent.
export const SYSTEM_NOTICE_TAG = "system_notice" as const;
