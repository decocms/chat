# Zeladoria: what belongs in the repository

This file holds the rules that keep the repository organized. Read it before you add code that is not a feature of the product.

## Product code holds only product behavior

Do not ship code that fixes or backfills data. This includes one-off jobs, queues, cron hooks and admin routes made for a data fix.

A data fix is a one-off script. Run it once, outside the repository, and do not commit it.

Example: #975 added a backfill of old messages (a D1 queue, a batch job in the room's Durable Object and a cron hook). Gimenes rejected it, and #976 reverted it.
