/** Explicit notification levels take precedence over the old opt-in until old clients stop using it. */
export const STALE_ALERTS_SQL =
  "CASE WHEN ns.level IS NULL THEN u.vibe_stale_alerts ELSE ns.level = 'verbose' END";
