# Production shipping deployment — November 29, 2026

Deployed commit: `14e4ce407ae1311d1df7418289f4060f6db6626a`.
Workflow: https://github.com/rvolluru/valueai/actions/runs/46328280742 — success.

- Explicit confirmed label purchases replace automatic purchase on trade acceptance. Durable purchase records, recovery and admin unused-label refund controls prevent automatic duplicate purchase attempts.
- Standard quote: USD 12 each direction, up to 5 lb including packing, 16 × 12 × 8 inch outside dimensions, contiguous 48 states and DC only. Carrier transit estimates produce a conditional arrival date assuming handoff today; missing estimates remain unavailable.
- Admin → Shippo rates records new rate responses and highlights the selected rate. Provider postage stays distinct from the customer quote. Contacts/address fields are omitted from diagnostic responses.
- Migrations 0016 and 0017 completed. API 205 and worker 73 stabilized. Environment values and AWS secret references were preserved exactly.
- Validation: 165 backend tests, two shared confirmation tests, web build and mobile Babel compilation passed. Live web assets contain the new UI, health returns 200, and unauthenticated admin shipping requests return 401. No live label purchase/refund was used for verification.

Native source changes require separate Android/iOS builds. Existing installed clients were not updated by this rollout. The USD 12 customer quote does not implement separate shipping-payment capture. No historical rate-response backfill is possible.
