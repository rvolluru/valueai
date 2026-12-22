# Item-value confidentiality — December 18, 2026

Verified deployed to staging and production: web, API and workers. Both Android privacy APKs finished and both iOS privacy builds uploaded successfully to the existing TestFlight apps. Apple processing/tester availability is not independently confirmed. This release supersedes the earlier December 18 mobile builds for item-value display.

## Enforcement

- Non-admin HTTP clients do not receive item valuations, retail/resale prices, ranges or pricing evidence. This is a server response boundary, not CSS hiding. Listing/analysis projections exclude unknown private fields by default; cached JSON and item monetary text are sanitized. Responses use private/no-store caching.
- Values remain in the database for server matching and verified Clerk admins. Unsafe user metadata cannot grant admin rights. API-key and impersonated-user responses do not expose prices. Existing trusted service/internal writes remain supported.
- Regular-user creation resolves private value only from server-saved analysis owned by that user. Edits retain stored private valuations instead of overwriting them with omitted/forged client values. Additive analysis_value_owners migration records newly created analyses. Unlinked legacy analyses cannot claim another owner's price; unusable-valued listings require review before publication.
- Clients use server-filtered candidate/match records instead of calculating private price bands. Trade, publish and resume controls continue to work without values in responses.
- Listing emails no longer contain the estimated-value row. Public shares, match-feed titles, shipping email titles, push text and user assistant contexts/results omit item prices. Previously delivered emails/push notifications cannot be recalled.
- Actual card charges, shipping/subscription payments, refunds and receipt totals remain visible to the payer.

## Verification

258 targeted API/regression tests and 118 shared-client tests passed. Coverage includes verified admin vs regular/unsafe-role/API-key responses, unknown listing fields, nested/cached evidence, real HTTP owner create/edit preserving the private DB value, user assistant/trade/publication flows, public share HTML, mocked email transport, shipping emails, receipt amounts and payment/tracking regressions. iOS and Android exports compiled.

Live read-only probes in both environments returned three representative listing records with no private valuation keys, correct manual-review flags and no item currency amounts; public share HTML omitted valuation. Live probes used a configured API-key principal, treated as non-admin for response visibility; verified Clerk role behavior was tested in the regression suite. Health, authentication boundaries, updated web bundle and preserved ECS environment/secret references passed. No charge, customer email or new paid analysis was created for release verification. Stored valuations were not bulk edited or deleted.

Native artifact identities, versions, embedded API and Clerk configuration, privacy UI marker and APK signatures were verified. APK signing certificates match the prior releases. Current working-tree archives were built; the displayed EAS Git hash is not a clean release commit. Evidence and source hashes: [item-value-privacy-2026-12-18.json](evidence/item-value-privacy-2026-12-18.json).

## Server revisions

- staging: `valueai-staging-api:43`, `valueai-staging-analysis-worker:30`
- prod: `valueai-mvp-api:226`, `valueai-mvp-analysis-worker:87`

## Mobile artifacts

| Environment | Platform | Build | Download |
| --- | --- | --- | --- |
| production | ANDROID | 1.0.0 / 17 | [Artifact](https://expo.dev/artifacts/eas/xAstJCpwWEMNx7HbWmbXH7rfy42vR6C8Kxhkt84fhBQ.apk) |
| production | IOS | 1.0.0 / 8 | [Artifact](https://expo.dev/artifacts/eas/-9itObHfYSu2JskPYuvD-dfeJRe6PaKcHBAlxeTLqLA.ipa) |
| staging | ANDROID | 0.1.0 / 9 | [Artifact](https://expo.dev/artifacts/eas/Fq7NbVtlqLVJb_jF5DEIgeLKdllX_jd8eo0cwu3L4nk.apk) |
| staging | IOS | 0.1.0 / 74 | [Artifact](https://expo.dev/artifacts/eas/MiMygkh6sSlhpj1L126dWxUn-WPPHBZa-ILDe4DOTc4.ipa) |

## TestFlight uploads

- production: [completed upload](https://expo.dev/accounts/leavethemessage/projects/valueai-mobile/submissions/788db3f0-804b-488b-adfa-6b874195ce98); [TestFlight](https://appstoreconnect.apple.com/apps/6826942359/testflight/ios).
- staging: [completed upload](https://expo.dev/accounts/leavethemessage/projects/valueai-mobile/submissions/88308489-7ea6-43b7-acfb-e0d0264b38f4); [TestFlight](https://appstoreconnect.apple.com/apps/6791465341/testflight/ios).

Install the new mobile build and refresh web data. Old already-loaded data cannot be erased remotely; old installed app versions may display a zero/empty placeholder when fields are absent. No Google Play or public App Store release was performed. Source analysis-guide deployment status was updated after verification; the packaged guide retains the pre-rollout status wording.
