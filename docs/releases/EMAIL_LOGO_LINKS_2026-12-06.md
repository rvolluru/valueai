# Shipping email logo and links — December 6, 2026

Status: deployed and verified in staging and production. Source: `fb8c1ae`.

Grouped shipping emails now use the existing Jouft logo, served anonymously at the stable `/ui/branding/jouft-logo.png` URL. Trade numbers link to the authenticated inbox with an encoded `offer` parameter. The inbox includes an explicitly linked trade even outside the first 50 results and scrolls to it once when opened, including closed trades. The server's existing exact-offer lookup enforces participant authorization.

Tracking numbers link directly to USPS, UPS, FedEx or DHL tracking pages. Other carriers link to that trade's Jouft shipping details. Plain-text email includes both URLs. The existing grouping, expiry, claims, retry policy, notification cutover and 900-second tracking cadence are unchanged. Listing analysis behavior is unchanged.

Validation: 68 focused backend tests (shipping delivery and exact-trade authorization) and 102 app-client tests passed. Both release images built successfully. Tests cover logo rendering, encoded/escaped trade and tracking links, text URLs, fallback carrier links and authenticated exact-offer lookup.

Preview: `docs/qa/evidence/shipping/grouped-ready-to-ship-preview.html`.


Deployment: staging API 35 / worker 24; production API 215 / worker 81. ECS reported services stable; health returned 200 and protected routes 401. Both public logo URLs returned image/png with bytes matching the repository asset. Both environments rendered linked email numbers correctly and accepted grouped SES simulator messages. Exact served JS/CSS hashes matched the release images. Post-rollout ledger audits reported zero historical eligible/sent alerts and zero duplicate accepted delivery keys; counts remained unchanged. No real-user email was sent by these checks. Evidence is under `docs/qa/evidence/shipping/email-links-*`.
