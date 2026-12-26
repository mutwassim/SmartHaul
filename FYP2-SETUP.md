# SmartHaul FYP2 rollout

The FYP2 email change revises FR-SV-1 and FR-SV-4. Administrator-issued reset tokens have been retired. Mailbox verification is independent from CNIC and vehicle approval. Recovery changes the password without granting new permissions.

## Configure first

1. Enable the Gmail API for the sender's Google Cloud project. Configure OAuth consent for a dedicated sending mailbox and authorize the gmail.send scope with offline access. Use the OAuth client and refresh token from the same authorization. A public API key and Firebase push credentials do not authorize sending.
2. Fill GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN and MAIL_FROM in Backend/.env. MAIL_FROM is the authorized sender address. Keep them out of browser and Flutter bundles. For each environment set a different random EMAIL_CHALLENGE_SECRET of at least 32 bytes. The local development secret has been generated. Code lifetime defaults to ten minutes, with five attempts and sixty seconds between sends.
3. Set CORS_ORIGINS to the exact browser origin. Host the website and API on the same site over HTTPS in production. The cookie is HttpOnly, SameSite=Strict, Secure in production and scoped to /api/v1. Browser requests include credentials and an X-Requested-With header. NEXT_PUBLIC_API_URL must include /api/v1. Use a random JWT_SECRET of at least 32 bytes in production.
4. Verify existing staff and administrators can receive email at their saved addresses and know their current passwords. Existing accounts must prove both at first sign-in. Self-service recovery works for every account. The code goes only to the saved address, and using it also marks that address as verified, so correct any wrong saved address first. Do not use sample seed identities for real users.

## Migrate and verify

Back up the destination first. Stop old writers and deploy the API and clients together. From Backend run npm ci, npx prisma generate and npx prisma migrate deploy against the intended database. The two new migrations add verification challenges and shipment numbering. **The first migration revokes existing sessions.** Restart the server. Restore the matching backup and previous API and clients together if rollout fails.

Use a controlled mailbox to test registration, first login of an existing account, resend and reset. Check wrong codes, expired codes, old-session rejection, email changes and role isolation. A successful recovery request deliberately gives the same response for a missing account. Check server delivery errors if no message arrives. Registration and recovery codes are never returned by the API.

A driver needs CNIC front and back, a driving licence and vehicle registration. Fleet owners need both CNIC sides and business registration. Reviewers must see the latest valid documents. Check the booking route from a payment's history. Route lines require OSRM geometry. Tracking and trip execution remain deferred.

## Development checks

- Backend unit tests use npm test -- tests/unit. Use only a disposable database for integration and SRS tests. Some suites clear whole tables. Set NODE_ENV=test, migrate, run npm run prisma:seed and then npm test -- --coverage --coverageReporters=text-summary. Test-only seed accounts have verified email. The email integration test substitutes only Gmail HTTP delivery.
- From Website run npm ci, npx tsc --noEmit, npx eslint src and npm run build. The build downloads Google Fonts.
- From App run flutter pub get, flutter analyze and flutter test. For Android release set API_BASE_URL through --dart-define with an HTTPS URL and provide App/android/key.properties with storeFile, storePassword, keyAlias and keyPassword. Without a release keystore the release build has no signing identity. Keep signing material outside source control.

## Open QA and release work

- Validate real Gmail delivery, device secure storage and release signing, English and Urdu small screens, maps and live notification delivery. Production storage encryption and operating-system backup policies need infrastructure verification.
- Verify large directories and ledgers under load. The clients currently gather API pages for local search and totals. Queue sorting still happens in the application server. Replace with database-level paging and aggregates before large-scale rollout.
- Keep no-show grace periods, penalties across rebooking and mandatory fleet reservation policy under product review. Current fleet acceptance rechecks the offered vehicle when present. It does not reserve a vehicle for future dispatch.
- Review the dependency advisory reports and deployment recovery process separately. Large controller decomposition, full website browser automation and presentation/SRS document edits remain open. Do not change deferred modules to satisfy a demo.

Provider references include [Gmail sending](https://developers.google.com/workspace/gmail/api/guides/sending) and [OAuth offline authorization](https://developers.google.com/identity/protocols/oauth2/web-server).
