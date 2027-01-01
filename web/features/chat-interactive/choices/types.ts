import type { Choices } from "../eligibility";
import type { InteractiveProps } from "../types";

/** An agent's question, as options or as a permission. */
export type ChoicesProps = InteractiveProps & { choices: Choices };
