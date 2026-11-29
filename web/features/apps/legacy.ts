// The old names that the browser still accepts from MCP apps and HTML embeds, and the old names that it still sends
// (shared/legacy.ts lists each one with its `legacy_use` kind). The final purge deletes this file (docs/workflow.md,
// "Old names").
import {
  LEGACY_MCP_NAME,
  OLD_APP_COMPOSE,
  OLD_APP_REFERENCE,
  OLD_IDENTITY_HEADER,
  OLD_TOOL_PREFIX,
} from "../../../shared/legacy";

export {
  LEGACY_MCP_NAME,
  OLD_APP_COMPOSE,
  OLD_APP_REFERENCE,
  OLD_IDENTITY_HEADER,
};

/** Saved room apps, HTML embeds and old plugins still call `vibebook_<x>`: a call with it runs `deco_chat_<x>`. */
export const isOldToolName = (name: string) => name.startsWith(OLD_TOOL_PREFIX);
export const newToolName = (name: string) =>
  isOldToolName(name)
    ? `deco_chat_${name.slice(OLD_TOOL_PREFIX.length)}`
    : name;

/** True when a block of the message uses an old `_meta` key: the host reports it once (`app_key`). Apps written before
 *  Nov 2026 send them, and look for the old compose key in the host context, so the host reads both and sends both. */
export const usesOldAppKeys = (
  content: readonly { type?: string; _meta?: Record<string, unknown> }[],
) =>
  content.some(
    (block) =>
      block._meta?.[OLD_APP_COMPOSE] !== undefined ||
      block._meta?.[OLD_APP_REFERENCE] !== undefined,
  );
