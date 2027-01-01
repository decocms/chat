import type { IconName } from "../../../lib/studio/icons";

type Color = "blue" | "purple" | "green" | "red";
export type NavItem = { label: string; icon: IconName; active?: boolean };
export type Project = {
  name: string;
  color: Color;
  icon: IconName;
  tasks?: string[];
  waiting?: boolean;
};
