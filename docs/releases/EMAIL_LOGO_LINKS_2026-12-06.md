# Shipping email logo and links — December 6, 2026

Status: implemented; staging rollout underway, production deployment pending.

Grouped shipping emails now use the existing Jouft logo, served anonymously at the stable `/ui/branding/jouft-logo.png` URL. Trade numbers link to the authenticated inbox with an encoded `offer` parameter. The inbox includes an explicitly linked trade even outside the first 50 results and scrolls to it once when opened, including closed trades. The server's existing exact-offer lookup enforces participant authorization.

Tracking numbers link directly to USPS, UPS, FedEx or DHL tracking pages. Other carriers link to that trade's Jouft shipping details. Plain-text email includes both URLs. The existing grouping, expiry, claims, retry policy, notification cutover and 900-second tracking cadence are unchanged. Listing analysis behavior is unchanged.

Validation: 63 focused backend tests and 102 app-client tests passed. Both release images built successfully. Tests cover logo rendering, encoded/escaped trade and tracking links, text URLs, fallback carrier links and authenticated exact-offer lookup.

Preview: `docs/qa/evidence/shipping/grouped-ready-to-ship-preview.html`.
