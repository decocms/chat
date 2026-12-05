# Housekeeping: what belongs in the repository

This file holds the rules that keep the repository organized. Read it before you add a file, or code that is not a feature of the product.

## Product code holds only product behavior

Data fixes and backfills are not product behavior. Prefer a one-off script: run it once, outside the repository, and do not commit it.

When a fix needs code inside the product (a migration, a backfill, a sweep of every room), it may ship only to be run once:

1. Ship it, marked TEMPORARY, with a pointer to the pull request that removes it.
2. Run it everywhere it must run, and verify that it finished.
3. Open a follow-up pull request that removes it.

Leaving it in after it has run is the violation.

Example: #975 added a backfill of old messages (a D1 queue, a batch job in the room's Durable Object and a cron hook) to stay in the product. Gimenes rejected it, and #976 reverted it.

## The repository is in English (en-US)

Write file names, code, identifiers, comments, commit messages and docs in English (en-US), never in Portuguese (pt-BR).

The only exception is the text that the app shows to people: it is in Portuguese and English (AGENTS.md, rule 6).
