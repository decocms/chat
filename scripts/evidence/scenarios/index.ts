import chat from "./chat";
import composer from "./composer";
import account from "./account";
import agents from "./agents";
import connections from "./connections";
import entry from "./entry";
import { libraryScenarios, type Stories } from "./library";
import messages from "./messages";
import notices from "./notices";
import others from "./others";
import rows from "./rows";
import places from "./places";
import tasks from "./tasks";

export const allScenarios = (stories: Stories) => [
  ...chat,
  ...messages,
  ...rows,
  ...composer,
  ...places,
  ...account,
  ...entry,
  ...agents,
  ...connections,
  ...others,
  ...notices,
  ...tasks,
  ...libraryScenarios(stories),
];
