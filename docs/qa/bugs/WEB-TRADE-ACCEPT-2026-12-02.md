# WEB-TRADE-ACCEPT-2026-12-02 — Acceptance conflict hidden from Inbox

Status: fixed locally; not deployed. Severity High / priority P1 for missing feedback.

The reported local proposal db8f7afe-5840-4f60-a718-cd303a386c28 remains proposed, but its requested listing 17f476f9-9fa6-4863-a890-e86c459d0980 is Traded and is part of accepted trade f706da02-fb3e-4066-829c-f551fb041c4e. The exchange listing remains Active. Local request logs show two acceptance POSTs returning HTTP 409; the guard is behaving correctly. The client caught the error into savedListingNotice, which was not rendered in Inbox, so confirmation appeared to do nothing. Historical unresolved offers can still reference unavailable items.

Fix: display Inbox notices and action errors, preflight known unavailable requested/exchange listings, and disable acceptance with an inline reason when availability is already known. Unknown availability still defers to authoritative server validation. The acceptance confirmation now accurately says postage is purchased separately, rather than claiming acceptance charges for a label.

Verification: four frontend tests cover known unavailable state, visible API conflict, and successful acceptance/refresh with mocks. Five backend trade tests and the web production build passed. No real trade was accepted, cancelled, or reset during diagnosis; no labels/payments were created. Authenticated browser retest remains pending. Existing business data was not changed to bypass availability checks.
