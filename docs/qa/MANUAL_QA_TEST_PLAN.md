# Jouft manual QA test plan and results guide

Prepared: November 4, 2026. This is a test specification, **not evidence of a passing run**. Based on repository behavior at preparation time; release owner must identify the deployed build and enabled features before execution.

## 1. Before you start

- Run the full suite on **staging**. Production uses only QA-064 (read-only smoke) unless the release owner explicitly scopes additional cases.
- Obtain the staging web URL and Android/iOS build from the release owner. Record environment, app version/build or web commit, API version if supplied, device model, OS, browser, tester and UTC run times. Do not infer environment from app name alone.
- Obtain two dedicated accounts (A and B), controlled inbox access, and credentials through the approved secret store. Current staging automation account: `leavethemessage+clerk_test@gmail.com`. Never put passwords, OTPs, API keys, full unsubscribe URLs or payment details in a report. Coordinate shared-account use to avoid concurrent edits.
- Prepare permitted product photos: clothes (front, brand label, back, size/material and wear), shoes (side/three-quarter, brand, sole, size and wear), handbag (front, brand, interior), accessory (front, brand), plus one ambiguous/label-only set. Use known items so identification can be compared with actual evidence. Use no personal images.
- Seed distinguishable A/B drafts and active listings, including older items beyond the first page. Keep a listing/offer ID inventory. Use unique test names or descriptions such as `QA-<run ID>-<case ID>` after analysis when editable; filenames alone may not appear in generated titles.
- Confirm sandbox payment and shipping configuration before billing, subscription, acceptance or label tests. If not confirmed, mark those cases **Blocked**. Do not send proposals, email campaigns or social posts to real users.
- Record whether mannequin generation, cleanup, push and assistant features are enabled. Feature unavailable by design = **N/A**, with release-owner confirmation; required feature unexpectedly absent = **Fail** or **Blocked**, with reason.

## 2. Execution and result recording

Copy `MANUAL_QA_RESULTS.csv` for each run. Use one row per case **per platform/device**; duplicate rows to cover Android, iOS and web separately. All rows begin **Not Run**. A test document does not execute tests.

1. Record run metadata and confirm prerequisites. Run P0 cases first, then P1.
2. Execute numbered steps in order. Record actual outcome, IDs and elapsed time, not just “works.”
3. Set **Pass**, **Fail**, **Blocked**, **N/A**, or **Not Run**. Pass only when every expected result was observed. A timeout with no known result is not Pass. For conditional cases, state which branch was exercised.
4. For failure capture a redacted screenshot/video, exact message, UTC time, listing/offer ID, reproducibility (for example 2/3), and defect link. Compare a second device or browser when useful.
5. For analysis, observe for up to 15 minutes, recording intermediate state and elapsed time. This is a QA observation limit, not a contractual SLA. If incomplete, report the state and ask the release owner to inspect the job; do not repeatedly create listings or rerun paid generation.
6. Retest fixes against a new identified build; keep the original failure and link the retest row. Do not overwrite failure evidence.

Platform labels: **All** = execute on Android, iOS and web where that action exists; **Android/iOS** = native apps; **Web** = browser; **Email/Web** = controlled inbox and web confirmation. Labels/navigation can differ by platform. Record absent or different controls instead of inventing a path.

Recommended coverage: one Android phone, one iPhone and desktop web for every release; narrow mobile web and an additional OS/browser for major UI releases. Record exact versions; this plan does not certify any particular device matrix.

## 3. Device Farm troubleshooting

- Record remote session ARN or automated run ARN, device model/OS, fixture names and permission state. A remote session with the same model can be a different physical device from an automated run.
- If touches fail, try app Close and Device Farm Home. If both fail, reconnect the session and record a device/session blocker separately from an app defect.
- If keyboard is absent, test whether a focused field accepts physical-keyboard input. Never reveal the password for a screenshot.
- If the picker says **Unable to Load Photos**, record it verbatim; try Photos directly and inspect the app photo permission. The supplied November 4 device log contains `Unable to launch com.apple.mobileslideshow because it is restricted`. This proves a Photos launch restriction in that run, but does not alone prove the picker root cause.
- An empty Photos-permission list means no apps are listed as requesting access in that session; it does not prove restrictions are absent. Confirm photo fixtures actually exist on the device. Do not call a permission change a fix until selection succeeds.
- Stop remote sessions after testing. Redact credentials and signed URLs from artifacts.

## 4. Test cases

Each case below has a matching row in the results CSV. P0 = core release gate; P1 = regression coverage. Prerequisites apply in addition to section 1.

### QA-001 — Launch and navigate

**Area:** Access · **Priority:** P0 · **Platform:** All

**Preconditions:** Installed staging build or staging web URL supplied by release owner.

**Steps:**

1. Launch app/site
2. Visit Marketplace, Closet, Inbox and Profile
3. Return to Marketplace.

**Expected:** Each available screen responds; no crash, blank screen or stuck overlay.

### QA-002 — Email/password sign-in

**Area:** Access · **Priority:** P0 · **Platform:** All

**Preconditions:** Signed out; account A credentials from approved secret store.

**Steps:**

1. Open Sign In
2. Enter account A email
3. Focus password
4. Type password
5. Submit
6. Complete any verification.

**Expected:** Password field accepts input; submit responds; correct account is signed in. Password remains masked.

### QA-003 — Invalid credentials

**Area:** Access · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed out.

**Steps:**

1. Attempt sign-in using account A with an intentionally incorrect password.

**Expected:** Clear failure; no authenticated screens or account data exposed.

### QA-004 — Required sign-in fields

**Area:** Access · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed out.

**Steps:**

1. Submit with empty fields, then malformed email and empty password.

**Expected:** Validation prevents invalid submission; interface remains responsive.

### QA-005 — Password recovery

**Area:** Access · **Priority:** P1 · **Platform:** All

**Preconditions:** Disposable staging account with accessible inbox; coordinate password change.

**Steps:**

1. Request password reset for a controlled test inbox
2. Follow delivered instructions
3. Sign in with changed password.

**Expected:** Recovery completes without exposing credentials; new password works.

### QA-006 — Sign out and account isolation

**Area:** Access · **Priority:** P0 · **Platform:** All

**Preconditions:** Two staging accounts A and B with distinct listings.

**Steps:**

1. Open A closet
2. Sign out
3. Sign in as B
4. Inspect Closet, Profile and Inbox.

**Expected:** A private data is absent; B sees only its own private data.

### QA-007 — Session restoration

**Area:** Access · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Sign in
2. Close and reopen app/browser
3. Inspect signed-in identity
4. Sign out and reopen.

**Expected:** Session behavior is consistent; sign-out does not silently restore authenticated access.

### QA-008 — Registration and invite rules

**Area:** Access · **Priority:** P1 · **Platform:** All

**Preconditions:** Release owner supplies current invite policy and disposable inbox.

**Steps:**

1. Use Create Account with a new controlled email
2. Follow invite/verification prompts
3. Test invalid or missing invite when required.

**Expected:** Configured access rules enforced; valid registration completes; invalid input has useful feedback.

### QA-009 — Create clothing draft

**Area:** Create listing · **Priority:** P0 · **Platform:** All

**Preconditions:** A has clothing fixture set and known condition/size.

**Steps:**

1. Create listing
2. Select clothing front, brand label and back photos
3. Continue
4. Choose condition and size
5. Create once
6. Open Closet.

**Expected:** One draft appears as analyzing or ready; photos, condition and size belong to this item.

### QA-010 — Create shoe draft

**Area:** Create listing · **Priority:** P0 · **Platform:** All

**Preconditions:** A has shoe fixture set including complete footwear.

**Steps:**

1. Select shoe side/three-quarter, brand label and sole photos
2. Set category Shoes, condition and size
3. Create.

**Expected:** One shoe listing saved with correct input data; analysis starts.

### QA-011 — Handbag and accessory categories

**Area:** Create listing · **Priority:** P1 · **Platform:** All

**Preconditions:** Handbag and accessory fixture sets available.

**Steps:**

1. Create one handbag with front/brand/interior and one accessory with front/brand
2. Set supported fields and save.

**Expected:** Both drafts use correct categories and applicable fields.

### QA-012 — Photo count limits

**Area:** Create listing · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Try continuing without photos
2. Add one
3. Then select up to six
4. Attempt exceeding six.

**Expected:** Zero photos cannot continue; supported 1–6 range works; excess handled without crash or silent loss.

### QA-013 — Photo coverage guidance

**Area:** Create listing · **Priority:** P1 · **Platform:** All

**Preconditions:** Label-only and complete product fixture sets.

**Steps:**

1. Upload only a brand-label close-up
2. Read missing-view guidance
3. Add full product views and recheck.

**Expected:** Guidance identifies missing evidence; photos retained; user can correct coverage.

### QA-014 — Category and condition validation

**Area:** Create listing · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Continue after photo check
2. Leave condition unset
3. Select condition
4. Confirm or correct category
5. Inspect size field.

**Expected:** Required input enforced; selected category/condition/size persist through save.

### QA-015 — Back, cancel and repeated submit

**Area:** Create listing · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Go back between creation steps
2. Cancel
3. Restart
4. Press final create twice quickly.

**Expected:** Back preserves current inputs where supported; cancel exits cleanly; no duplicate listings from repeated submit.

### QA-016 — Camera capture

**Area:** Create listing · **Priority:** P1 · **Platform:** Android/iOS

**Preconditions:** Real device with camera access permitted by host.

**Steps:**

1. Choose camera
2. Allow permission
3. Capture a product photo
4. Cancel and reopen once.

**Expected:** Captured image appears in selection; cancellation returns safely.

### QA-017 — Denied photo permission

**Area:** Create listing · **Priority:** P1 · **Platform:** Android/iOS

**Preconditions:** Dedicated test device; record initial permission state.

**Steps:**

1. On a fresh install/reset permission state, deny photo access
2. Try selecting photos
3. Restore permission and retry.

**Expected:** Clear permission guidance; no crash; selection works after restoring access.

### QA-018 — iOS photo picker regression

**Area:** Create listing · **Priority:** P0 · **Platform:** iOS

**Preconditions:** Photo fixtures saved on device; record device model, iOS and remote-session ID.

**Steps:**

1. Open Photos app directly
2. Record whether it opens
3. Open Jouft Add photos → Photo library
4. Grant access if prompted
5. Select photos
6. Inspect Settings → Privacy & Security → Photos.

**Expected:** Picker loads selectable assets and returns selected images. Record exact errors, missing assets or locked permissions.

### QA-019 — Remote input responsiveness

**Area:** Create listing · **Priority:** P0 · **Platform:** Android/iOS

**Preconditions:** Device Farm remote session; signed out; use approved credentials.

**Steps:**

1. Focus email then password
2. Type without disclosing password
3. Tap Close
4. Use Device Farm Home if app does not respond.

**Expected:** Input and buttons respond. Record whether failure affects app only or entire remote session.

### QA-020 — Analysis completion

**Area:** Analysis · **Priority:** P0 · **Platform:** All

**Preconditions:** Fresh draft created in this run; allow up to 15 minutes as QA observation limit, not a product SLA.

**Steps:**

1. Create a complete-evidence draft
2. Record save time
3. Refresh/reopen until analysis finishes
4. Inspect title, brand/category, description and value.

**Expected:** Results correspond to source item; value displays valid currency; no unrelated product data; elapsed time recorded.

### QA-021 — Detailed analysis and original evidence

**Area:** Analysis · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Open View analysis/review
2. Inspect identity, condition, valuation explanation, warnings and original gallery.

**Expected:** Displayed reasoning and evidence concern this item; original photos remain accessible.

### QA-022 — Unknown item and manual review

**Area:** Analysis · **Priority:** P1 · **Platform:** All

**Preconditions:** Owner-supplied ambiguous fixture; conditional outcome depends on evidence.

**Steps:**

1. Create item from ambiguous/insufficient evidence supplied by owner
2. Inspect outcome and publication action.

**Expected:** Useful missing-evidence, unknown-value or manual-review state; no invented guaranteed valuation; unresolved required review prevents publication.

### QA-023 — Edits survive asynchronous work

**Area:** Analysis · **Priority:** P1 · **Platform:** All

**Preconditions:** New analyzing draft; capture before/after values.

**Steps:**

1. While draft is analyzing, edit a description or supported field
2. Save
3. Reopen after completion.

**Expected:** Owner-authored content retained where supported; unrelated edits not overwritten.

### QA-024 — Photo change does not reuse stale results

**Area:** Analysis · **Priority:** P1 · **Platform:** All

**Preconditions:** Disposable draft and two distinct fixture sets; action may require support if UI has no rerun.

**Steps:**

1. Edit draft photos to a different clearly identifiable test item
2. Save/reanalyze using available action
3. Reopen after completion.

**Expected:** Latest results and preview correspond to current photos; obsolete images/results not attached.

### QA-025 — Refresh/retry behavior

**Area:** Analysis · **Priority:** P1 · **Platform:** All

**Preconditions:** Eligible draft; if no user action exists mark Blocked and request controlled support rerun.

**Steps:**

1. Use exposed retry/refresh-analysis action once on eligible draft
2. Navigate away and back.

**Expected:** Request has visible feedback; no duplicate listing; completion or actionable failure is shown.

### QA-026 — Clothing mannequin preview

**Area:** Images · **Priority:** P1 · **Platform:** All

**Preconditions:** Complete-evidence clothing listing; generation enabled. A skipped/failed preview needs recorded reason, not automatic pass.

**Steps:**

1. Wait for eligible clothing preview
2. Inspect product details and all gallery images.

**Expected:** Originals retained; supporting clothing provides coverage; material/product differences flagged for owner review; AI image has disclosure.

### QA-027 — Shoe mannequin framing regression

**Area:** Images · **Priority:** P0 · **Platform:** All

**Preconditions:** Fresh shoe generation under release under test; record generation date, not an older approved image.

**Steps:**

1. Open newly generated low-cut shoe preview
2. Compare with originals
3. Repeat with boots when available.

**Expected:** Matte white feet/ankles; short lower legs continue through top border; no visible cut ends/stumps, clothes, socks or tights; full toes/heels/soles visible. Boots retain full shafts.

### QA-028 — Mannequin approve and exclude

**Area:** Images · **Priority:** P0 · **Platform:** All

**Preconditions:** Two eligible drafts with pending previews; staging only.

**Steps:**

1. On separate drafts approve/include one generated preview and exclude another
2. Save, reopen, then publish when allowed.

**Expected:** Owner choice persists; included image public; excluded image absent from public gallery.

### QA-029 — View/edit preview consistency

**Area:** Images · **Priority:** P1 · **Platform:** All

**Preconditions:** Listing with generated preview; record pending/approved/excluded state.

**Steps:**

1. Open View analysis
2. Note preview
3. Open Edit listing
4. Inspect image set and saved inclusion decision
5. Reopen.

**Expected:** Saved approved image is consistent across views; pending/excluded status is understandable; no unintended duplicate preview.

### QA-030 — Late preview on published listing

**Area:** Images · **Priority:** P1 · **Platform:** All

**Preconditions:** Generation-enabled listing with pending image job; mark Blocked if timing cannot be arranged.

**Steps:**

1. Publish a draft before optional preview completes if allowed
2. Later inspect owner and public gallery.

**Expected:** Late pending preview does not silently become public; explicit inclusion decision required.

### QA-031 — Image cleanup and gallery integrity

**Area:** Images · **Priority:** P1 · **Platform:** All

**Preconditions:** Cleanup enabled and available in target build; otherwise N/A with reason.

**Steps:**

1. Request background cleanup where offered
2. Inspect original/cleaned hero and detail photos
3. Change hero where supported.

**Expected:** Product details preserved; cleanup does not redesign product; detail photos and order remain correct.

### QA-032 — Search title, brand and category

**Area:** Closet · **Priority:** P0 · **Platform:** All

**Preconditions:** A has multiple known brands/categories and at least one searchable listing beyond first page.

**Steps:**

1. Search using a known title fragment
2. Then brand
3. Then category
4. Clear search.

**Expected:** Relevant own listings returned; clearing restores full list.

### QA-033 — Search navigation regression

**Area:** Closet · **Priority:** P0 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Search for an older listing
2. Open Review listing
3. Return
4. Open Edit listing
5. Save harmless change
6. Return.

**Expected:** Correct listing opens in each case; no “No listing selected” message or wrong-item update.

### QA-034 — Rapid and empty search

**Area:** Closet · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Type one query then quickly replace with another
2. Search nonexistent text
3. Clear
4. Repeat with surrounding spaces.

**Expected:** Final query controls results; clear empty state; no stale results from earlier request.

### QA-035 — Filters and pagination

**Area:** Closet · **Priority:** P1 · **Platform:** All

**Preconditions:** Web filters vary from mobile; use seeded listings for each available status.

**Steps:**

1. Exercise available All/Active/Draft/Offers/Traded filters
2. Scroll/load further results
3. Combine search and filter where offered.

**Expected:** Statuses and counts agree with visible data; no duplicates/missing older matches.

### QA-036 — Edit and persist

**Area:** Closet · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Edit title/description and available condition/size fields
2. Save
3. Reopen and reload.

**Expected:** Changes persist on correct listing and are reflected in appropriate public view.

### QA-037 — Publish draft

**Area:** Closet · **Priority:** P0 · **Platform:** All

**Preconditions:** Ready staging draft; account B available.

**Steps:**

1. Review ready draft
2. Resolve required image decisions/manual review
3. Publish once
4. View as B.

**Expected:** Listing becomes active and visible to B with selected image decision and saved details.

### QA-038 — Remove listing

**Area:** Closet · **Priority:** P1 · **Platform:** All

**Preconditions:** Disposable staging listing only; record listing ID before removal.

**Steps:**

1. Remove designated disposable listing
2. Cancel first, then confirm if confirmation exists
3. Refresh/search as A and B.

**Expected:** Cancel preserves item; confirmed removal reflects in owner/public visibility without removing other items.

### QA-039 — Browse, search and detail

**Area:** Marketplace · **Priority:** P0 · **Platform:** All

**Preconditions:** Published B listing available to A.

**Steps:**

1. Browse Marketplace
2. Search known target
3. Open detail
4. Page through images
5. Return and load more results.

**Expected:** Correct item/details/images shown; search and navigation remain usable.

### QA-040 — Matches and preference eligibility

**Area:** Marketplace · **Priority:** P1 · **Platform:** All

**Preconditions:** Release owner supplies known qualifying and nonqualifying source/target pair and matching criteria.

**Steps:**

1. Open matches for A active listing
2. Compare known B target
3. Change relevant style/size preferences and refresh.

**Expected:** Eligible matches follow saved category/size/value rules; own listings not offered as matches.

### QA-041 — Like and share

**Area:** Marketplace · **Priority:** P1 · **Platform:** All

**Preconditions:** Controlled public listing; cancel external social posting after preview.

**Steps:**

1. Toggle like if offered
2. Reload
3. Share controlled listing
4. Open copied link in signed-out browser.

**Expected:** Like state persists appropriately; share opens correct item; private owner data absent.

### QA-042 — Compose and send proposal

**Area:** Trades · **Priority:** P0 · **Platform:** All

**Preconditions:** A/B staging accounts with eligible active listings and required profile data.

**Steps:**

1. As A open B item
2. Start trade
3. Choose eligible own item(s)
4. Review amounts/shipping message
5. Send once
6. Sign in as B and open Inbox.

**Expected:** One proposal with correct offered/requested items appears for intended recipient.

### QA-043 — Decline proposal

**Area:** Trades · **Priority:** P1 · **Platform:** All

**Preconditions:** New controlled proposal.

**Steps:**

1. As B open disposable incoming proposal
2. Decline
3. Inspect A and B inboxes.

**Expected:** Both sides show declined state; no accepted-trade shipping/payment flow.

### QA-044 — Accept proposal

**Area:** Trades · **Priority:** P0 · **Platform:** All

**Preconditions:** Staging only; test payment methods, shipping addresses and sandbox providers confirmed by release owner.

**Steps:**

1. As B inspect new proposal
2. Select offered item if prompted
3. Accept
4. Inspect both accounts.

**Expected:** Both sides agree on accepted items/status; charges follow displayed consent and sandbox configuration.

### QA-045 — Duplicate/stale action

**Area:** Trades · **Priority:** P1 · **Platform:** All

**Preconditions:** Disposable staged proposal; test providers only.

**Steps:**

1. Open same proposal on two sessions
2. Respond in one
3. Attempt response in other
4. Double-tap action where possible.

**Expected:** No contradictory states or duplicate charges/labels; stale session refreshes or shows useful message.

### QA-046 — Address validation and persistence

**Area:** Shipping and billing · **Priority:** P1 · **Platform:** All

**Preconditions:** Synthetic deliverable-format test address; never real customer data.

**Steps:**

1. Add incomplete address
2. Attempt save/use
3. Complete address
4. Save and reopen
5. Set default where offered.

**Expected:** Required data validated; complete address persists and can be selected. Address not public.

### QA-047 — Quote and label

**Area:** Shipping and billing · **Priority:** P1 · **Platform:** All

**Preconditions:** Sandbox shipping provider confirmed; label creation can incur cost if not sandbox. Coordinate with release owner first.

**Steps:**

1. Accept a staging trade with complete addresses; verify neither member receives a purchased label from acceptance alone.
2. Choose Get shipping label. Inspect both addresses, packed weight/dimensions, service and price; cancel once and verify no label purchase.
3. Repeat and confirm Purchase label. Verify only the current sender's leg receives a label.
4. Download/reprint and Refresh labels; verify the same shipment/transaction is reused without another purchase.
5. Have the other member obtain their label independently.
6. With controlled provider mocks, simulate a timeout and a database save failure. Retry; verify recovery or an actionable unresolved-purchase error, never another POST purchase.
7. In Admin → Shipping purchases inspect unresolved and purchased records; verify non-admin access is denied.
8. Cancel an unshipped test trade or request an unused-label refund in Admin. Verify refund request status persists and refreshes; do not interpret Pending as Refunded. Verify shipped labels cannot automatically be refunded.

**Expected:** Quote and label belong to the correct sender/trade; refreshed/expired/address-changed quotes require renewed confirmation. Acceptance and reads never buy labels. Failures remain actionable without duplicate charges. Real carrier refund eligibility requires a separately authorized provider acceptance check.

**Implementation status:** This revised flow is implemented locally November 29, 2026; deployment and native device acceptance remain pending.

### QA-048 — Payment method lifecycle

**Area:** Shipping and billing · **Priority:** P1 · **Platform:** All

**Preconditions:** Staging payment provider verified in test mode; use provider test card only.

**Steps:**

1. Add sandbox payment method
2. Select default
3. Refresh
4. Remove disposable method when allowed.

**Expected:** Provider flow returns correctly; only masked details shown; default/removal persist.

### QA-049 — Subscription changes

**Area:** Shipping and billing · **Priority:** P1 · **Platform:** All

**Preconditions:** Sandbox confirmed; dedicated test subscription; never purchase a real plan during routine QA.

**Steps:**

1. Open Subscription
2. Inspect current plan
3. Select test plan
4. Complete sandbox flow
5. Reload
6. Exercise available cancellation.

**Expected:** Plan, price and status match consent and provider result; cancellation terms clear.

### QA-050 — Account and style persistence

**Area:** Profile · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Edit controlled name/style/size preferences
2. Save
3. Reload and sign in again.

**Expected:** Saved values persist and belong to current account; invalid input handled.

### QA-051 — Security actions

**Area:** Profile · **Priority:** P1 · **Platform:** All

**Preconditions:** Disposable account; record available actions; do not alter shared QA credentials.

**Steps:**

1. Open Security
2. Exercise available account-security flows using disposable account
3. Cancel external step once.

**Expected:** Flows require appropriate verification and return safely; no sensitive values exposed.

### QA-052 — Activity and push preferences

**Area:** Notifications · **Priority:** P1 · **Platform:** All

**Preconditions:** Controlled activity generated by B; push-enabled physical device for delivery checks.

**Steps:**

1. Open Notifications
2. Inspect test trade/like activity
3. Open related item
4. Toggle available notification category
5. Save and reopen.

**Expected:** Activity targets correct entity; settings persist; unread/read behavior consistent.

### QA-053 — Push permission and delivery

**Area:** Notifications · **Priority:** P1 · **Platform:** Android/iOS

**Preconditions:** Push supported by installed build; Device Farm test IPA may omit push entitlement: N/A with reason in that build.

**Steps:**

1. Enable push
2. Accept OS prompt
3. Background app
4. Trigger controlled eligible activity from B
5. Tap delivered notification.

**Expected:** One appropriate notification arrives and opens correct screen; denied permission handled without blocking app.

### QA-054 — Subscribe/unsubscribe preference

**Area:** Email feed · **Priority:** P0 · **Platform:** Web

**Preconditions:** Controlled saved profile email; browser signed in.

**Steps:**

1. In web Profile → General inspect email-update preference
2. Unsubscribe
3. Reload
4. Subscribe again
5. Reload.

**Expected:** Saved address preference persists; mobile control is not required by current implementation.

### QA-055 — Unsubscribe email link

**Area:** Email feed · **Priority:** P0 · **Platform:** Email/Web

**Preconditions:** Controlled digest inbox; token URL is secret: redact it from reports.

**Steps:**

1. Open controlled digest footer link
2. Inspect confirmation before submitting
3. Confirm opt-out
4. Repeat confirmation
5. Check web preference.

**Expected:** Opening GET link alone does not opt out; confirmation opts out; repeated opt-out safe.

### QA-056 — Daily new-match digest

**Area:** Email feed · **Priority:** P1 · **Platform:** All

**Preconditions:** Staging only; owner coordinates baseline/schedule and known pair. Default cutoff 14:00 UTC; capture timestamps in UTC.

**Steps:**

1. Have owner establish baseline
2. Introduce known new qualifying A/B pair
3. Wait for scheduled cutoff
4. Inspect controlled inbox and destination link.

**Expected:** One digest lists new matching target and owner source from preceding fixed 24h window; links open correct items; no historical baseline flood.

### QA-057 — No matches and opt-out suppression

**Area:** Email feed · **Priority:** P1 · **Platform:** All

**Preconditions:** Controlled inboxes and owner verification of scheduled worker execution; otherwise Blocked, not Pass.

**Steps:**

1. Use one account with no new matches and another opted out before send
2. Observe next scheduled window
3. Compare opted-in control.

**Expected:** No digest for no-new-match or opted-out addresses; control gets eligible digest.

### QA-058 — Assistant basic and listing flow

**Area:** Assistant · **Priority:** P1 · **Platform:** All

**Preconditions:** Feature available/enabled. If disabled mark N/A; do not assume experimental agent is deployed.

**Steps:**

1. Open assistant
2. Ask supported marketplace/listing question
3. Start listing flow if offered
4. Cancel then retry.

**Expected:** Relevant responses; cancellation safe; supported listing flow uses correct current photos and inputs.

### QA-059 — Offline and reconnect

**Area:** Reliability · **Priority:** P1 · **Platform:** All

**Preconditions:** Disposable draft; restore connectivity after test.

**Steps:**

1. Load list
2. Disconnect device network
3. Try refresh/save
4. Reconnect and retry once.

**Expected:** Useful error/loading feedback; existing data not corrupted; recovery works without duplicate creation.

### QA-060 — Background during analysis

**Area:** Reliability · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. Start draft analysis
2. Background app or leave page
3. Return after several minutes
4. Refresh.

**Expected:** Same listing resumes current server state; no lost draft or duplicate analysis caused solely by navigation.

### QA-061 — Small screen and keyboard

**Area:** Usability · **Priority:** P1 · **Platform:** All

**Preconditions:** Signed in as account A on staging.

**Steps:**

1. On narrow screen open sign-in, create, edit and profile
2. Focus bottom fields
3. Scroll and dismiss keyboard
4. Inspect Closet toolbar.

**Expected:** Inputs/buttons reachable; no clipped controls or overlap; compact toolbar readable; password masking works.

### QA-062 — Accessibility basics

**Area:** Usability · **Priority:** P1 · **Platform:** All

**Preconditions:** VoiceOver/TalkBack or browser accessibility tools; restore settings after test.

**Steps:**

1. Enable screen reader
2. Navigate primary tabs, sign-in fields, photo controls and submit
3. Enlarge text where supported.

**Expected:** Controls have meaningful labels, sensible focus order and reachable actions; errors understandable.

### QA-063 — Cross-account direct links

**Area:** Security · **Priority:** P0 · **Platform:** Web

**Preconditions:** Controlled A private draft and published item; no API tampering required.

**Steps:**

1. Copy A private draft URL if web exposes one
2. Sign in as B and open it
3. Test public listing link separately.

**Expected:** B cannot view/edit A private draft; public detail exposes only intended public fields.

### QA-064 — Production smoke

**Area:** Release · **Priority:** P0 · **Platform:** All

**Preconditions:** Release owner authorizes production account; do not run staging mutation suite on production.

**Steps:**

1. Using designated production QA account, launch
2. Sign in
3. Browse public item
4. Search own Closet
5. Open review/edit without saving
6. Sign out.

**Expected:** Core navigation works; correct account/environment; no data mutation or real transactions.

## 5. Defect report template

Follow the [Device Farm defect workflow](DEVICE_FARM_DEFECT_WORKFLOW.md) for triage, ownership, repair, retest and closure. Track local reports in the [defect register](DEFECT_REGISTER.md); use the repository GitHub issue form when filing an authorized external issue.

- Defect ID/title:
- Case ID and run ID:
- Environment/build/device/OS/browser:
- Severity: Critical / High / Medium / Low
- Preconditions and test listing/offer IDs:
- Steps to reproduce:
- Expected result:
- Actual result and exact message:
- First observed UTC / reproduction frequency:
- Redacted screenshot/video/log link:
- Workaround, if verified:
- Retest build/date/outcome:

Severity guidance: Critical = sensitive data exposure, wrong-account access or unintended real financial action; High = core workflow blocked with no practical workaround; Medium = partial malfunction with workaround; Low = cosmetic issue without task impact. Priority in this plan is execution priority, not defect severity.

## 6. Run summary and cleanup

Report run ID, target build/environment, tested platforms, Pass/Fail/Blocked/N/A/Not Run counts, open defects by severity, and untested areas. Attach the filled CSV and evidence folder. Proposed release gate: all applicable P0 cases pass, no unresolved Critical/High defects, and every Blocked/Not Run case explicitly reviewed by release owner. QA reports a recommendation; the release owner decides release readiness.

Clean up only your recorded disposable listings/proposals and test subscriptions after preserving evidence; use supported UI actions and coordinate anything that cannot be reversed. Restore preferences and device permissions you changed; stop Device Farm sessions. Keep the results history outside the reusable blank template.

## 7. Behavior references

- [Android automation coverage](ANDROID_AUTOMATION_COVERAGE.md): device-suite mapping, prerequisite blocks and remaining manual checks.

- [Listing analysis process](../LISTING_ANALYSIS_PROCESS.md): authoritative analysis, image generation and publication behavior; check deployment-status notes.
- [Daily match feed](../DAILY_MATCH_FEED.md): baseline, first-observed match windows, opt-out and delivery rules. Current preference control is web Profile → General; native mobile control is not implemented in that change.
- [Device Farm test guide](../../tests/devicefarm/README.md): automated harness and known device limitations; automated status is independent of manual results.

This QA document changes no app behavior, deployment, user data or listing-analysis rules.


### Invitation membership trials — November 20, 2026 (local implementation; not deployed)

Use staging with Stripe test credentials and dedicated accounts only. Do not run
renewal/charge tests against production. Native admin management is web-only.

1. As an admin, create no-card and card-required trials. Vary plan, days, dates,
   cap, email/domain rules, first-trial/new-subscriber eligibility and billing cycle.
   Verify invalid settings fail, and non-admin/API-key access is rejected.
2. Copy the one-time code/link, reload admin, and verify only its suffix remains.
   Edit settings and disable/enable the offer. Existing trial terms must not change.
3. As an eligible signed-in member, preview the terms in web and Android/iOS
   Subscription. Confirm accurate duration, card requirement, renewal price/cycle,
   exclusions and explicit consent. No access begins from preview alone.
4. Redeem a no-card offer. Verify plan/status/end date, no Stripe call or charge,
   duplicate redemption behavior, and fallback to the saved plan after server expiry.
5. Try the last remaining place concurrently from two eligible accounts: only one
   succeeds. Try a different account with the same verified email and confirm the
   first-trial restriction. Edited-profile email must not establish eligibility.
6. For card-required/non-renewing trials, complete Stripe test Setup Checkout;
   refresh in the original client. Verify access starts once and no subscription
   is created. Abandoned/expired checkout must not grant access.
7. For renewing trials, verify displayed recurring terms, Stripe trial dates and
   correct existing plan price. In Stripe test mode, advance the clock through
   trial end, payment success/failure and cancellation; verify signed webhooks,
   duplicate/reordered delivery and member refresh yield the correct billing state.
8. Tamper with another account's checkout/session ID, code, version and dates;
   verify rejection. Edit the offer after preview: redemption must require a fresh
   preview. Verify rate limiting and recovery after provider errors/app restart.
9. End an active no-charge trial as admin: access ends immediately, history stays,
   and the previous redemption still counts. Disabling a code must not revoke
   existing grants or alter recurring subscriptions.
10. Test small screens, large text, keyboard access, native refresh after external
    checkout, errors with no email/Stripe configuration, and signup/onboarding
    routing from an invitation link. Record evidence and any blockers.


Trial listing allowance checks (local implementation, not deployed): configure 1,
25 and unlimited new listings; reject zero/negative/fractional values. Verify the
preview, consent and web/native status show the correct total and remaining count.
Create the final slot concurrently: exactly one request succeeds and the other
returns 409 without saving a draft. Repeat via assistant creation. Existing
pre-trial listings do not count; edits/publication/reruns do not use extra slots;
archive/delete do not refund a slot. Offer edits must not alter existing grants.
Verify a paid upgrade and original trial expiry stop the old custom cap, including
Stripe-renewing trials. Unlimited still records usage but never rejects on count.


### Public username acceptance (local implementation, November 23, 2026)

- On web and mobile profile setup, verify Username defaults to `first_name_last_name`.
- Save a custom handle; verify it survives reload and appears as `@handle` on Closet,
  Marketplace and Review Listing, including listings created before the change.
- Change the handle in account settings; verify listing labels show the new handle.
- Attempt another account's handle (including uppercase spelling); expect a clear
  duplicate error and verify the old handle remains saved.
- Reject spaces/punctuation and handles longer than 40 characters. Test accents in
  names and two accounts sharing a name; automatic defaults must remain distinct.
- Verify shipping/billing contact names and sign-in details remain unchanged.


### Request Access signup-interest form (local, November 23, 2026)

- Click every home-page Request Access CTA: open `/request-access`, without a
  sign-up/password modal. Verify direct navigation and Back to home.
- Complete all ten requested groups, including city and state. Verify US clothing
  XS–XXL, US shoes 5–12 in half sizes, quantity and price-range choices.
- Search both brand lists, add an unlisted brand, and remove selected brands.
  Five selections per list is the limit, including custom brands. Require at
  least one brand in each list and explicit contact consent.
- Submit: show a receipt, create no Clerk account, send an internal notification
  to admin@jouft.com with submitted details and UTC time; send no applicant email.
  Invalid/missing fields must not create records. Retry errors without losing input.
- Admin → Access requests shows all submitted details and consent date. A
  non-admin cannot retrieve submissions. Duplicate email updates one record.
- Check narrow/mobile layout, keyboard navigation, labels, scrollable brand
  choices, loading, errors and successful submission on the hosted mobile page.
- Mobile Request Access opens the hosted page after web deployment/new build;
  current simulator binaries and production remain unchanged until rollout.


Request Access location autocomplete: type at least three characters in the
combined City / State field; select a US suggestion and verify both city and
state in the admin submission. Changing the text must clear the old selection;
unselected text cannot be submitted. Verify keyboard selection, loading/no-results,
provider failure, and rapid typing without stale suggestions. No street address
is required. Existing shipping autocomplete should still require street details.


Access requests export: download CSV as admin with more than one page of records;
verify all rows, original/latest submission UTC timestamps, consent, multi-value
sizes/brands, Unicode, commas/quotes, and formula-safe custom text. Non-admins
must be denied. Verify admin email delivery in the deployed mail environment and
that provider failure leaves the request saved and visible in Admin.

Standard shipping policy regression (production web/API deployed November 29, 2026; native build and manual execution pending): verify USD 12 each way, maximum 5 lb including packing and 16 × 12 × 8 inch outside box dimensions appear before confirming label purchase on web and mobile. Confirm quotes use 80 oz and these dimensions. Verify AK, HI, PR, military and non-US origins AND destinations cannot quote or buy; DC and contiguous states work. Confirm arrival estimate says handoff today and not guaranteed; missing carrier estimate must show unavailable. Existing paid labels must remain reprintable without another purchase. Verify provider cost is stored separately from USD 12 customer price. Use mocked/test Shippo, not live postage purchases.

Shippo rate diagnostics (production deployed November 29, 2026; manual execution pending): request a shipping quote, open Admin → Shippo rates, and filter by trade ID. Verify every returned rate, provider amount and transit estimate against mocked Shippo data; the selected rate ID must be highlighted even when a cheaper non-USPS rate exists. Expand JSON and verify contact/address fields are omitted. Verify empty-rate and HTTP-error attempts are inspectable; non-admin requests must be denied. Existing quotes from before deployment have no history.

Address region validation (November 30, local; not deployed): in onboarding and Profile → Shipping, save TX and DC addresses, including lowercase codes. Verify HI, AK, territories, military states and non-US countries are rejected without writing profile changes. Check all addresses, not just default. Repeat using legacy single-address API fields. Blank optional addresses must not block saving unrelated profile data. Web state options must exclude unsupported states; an old unsupported country must be visible for correction rather than silently displayed as US.

Label age/reminder (December 1, local; not deployed): create a test-mode label on web/native; verify an alert says ship within five business days, label card shows deadline, and configured email repeats the instruction. Age the durable test purchase to just under/exactly 30 days; refresh must appear only at the boundary for unused labels. Confirm cancel makes no purchase, shipped/returned labels cannot refresh, and a fresh quote/confirmation is required. Verify old-label refund uncertainty blocks replacement; queued refund is disclosed as not guaranteed. Retry after replacement and after simulated DB/network interruption; no duplicate postage purchase. Confirm old/new purchase IDs, refund status and dates remain available in Admin. Legacy labels with no trustworthy date require support rather than invented expiration. Business-day calculation currently excludes weekends only, not holidays.

Historical-label alert regression (December 1, local fix): opening Inbox with multiple accepted trades and reloading existing label status must not display creation alerts or initiate purchases. A confirmed create/refresh action displays one five-business-day alert; cancelling its confirmation displays none. Automated web action tests exercise these paths directly.

Deployment status — December 1, 2026: the address-entry restrictions, label-age refresh/reminder, historical-label alert fix, styled creation dialog and hidden Trade Inbox report action are deployed to production/staging web and API (67d0f30). Earlier “local/not deployed” annotations for those cases describe implementation-time status; this entry supersedes them. Automated validation: 185 backend tests, 7 shipping UI tests, web build and native Babel compilation passed. Live service health, asset presence/button-handler removal and admin auth checks passed. Authenticated manual UI acceptance and native build/device verification remain pending; do not mark those cases Pass solely from deployment checks.

Jouft shipping confirmation redesign (December 1, local; not deployed): replace browser confirmation with the branded web dialog. Verify From/To, carrier/service, USD price, packed allowance, region limits, conditional arrival estimate, immediate-postage disclosure and replacement/refund caveat. Cancel/Escape must not purchase; Purchase label must confirm exactly once. Keep keyboard focus in the modal and restore it on close. Desktop 1280 px and mobile 390 px isolated browser checks passed with synthetic addresses; rendering, overflow, initial focus, cancellation and confirmation were verified without provider calls. Screenshots are local at output/qa/shipping-dialog/; authenticated app acceptance remains pending. Repeat-click action regression test passed.

Acceptance feedback regression (December 2, local; not deployed): available proposal must show confirmation, busy state, successful acceptance and refreshed Inbox. A proposal with a known Traded/inactive item must show a reason and disable acceptance. If availability changes after render, the HTTP 409 message must be visible in a dialog; never silently reset the button or repurchase postage. Confirm acceptance copy says shipping labels are purchased separately. See WEB-TRADE-ACCEPT-2026-12-02; no real trade mutation was used for automated UI checks.

Legacy shipping regression (December 2, local; not deployed): a name/country-only receive snapshot may use the member's complete saved profile address for explicit quote confirmation; any actual partial/full agreed destination must remain preserved. Missing addresses show actionable errors, not unsupported-region wording. Get Shipping Label displays loading and error feedback. After confirmed test purchase, placeholder shipment address fields match the quote and Download Label can open it. Recovery must retain original confirmed addresses after profile edits. See WEB-SHIPPING-2026-12-02.

Selected receive address regression (December 2, local; not deployed): with a complete profile, attempt acceptance using an empty/name-only selection or missing street, city, state, ZIP or country. Expect HTTP 400, a visible error and unchanged trade status. AK/HI/non-US selections must also fail. A complete contiguous-US selection must accept and retain that selected destination without purchasing postage. Carrier deliverability validation is outside this completeness check.

Mobile login notification regression (December 3, local; not deployed): log in with existing unread trade notifications. The initial notification fetch must not show dialogs or schedule local notifications, and must not mark the existing activity read. Notifications and Trade Inbox remain available. A newly received unread notification on a subsequent poll alerts once when enabled; read items do not alert. After an initial network failure, retry must silently baseline existing history. Repeat after logout/login and app restart.

Mobile trade shipping refresh (December 3, local; not deployed): open an accepted trade, leave it and reopen it after shipping data changes. Each opening must fetch current saved label details even when cached. Reload Status/Refresh Labels controls must be absent. Fetching must not create, replace or charge for a label; failures must show an error. Unaccepted trades must retain their proposal/quote flow.

Mobile full trade refresh (December 3, local; not deployed): change a trade's status, exchange selection or listing details in another session, then reopen it on mobile. The hydrated trade record and status-dependent actions must update; accepted trades reload shipping, pending/proposed trades reload quotes, and applicable receiver proposals reload candidates. Test a proposal accepted elsewhere while mobile still caches it as proposed. Missing/unauthorized records return 404 and show an error. Verify no postage purchase is triggered.

Mobile shipping purchase design (December 3, local; not deployed): Get Shipping Label opens the Jouft-branded modal with home-page logo, price, separate From/To addresses, packed weight/dimensions, region limits, delivery estimate and immediate-payment disclosure. Content scrolls independently of fixed Cancel/Purchase controls on small screens. Cancel and Android Back must not purchase; Purchase must submit the confirmed rate once. Replacement labels must display the refund caveat. Automated mocked purchase/cancel regression and mobile Babel compilation passed; authenticated visual/device acceptance remains pending.

Mobile existing-label controls (December 3, local; not deployed): an accepted trade with a nonblank downloadable label URL must hide the cached quote, Get Shipping Quote and Get Shipping Label. Keep tracking and Download Label visible; show Refresh Label only when the API marks it eligible. Missing labels and legacy placeholders without a URL retain purchase controls. Confirm controls disappear immediately after successful purchase and remain hidden on reopening. Policy regression tests and mobile compilation passed; authenticated simulator acceptance remains pending.

Mobile refresh compatibility and stale-data regression (December 3, local; not deployed): simulate an older API that ignores offer_id and returns the newest trade for limit=1. Verify the client retries all/200 and selects only the requested ID from the fresh response. If absent or network access fails, show Retry/Back to Inbox with no cached trade details or purchase actions. During loading hide cached details. Verify a late response after navigation does not restore the earlier trade. Twelve client/action tests and Babel compilation passed; authenticated simulator end-to-end verification remains pending.

Trade shipping progress (December 3, local; not deployed): verify both participant perspectives before labels, after label creation, with only one carrier scan, both in transit, one delivered, both delivered and delivery exceptions/returns. A label URL/download/pre-transit status must never count as shipped. Reopening and shipping-label refresh must update the progress summary. Other-member label URLs/addresses must remain absent from responses. Unknown tracking on older APIs must not be interpreted as a confirmed other-member shipment. Authenticated carrier/device acceptance remains pending.

Mobile placeholder-label regression (December 3, local; not deployed): a legacy TRD tracking placeholder with no label_url must not display Download Label or imply a carrier label exists. Keep quote/purchase controls and show carrier-label-unavailable wording. Synthetic TRD tracking numbers are hidden. A real nonblank label URL must instead show Download Label and hide quote/purchase controls. Both controls use the same availability predicate. Three policy tests and mobile compilation passed; real-device verification remains pending.

Mobile flat-rate label entry (December 3, local; not deployed): the accepted-trade shipping panel has no Get Shipping Quote button or separate carrier-quote summary. Get Shipping Label internally retrieves a current rate and opens explicit purchase confirmation. Cancel must not purchase; confirmed purchase creates the label. Existing downloadable labels continue hiding purchase controls. Purchase/cancel and availability regressions passed; mobile compilation passed.

Estimated-parcel flat-rate shipping (December 3, local; not deployed): verify a stored 24 oz, 12 × 10 × 4-inch parcel is sent unchanged in the Shippo rate request while the displayed price is USD 12.00. Confirm the purchase dialog shows that parcel, not a five-pound allowance. Keep actual carrier cost separate from display price. Invalid/unknown dimensions, invalid weights, overweight and oversize estimates must block purchase. Rotated eligible boxes are supported. Changing an estimate after quote requires a fresh quote, including replacement-label purchase. Older recognized items use item-type estimates; unknown items require analysis. Existing paid labels remain downloadable/recoverable without rerating or extra purchase. Provider calls in verification are mocked; no live label purchase was performed.

Mobile edit-listing photo viewer (December 3, local; not deployed): tap each existing/new photo thumbnail to open the full gallery at the tapped index. Swipe/Previous/Next navigates all edit photos. Rotate turns only the current view clockwise by 90 degrees, retains separate angles while navigating, returns to the initial orientation on reopening and fits landscape/portrait images within the viewport. Remove remains a separate action. Rotation does not modify saved images, upload replacements or trigger analysis. Babel compilation passed; interactive simulator acceptance remains pending.

Brand/category size selector (December 3, local; not deployed): in web and native manual Edit Listing, choose a Gucci clothing chart for women's dresses/tops, women's bottoms, men's shirts/tops and men's bottoms. Verify women's US 8 = L / IT 44 / EU 40, women's bottom US 6 = jeans 28, men's US 38 = M / IT 48, and men's bottom US 38 = jeans 34. XXXS must not invent a US equivalent. Save and reopen: selected US string persists. Existing out-of-chart sizes must remain selectable and unchanged. Ambiguous titles require manual chart choice, regardless of owner's profile gender. Gucci shoes/bags/accessories and unverified brands must retain standard choices; the clothing chart must not be applied to them. Check the official source link, keyboard selection, mobile wrapping, clear selection and brand/category changes. Chat size questions remain unchanged. Registry unit tests cover conversions/fallbacks/current-value preservation; authenticated save/reopen and native acceptance remain pending.

Brand-size selector isolated web verification: desktop 1280 px and mobile-width 390 px passed chart selection, US/IT/EU display, canonical selected-size state, accessible combobox interaction and no horizontal overflow/page errors. Screenshots: output/qa/brand-sizes/. This does not substitute for authenticated save/reopen or native device acceptance.

Standardized listing subcategory (December 3, local; not deployed): analyze a dress, pants, shoes, bag and accessory and verify normalized item_profile.subcategory is persisted as the dedicated listing field and returned in closet/feed/detail/trade item data. Unknown remains optional. Manual create/edit must offer only subcategories for the selected main category; changing category removes an incompatible choice. Save a correction, reopen, refresh analysis and verify the valid saved selection remains. Old-client omission must preserve it; explicit null clears it. Invalid API pairs return 422 without modifying the listing. Gucci dress/top classifications narrow charts to tops; pants/skirt narrow to bottoms; unknown garment gender still requires the appropriate range. Migration backfill uses only recognized stored fields, leaves ambiguous records null and is idempotent. Verify concurrent pipeline image/pricing merges preserve corrected classification. No model call or paid analysis is authorized merely by editing this field.

Subcategory implementation verification: 269 backend tests and six shared client tests passed, including API save/read/update/omission validation, migrations, pipeline merges, search and invitation-listing creation. Web build, native compilation and real Metro iOS bundling passed. Isolated 390/1280 px web interaction verified changing subcategory switches the chart family automatically, retains canonical size selection, and has no overflow/page errors. Local backend health is OK; authenticated native save/reopen remains pending.


### Brand-aware original tag sizing — local regression coverage

Implemented locally December 3, 2026; not deployed. Check web and native create/edit:

- Gucci women's dress: choose IT 44; original remains IT 44, verified US equivalent is 8. Save, reopen and confirm both survive.
- Change that item to coat: original tag remains, conversion clears, and dresses/bottoms charts are absent.
- Veronica Beard coat: outerwear XS retains the published US 0–2 range without selecting one numeric size.
- Theory dress: select native US size; do not show inferred international apparel conversions. Unknown-gender Theory coat must not automatically assume menswear.
- Jimmy Choo heels: IT 37.5 maps to US 7.5; snow boots use their separate chart. Belts use their own systems.
- Cinq à Sept: alpha M remains M without an invented numeric equivalent.
- Unsupported brand/category: enter exact original tag and system, save/reopen without fabricated equivalents.
- Legacy listing: preserve existing size without claiming its original system is known. Clearing a size must remain cleared after saving.
- API: reject chart/category mismatches; recompute forged equivalents; preserve original metadata through legacy updates and analysis merges.
- Matching: verified US/alpha equivalents may match preferences; raw IT numbers and explicitly unknown systems must not masquerade as US sizes.

Automated selector checks cover the five brands and unsupported coats at 390px and
1280px, including context changes and horizontal overflow. Screenshots are in
`output/qa/brand-sizes-expanded/` (local evidence).


### Marketplace explanations — web and mobile (local; not deployed)

- With no published or Review listings, show “Publish your first listing” and open My Closet.
- With Review listings, show the correct count and open listings awaiting review; reset any old closet search. Mobile offers “Show all listings” to leave this filtered view.
- For a value-compatible dress with no dress sizes saved, suggest adding dress sizes and open Style preferences.
- With dress sizes saved but Dresses excluded, identify the excluded category and open Style preferences.
- With preferences satisfied but no value-compatible item, explain the value-range limitation rather than recommending preferences.
- For existing requests covering eligible pairs, open Trades instead of encouraging duplicate requests.
- Test the directional $60/$85 pair: explanations must follow target-value tolerance without changing matches.
- Search with no results shows the query and Clear search; Liked with no results offers Show all listings. Neither shows unrelated eligibility suggestions.
- Show compact guidance with 1–5 matches after paging completes. Avoid declaring no matches while more pages are loading.
- Read “How matching works” on both platforms. Confirm it explains published listings, preferences, values and directional rules.
- Simulate guidance failure/older API: keep neutral guidance and functioning closet navigation, with no false preference claim.
- Inspect the response: no other-member IDs, owner data, unpublished inventory or individual prices. Signed-out requests are rejected.


### Mobile form layout (local; not deployed, December 3, 2026)

- On iOS/Android, focus lower fields in Profile, Create/Edit Listing and sign-in. Scroll to every field and primary action while the software keyboard is open.
- Profile Save, Create Continue/Create Listing and trade footer actions must remain above the keyboard and device safe area. Bottom tabs and assistant launcher hide while typing and return when the keyboard closes.
- On a screen narrower than 380 points, and with font scale above 1.2, footer summary/action groups stack without clipping or horizontal overflow.
- Check long labels such as Save Addresses, Accept Proposal and Purchase replacement. Buttons should wrap readable sentence-case text and retain minimum touch heights (44 points for shared compact buttons).
- Cancel shipping confirmation without purchase; ensure Purchase label retains its original single-confirmation behavior.
- Dismiss the keyboard by scrolling and verify the scroll position and entered values survive. No changes should be saved merely by dismissing the keyboard.
- Observed locally: iPhone 15 Pro Max iOS 17.2 profile username and Save action visible above the software keyboard. No profile changes were saved. Android, small-device and enlarged-text checks remain unverified.


### Non-blocking activity banners (local; not deployed)

- Receive a new trade request, acceptance, like or shipping update while editing a form: a Jouft banner appears without a backdrop, navigation change or focus movement. Entered text remains intact.
- View opens Trades or notification history. Dismiss closes/advances the banner without marking the underlying event read. History remains available independently.
- Burst of updates: preserve the current banner, queue at most three, coalesce identical queued title/body updates and advance on Dismiss.
- Open an acceptance or shipping-purchase confirmation: routine banners stay hidden and cannot replace or resolve the confirmation. Cancel must not accept/purchase anything.
- Purchase a test label: success is a banner with the five-business-day reminder. Loading older labels and initial notification history must not replay success alerts.
- Native: banners wait while the keyboard is open; foreground activity does not schedule an extra local OS notification. Background delivery still honors preferences/permission. Verify on actual Android/iOS devices.
- Web: check keyboard focus, View/Dismiss, narrow layout and live-region announcement. Banners have no automatic reading timeout.
- Local component checks cover 390px and 1280px with form editing, View and Dismiss; screenshots in `output/qa/activity-banners/`.


### Profile usability regression (local; not deployed)

- Account/Security/Style/Shipping/Subscription use consistent labels and descriptions on both platforms. Account explains contact vs sign-in email, birthday purpose and optional shipping-contact phone.
- Security has only Update password; native generic Save is absent and cannot call profile save. Validate mismatch/error feedback without changing a real password.
- Change gender to Male with Dresses selected and dress sizes set: sizes/categories stay present before and after Save preferences and reload. Size selectors are multi-select, show chosen values collapsed and reject freeform values. Expanded options have no filter input and use square buttons; verify long shoe-size labels and enlarged text remain readable.
- Select beyond two goals: explain the limit without silently replacing earlier choices. Section navigation clears obsolete messages.
- Edit Account, switch section or leave Profile: Keep editing retains input; Discard restores saved data. Repeat for Style, addresses, password fields and prospective plan changes. Web refresh/tab close and Android Back must protect unsaved edits.
- Save one section and inspect the request: latest persisted values from other sections, including subscription/billing, remain intact. Show Saving, section-specific success or retained input plus error. Stay in the saved section.
- Existing shipping addresses start collapsed. Add/Edit/Cancel preserves or restores addresses; default changes are explicit. Save rejects incomplete native addresses rather than dropping them. No save occurs simply by switching sections.
- Native device notification controls distinguish OS permission from activity preferences and explain immediate saving. Denied permission offers Open device settings; no push-token/test-only text appears.
- Subscription shows current plan and allowance separately from prospective selections; Free/Starter/Pro match web/mobile. Saved current plan is not reactivated by an unchanged native action. Automatic payment refresh and manual refresh leave a usable screen.
- Simulate subscription activation failure: remain in Subscription, preserve plan/card selection and show the error beside payment details; no nonexistent Payments screen.
- Invitation-code components, their controls and redemption/consent workflow must remain unchanged. Do not redeem invitations, activate subscriptions or buy anything during visual checks.
- Local browser checks use isolated mock data at 1280px/390px for section navigation, gender preference preservation/save, collapsed sizes, shipping Edit/Cancel and current-plan summary. Screenshots: `output/qa/profile-settings/`. Mobile compile/bundle checks are separate from actual-device acceptance.


### Compact marketplace guidance — December 4, 2026 (local; not deployed)

- With matches and multiple reasons, show one collapsed Find more matches panel below the toolbar. Confirm listing/preference counts, compact Review listings shortcut and no stacked banners above the heading.
- Show suggestions expands concise rows; each action goes to its original destination. Size guidance says Review sizes and does not suggest choosing sizes the member does not wear.
- With zero matches, expand automatically. Search and Liked keep their separate messages and hide the guidance panel.
- Dismiss hides guidance for the current session and account, including after navigating away/back; web reload retains dismissal. A different account and new session remain independent.
- How matching works is beside the heading; check keyboard/touch access and readable expanded help at narrow widths.
- Empty-state text remains accurate after dismissing suggestions. Verify no duplicate guidance panels.
- Local isolated browser checks at 390px/1280px cover default states, actions, session dismissal and horizontal overflow. Screenshots in `output/qa/market-guidance/`; mobile device acceptance remains separate from compilation.

### Web trade details (deployed to staging and production, December 6, 2026)

- In Trades, requested/pending incoming cards show View sender’s items and Decline request, without a redundant details button. Outgoing requests show a waiting message. Proposed/countered cards show Review proposal; confirmed and closed cards show View trade details. Verify each action opens the correct request and refreshes its details.
- Web Trades uses vertical image tiles: three columns at 1200px and above, two at 720–1199px, and one below 720px. Verify complete photos, readable status/title/metadata, bottom-aligned actions, and no horizontal overflow. Confirmed trades show both selected items with working photo buttons; shipping label/tracking details expand without purchasing anything.
- With two test accounts, request an item, select one exchange item as the listing owner, and verify the requester receives Trade proposal received. Confirm as the requester and verify the counterparty receives one Trade confirmed notification linking to Trades. Refresh/retry must not duplicate the alert or buy postage. Verify in-app notification history even when mobile push is disabled.
  A delivered trade remains inspectable; accessing details must not purchase a label.
- Open details and verify You give/You receive from both participants' perspectives,
  including the selected exchange item when the original offer contained multiple items.
  Unselected multiple choices must not be presented as an agreed exchange.
- Verify participants, status, request/update dates, acceptance flags, message and
  reference; expand each listing using View listing details.
- Verify current progress for both legs and authorized tracking/label information.
  Do not expose the other participant's private label through this view.
- Reload the direct trade-details URL: fetch fresh data. Simulate a failed trade GET:
  show error/Retry without the previously loaded record. Retry restores fresh data.
- Simulate shipping-only failure: show its error while retaining the freshly fetched
  trade. Retry refetches both; Back returns to Trades. Check keyboard and 390px layout.
- Evidence and implementation status: `docs/qa/bugs/WEB-TRADE-DETAILS-2026-12-06.md`.

### Subscription failure feedback (local; not deployed, December 7, 2026)

- Select a paid plan, annual billing and a non-default test payment method. Use a
  mocked/sandbox decline: remain in Subscription; retain plan, billing cycle and card.
- Error appears beside Payment Methods, receives focus and explains retry. The
  payment selector references the error; no blank Payments section appears.
- Refresh payment-method data after a failure: the activation error remains visible.
  Start a new attempt: clear the previous activation error without resetting selections.
- Missing-card attempt shows Add a payment method in that same location and makes no
  activation request. Cancel confirmation: no activation request or settings change.
- Repeat at narrow width and keyboard-only. Evidence:
  `docs/qa/bugs/WEB-SUBSCRIPTION-2026-12-07.md`.


### Gender-independent shopping preferences (local; not deployed, December 7, 2026)

- Start with Dresses selected, dress sizes 8/12 and other saved size/style/goal values.
- In web Profile and mobile Style, switch Female → Male → Other → Female. Every
  shopping selection remains intact. Save/reload after each change and verify values.
- In web onboarding, choose Male in the identity step, then advance: Dresses and dress
  sizes remain visible and selected. No category or size set is filtered by gender.
- Clearing sizes or deselecting Dresses explicitly remains possible and saves normally.
- Regression coverage: shared field-only gender update and API save/reload tests.
  No real user profile was changed by automated checks.

### EU/IT shoe sizes and marketplace matching (local implementation, December 7, 2026)

1. In Profile → Style, open Shoe sizes. Switch US/EU/IT and choose multiple sizes.
   Selected values stay visible in the summary; switching systems preserves choices.
2. Save US 8.5. Create/edit a shoe listing from another test account with original
   EU 38.5 or IT 38.5 and the general women's shoe chart. Confirm the original tag
   is displayed and its US 8.5 equivalent is labelled approximate.
3. With otherwise eligible active trade listings and preferences, confirm the shoe
   appears in Marketplace. US 9 alone must not match that shoe.
4. Select Theory women's EU/IT 37: its brand chart must match US 6.5, not the
   general guide's US 7. Brand charts take precedence over general guides.
5. Test men's EU/IT 41.5 → US 8.5. Changing either account's profile gender must
   not change that result. An unknown item range must require a chart selection
   before EU/IT-to-US matching; unmarked tag numbers must not be guessed.
6. Save and reopen the listing. Confirm the original tag, selected chart and
   equivalent persist. Change charts and verify equivalents update; unsupported
   tags remain available for original-tag entry without an invented conversion.
7. Repeat on web and mobile; verify clothing size selection remains unchanged.

### Gemini authenticity and condition review (local implementation, December 7, 2026)

1. Open an admin listing/trade review with saved Gemini assessment. Verify its
   verdict, confidence, reasons and recommended checks are displayed.
2. A likely-counterfeit result must be highlighted as an AI review finding.
   An inconclusive result must not be labelled counterfeit. Missing/unknown-provider
   assessments must say Not assessed, never Likely authentic.
3. A $1,000+ listing without saved label OCR must not receive the removed missing-OCR
   risk flag. Actual adverse Gemini findings must remain visible regardless of OCR.
4. Compare New/New with tags against confident Gemini visible/heavy wear and verify
   both the user condition and visual evidence appear in a discrepancy flag.
5. Like New plus minimal wear must not flag. Like New plus heavy wear must flag.
   Low-confidence/unclear observations or unseen packaging/tags alone must not flag.
6. Verify reviewing the findings does not change the listing condition or price.

### Shipping allowance and payment selection (December 8, 2026 — local)

1. Open Get Shipping Label for an accepted trade. Verify the $12 review shows
   maximum packed weight **5 lb** and maximum outside dimensions **16 × 12 × 8 in**,
   including packaging. It must not display the item's estimated weight as a limit.
2. Verify the saved default card is shown near the price. Select another saved
   card; confirm only that method ID is sent on Purchase Label.
3. Without a valid saved card, Purchase Label must be disabled. Add or manage payment
   methods opens Profile → Subscription without buying postage or charging a card.
4. In a sandbox provider test, verify USD 12 authorization → one carrier purchase →
   capture after label creation. Download/reprint/repeated requests must not charge
   or buy postage again. Never exercise this case with live keys during routine QA.
5. Declined/expired/another user's cards must not purchase postage. Uncertain carrier
   or capture results must retain the original intent for reconciliation.
6. Verify both mobile and desktop layouts; Cancel/Back must not purchase or charge.
   Validate unused-label refunds separately in sandbox, including queued vs successful
   carrier refunds and the resulting card refund.

### Carrier-priced shipping review (local implementation, December 17, 2026)

- Open Get shipping label on an accepted test trade. Verify addresses, service,
  rounded customer price, saved-card choice and estimated delivery. Package limits,
  5 lb and 16 × 12 × 8 allowance text must not appear in web or mobile review.
- Using mocked/sandbox rates, verify a valid parcel exceeding the former allowance
  can receive a carrier quote using its actual estimated weight/dimensions. Missing,
  invalid or nonpositive estimates and unavailable carrier rates still prevent purchase.
- Confirm cancellation buys nothing and a successful purchase uses the reviewed
  price and selected Shippo rate. Preserve contiguous-US address restrictions.

### Profile transaction history (implemented locally; not deployed)

- Open Profile → Payments on web and mobile. Verify saved card charges show date, description, amount, card brand/last four, status and receipt where available. This section has no Save controls.
- Use a dedicated Stripe test customer with successful subscription and shipping charges, a failed attempt, an uncaptured authorization and partial/full refunds. Verify statuses, refund amounts and Test payment labels; View receipt opens the supplied receipt. Never create live charges for QA.
- Switch accounts and verify each sees only its linked Stripe customer's records. An account with no Stripe customer shows an empty state.
- With more than 50 provider records, Load more retains previous rows and advances to older records, including pages containing non-card payments. Refresh returns to the newest page.
- Simulate a provider failure: show an error with Try again, not “No card transactions yet.” Leave the section while loading and verify the response does not affect another section.

### Payment receipts (local implementation; not deployed)

- With sandbox webhook subscriptions to charge.succeeded and charge.captured, complete a test subscription payment, renewal and shipping-label payment. Each captured charge should produce one email with amount, date, description, transaction ID, masked card and receipt link when provided by Stripe. Verify test indicator and correct recipient.
- Replay the webhook and send both succeeded/captured events for the same charge: no duplicate receipt. A different renewal charge produces a new receipt.
- Decline a card, leave a manual-capture payment authorized, or start a free trial: no successful-payment email. Capture the authorization: one receipt.
- Simulate explicit provider rejection and an ambiguous send. Verify bounded retries for rejection; ambiguous outcomes must remain for operator review without automatic resend. Payment remains successful regardless of receipt email delivery.
- Verify staging sends only to its sandbox notification address. Receipt content must not include a full card number, secret key or other user's data.

### Critical: admin-only item valuations (December 18; release pending)

- Test regular-user, verified-admin and impersonated-user sessions separately on web and mobile. Regular/impersonated users must not see item values on Marketplace, My Closet, matches, edit/review/publish screens, trade cards/details/pickers, assistant conversations, activity/history, share captions/pages or email/push content. Admin review retains private valuation/evidence.
- Inspect the actual regular-user API response bodies, including nested analysis, debug/cached JSON, matches, candidate listings, agent timelines and errors. No estimated value, retail/resale prices, ranges or private evidence may remain. Unknown listing fields must not appear by default. An API key or forged X-Admin header must not reveal values. Unsafe user metadata with role=admin must not grant admin access.
- Create from an owned saved analysis and edit/publish a listing without sending a value. Verify the existing valuation remains unchanged in the database; a forged client value is ignored. An analysis belonging to another account cannot supply a value. Missing-value publication is blocked with a review message.
- Verify trade candidate selection and sending/accepting still work using server eligibility while values stay hidden. Rejected/outdated candidates must still fail server validation.
- Verify payer-visible subscription/shipping/card charges, refunds and receipts still show their actual amounts. Test listing-publication email, daily match feed, share HTML and a queued legacy push with a price in its text. They must omit the item value without removing legitimate receipt totals.
- Previously delivered email/push cannot be recalled; install updated binaries and refresh previously loaded data before final UI verification.

### Subscription and saved-card action clarity (web deployed; native builds available December 18, 2026)

- On an existing Free account, add a card through Stripe. Expect “Payment method
  saved. No additional save is needed. Your plan has not changed.” The Free plan
  stays current; no “Use Free Plan” or other plan-submit button appears. The card
  is not labeled as an active subscription card. Reload and confirm the card exists.
- Change the default card or remove a card. Expect immediate saved/removal feedback
  beside saved payment methods, without a plan activation or charge.
- Select a paid plan, then add a card. Confirm the paid plan and billing-cycle draft
  remain selected; saving the card alone must not activate or charge for that plan.
  The separate Activate/Update subscription action still requires confirmation.
- On an active paid plan, change only the subscription's selected card. Expect an
  Update subscription action and “Subscription change pending” feedback. Cancel
  restores the prior selection; adding a saved card remains persisted independently.
- Select a different plan/cycle, then return to the saved choice. No plan action or
  unsaved-plan warning remains. Billing cycle changes alone have no effect on Free.
- Repeat on web and mobile. Verify failed card setup/sync does not display a saved
  success message, and failed subscription changes preserve the plan/card draft.

### Failed transaction reasons (web deployed; native builds available December 18, 2026)

On web and mobile, verify failed card transactions show a reason and next step
(e.g., insufficient funds, expired card, or verification required). Unknown reasons
must show neutral fallback text. Successful, authorized, and refunded transactions
must not show stale failure reasons. Existing failed charges should show reasons
on refresh after deployment. Verify no raw risk/fraud information or item values
are exposed, and one account cannot see another account's transaction details.

### Combined Payments section (implemented December 20, 2026; not deployed)

Open Profile → Payments on web and mobile. Payment Methods and Transactions must be separate tabs. Payment Methods includes
add/remove/default controls and unavailable-card indicators; Transactions contains
charge history, failure reasons and receipts.
Adding a card is saved immediately and must not require a profile Save or plan CTA.
Subscription must contain plan/billing controls and a saved-card choice for paid
plans, without the card-management list. Follow its Manage payment methods link,
add a card, and return: the pending plan and billing-cycle choice must remain.
Shipping checkout's payment-management action must open Payments. Confirm transaction
receipts/failure reasons still display and item valuations remain admin-only.

Payments connection recovery (local implementation December 20; not deployed):
stop the local API and open Payments. Expect actionable load errors with retry,
no zero-card count or “No payment methods” claim after failure. Start the backend
and retry; saved cards and history must load without adding/replacing a card.
Switching accounts must clear the previous account's card list while loading.

Payments subtabs (local implementation December 20; not deployed): Payments contains
Payment Methods and Transactions tabs. Payment Methods is the default and shows
only saved-card controls. Transactions shows only history, receipts and failure
reasons, loading fresh history when opened. Check keyboard arrows/Home/End on web
and selected-tab announcements on mobile. From shipping checkout or Subscription,
Manage payment methods must open Payment Methods even if Transactions was used
previously. Switching subtabs must not activate a plan, charge a card, or change
saved cards.


### Admin Style Recommendations (December 21, 2026; local, not deployed)

1. Sign in as a verified admin. Confirm Style Recommendations is a separate top-menu item and opens its own page. Sign in as a regular user and confirm the item is absent; manually opening `?tab=style_recommendations` must return to Marketplace. API-key-only access and an unsafe-metadata admin flag must not grant access.
2. Select a member with listings. Confirm category counts, brand/theme signals, closet examples, and the repeated-record count appear. Select a different member and confirm the previous profile and recommendations disappear. A member with no listings must show an empty state without running discovery.
3. Choose a category and click Discover new arrivals. Confirm a visible search status, disabled duplicate-submit action, and source-backed product cards with reasons and working retailer links. No item prices, emails sent to members, or changes to member listings/preferences should result.
4. Confirm cards without freshness evidence say New-arrival status unverified. Source-reported new arrivals must have an evidence link. Do not treat these labels as independently verified launch dates or size availability.
5. Change member/category while search is running. Old results must not replace the new selection. Retry after provider/network failure; no sample products or stale prior-user results should appear.
6. Repeat the same successful discovery: the checked timestamp remains and Recent saved search appears. Refresh the closet after changing a listing; changed profile signals must invalidate the previous cache key.


### Trade-derived style signals (December 21, 2026; local, not deployed)

1. For each side of a confirmed trade, open admin Style Recommendations. Verify the sender gets the target-item signal and the recipient gets only the selected exchange item. Unselected offered candidates must not appear as positive choices.
2. With no incoming delivery, verify Confirmed choice/delivery-unconfirmed labeling. Delivering only the member's outgoing shipment must not change their received count. Only the correct incoming shipment's delivered record can produce Received through trade.
3. Verify pending, proposed, declined, cancelled, self-trades and returned incoming items are excluded. A multi-candidate legacy trade with no selected item must not guess the recipient's choice.
4. Relist an acquired item and verify it counts once with its stronger source. Compare same-brand/theme products using listing-only, confirmed-choice and recorded-receipt evidence: explanations and provisional ranking must reflect their sources.
5. Verify a member with only confirmed trade choices can request recommendations in that category. One/two-item categories must show the insufficient-profile-evidence note. No account/counterparty identity, transaction IDs, prices or raw trade text should leave Jouft in provider input; non-admin access remains denied.


### Public waitlist range question (December 21, 2026)

Open `/request-access` anonymously. Confirm Typical value of pieces you’d trade is
present with the five predefined ranges, and selecting a range is required by the
form. The page must load without console errors, and incomplete options must show
retry guidance. In local/sandbox tests, verify the chosen range is saved for admins
without exposing actual listing valuations, and older clients omitting it remain
compatible. Do not submit a production request or trigger admin emails merely to
verify rendering. Verify non-admin listing/share/notification privacy regressions
remain passing; the public ranges allowance is not a general endpoint bypass.
