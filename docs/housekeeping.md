# Housekeeping: what belongs in the repository

This file holds the rules that keep the repository organized. Read it before you add a file, or code that is not a feature of the product.

## Product code holds only product behavior

Do not ship code that fixes or backfills data. This includes one-off jobs, queues, cron hooks and admin routes made for a data fix.

A data fix is a one-off script. Run it once, outside the repository, and do not commit it.

Example: #975 added a backfill of old messages (a D1 queue, a batch job in the room's Durable Object and a cron hook). Gimenes rejected it, and #976 reverted it.

## The repository is in English (en-US)

Write file names, code, identifiers, comments, commit messages and docs in English (en-US), never in Portuguese (pt-BR).

The only exception is the text that the app shows to people: it is in Portuguese and English (AGENTS.md, rule 6).
