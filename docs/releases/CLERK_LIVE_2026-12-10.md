# Production Clerk migration — December 10, 2026

Deployed and verified on production web/API on December 10, 2026. ECS API revision 220 is stable with two running tasks; analysis worker is unchanged. Health returns 200 and protected trade routes return 401 without authentication. Served JavaScript/CSS match the built release exactly. Production bundle uses only `clerk.jouft.com`; staging still uses `firm-mink-35.clerk.accounts.dev`.

Eight users were imported into Jouft Live production (`ins_3NHs6UvCg5LZiB3sHtsn4MlRI1K`). Seven retained their password hashes. Production registration is invitation-only. The original Clerk IDs are preserved as external IDs.

A fixed, reviewed identity map translates these eight live Clerk IDs into existing Jouft ownership subjects after token signature, issuer, expiration and authorized-party validation. User-supplied metadata and arbitrary external-ID claims never control ownership. New accounts retain their live IDs. The map applies only to the live issuer; staging remains unchanged. Web and future mobile builds use the same map for their displayed session identity. No database ownership or payment identifiers are rewritten.

The production release layers the auth module, identity map and rebuilt web assets onto the previously deployed image. Unrelated pending shipping, sizing and analysis changes are excluded. Production issuer/JWKS switch to `https://clerk.jouft.com`; production test-instance compatibility is disabled in AWS/EAS. Staging keeps its existing test instance. Already-installed mobile binaries embed the old key and require a new build before they can use the live-only production API.

Validation: five backend authentication tests and all eight frontend identity mappings passed; production web bundle built successfully. No authenticated-user end-to-end login has been performed yet. Social provider credentials and metadata are not included in a Dashboard CSV export; those need separate production configuration.

EAS production public configuration was synchronized from AWS after updating the production issuer and disabling test-instance compatibility. The retained test publishable key and all unrelated secrets were preserved. No mobile binary was built or submitted in this deployment. Clerk rejected automated production session creation (development-only endpoint), so real-user sign-in and existing-closet verification remain untested.
