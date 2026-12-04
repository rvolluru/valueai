# WEB-SHIPPING-2026-12-02 — Get Shipping Label appears unresponsive

Status: fixed locally; not deployed. Severity High / priority P1.

The local accepted trade 7e132c33-ae94-47f4-a2dc-5d9221e21d14 had an old name/country-only receive snapshot and a placeholder shipment awaiting_address. Shipping quote POSTs returned HTTP 400 before confirmation. Both members' saved profile shipping addresses are complete, but the name-only snapshot prevented fallback; premature region validation misleadingly classified a missing state as unsupported. The click handler only wrote a distant notice.

Fix: destinationless legacy snapshots resolve like absent ones to the member's current profile address, which is then explicitly reviewed and quote-bound before purchase. Actual partial/complete agreed destinations remain untouched. Validate missing addresses before region checks. Allow resolved complete receive addresses for legacy accepted trades; save confirmed addresses with the durable purchase and hydrate placeholder address fields on successful purchase/recovery. A later profile edit must not overwrite the purchased label's confirmed destination. Add visible preparing/error feedback in the web action.

Verification: 156 backend tests, four web shipping-action regression tests and web build passed. Read-only checks on the reported local trade now resolve both receive addresses completely and pass region checks. Backend health is OK. No quote, postage purchase, refund or trade mutation was submitted against real local user data during verification; mocked purchase tests cover the placeholder/download path. Authenticated browser/provider acceptance remains pending.

Prevention (local; not deployed): trade acceptance rejects blank, name-only or incomplete selected receive addresses even with a complete profile. It also rejects unsupported shipping regions before persisting acceptance; valid snapshots are trimmed and state/country normalized. Regression tests cover missing required fields, whitespace, name-only payloads, unsupported regions, successful persistence and no postage purchase.
