# Shipping email grouping — December 5, 2026

Status: implemented locally; deployment pending.

Shipping alerts now collect by account and category for five minutes, then send on the next 15-minute worker pass. Ready-to-ship labels and reminders share one summary. In-transit, out-for-delivery, delivered and exception updates have separate summaries. Each message lists the relevant trades, carrier, tracking details and available labels. Up to 100 shipments appear in one message; larger queues continue in later windows. In-app and push alerts remain immediate.

Migration 0023 adds durable group guards and membership without changing the notification cutover or replaying history. Membership freezes before provider I/O. Explicit provider rejection retries the same group; uncertain acceptance holds the parent and every member for operator review. Each original delivery retains its expiry, attempt history and audit state. Superseded, cancelled or advanced shipments are filtered immediately before sending. SES SDK automatic retries remain disabled.

Validation: 1,046 backend tests passed; all nine focused grouping/provider tests passed. A real PostgreSQL test with eight concurrent connections produced one group of eight shipments and one email attempt. No business email was sent during these tests.
