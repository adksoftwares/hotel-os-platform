# ADK Hotel OS — Enterprise Implementation

## Product direction
Preserve existing ADK Hotel OS workflows and evolve the repository into a multi-property hotel operating platform. Keep one platform with role-aware workspaces, shared tenant-scoped services and strict property data boundaries.

## Capabilities to preserve
- Super Admin and property staff accounts
- Rooms, room types, buildings, floors, reservations, stays and guest records
- Front desk, housekeeping and maintenance
- Restaurant POS, menu catalog, kitchen display and orders
- Folios, payments, refunds, inventory, purchasing and stock movements
- Dashboard, notifications, audit logs, AI and integration modules
- Existing Next.js PWA and NestJS/PostgreSQL/Prisma architecture

## Enterprise workstreams
1. Identity: backend-issued JWT only; explicit role/permission matrix; property scope on every query; support/impersonation reason, actor, target, scope, expiry and audit; session revocation and password reset.
2. Property operations: full reservation lifecycle; date-aware room inventory; guest profiles and privacy-aware documents; housekeeping assignment, inspection, readiness and maintenance.
3. Food and beverage: shared catalog; outlets, tables, waiter, order, KOT and kitchen station workflows; recipe-level stock consumption; audited void/discount/comp approvals.
4. Finance and inventory: immutable ledger; folios, deposits, split payments, refunds and cashier close; property-configured tax/currency; purchasing, supplier quotes, receipts, stocktakes and transfers.
5. Reporting: live tenant-scoped KPIs, date filters, exports and permission checks; no fabricated sample values; use property timezone, currency and tax rules.
6. Platform operations: structured logs, trace IDs, readiness, queue monitoring, secret management, restrictive CORS, rate limits, backups and safe offline reconciliation.

## Current implementation
- Tenant-scoped operations analytics and live domain report pages, with report-specific role access and property-timezone business-day boundaries.
- Property-scoped guest profile lookup/create, reservation worklists, date/room amendments, cancellation with audit history, and date-aware room availability.
- Check-in posts room-night charges to a guest folio; stay extensions validate room inventory conflicts and post additional charges; checkout requires the folio to be settled.
- Server-backed property notifications with recipient/broadcast scoping and read-state APIs.
- Modern premium hospitality SaaS presentation layer with responsive navigation, role-aware module visibility, group-aware property switching, shared page headers/panels, and consistent forms/tables.
- Guest feedback records, rating/category capture, management responses and moderation, stored per property.
- Cashier shifts with opening float, cash/card/bank movements, captured-payment posting, duplicate-payment protection, closing count and recorded variance. A partial unique database index prevents two open drawers for one cashier/property.
- SaaS plan catalogue, monthly/annual price and quota metadata, property subscription assignment, platform invoices, usage metering records, scheduled renewal invoice generation with past-due status, and signed provider webhook activation.
- Provider integration registry for payment, OTA, messaging and keycard categories. Credentials are resolved from backend environment secrets and are not stored in the database. Payment intents and signed payment webhooks update guest folios; messaging and keycard operations call the configured generic HTTPS adapter; OTA events are signature-checked, deduplicated and durably recorded.
- Explicit default-deny endpoint role policy: protected controller routes without a declared role policy are rejected. Root/health and signed provider webhook routes are explicitly public. Room and maintenance mutations are tied to the authenticated actor and audit log.
- Database-backed readiness endpoint, production response security headers, restrictive CORS, request throttling, Docker production images/compose topology, daily encrypted PostgreSQL backup runner, retention and deployment/operations runbooks.

## External prerequisites / honest limits
- Provider integrations implement a generic adapter contract, not vendor-certified PayHere/Stripe/Booking.com/Expedia/WhatsApp/door-lock connectors. Each vendor needs its real endpoint contract, account approval, credentials, webhook registration/signature compatibility and sandbox certification. OTA events are recorded for reconciliation; automatic reservation import/rate/inventory sync remains vendor-specific.
- The deployment configuration is committed, but no cloud account, DNS, TLS certificate, hosting environment, production database, secret manager or alert destination was supplied. Production infrastructure has not been provisioned from this repository.
- Backup automation runs in the production Compose stack when deployed. Off-host replication, managed PostgreSQL PITR/WAL retention and restore drills must be configured with the hosting provider.
- Remaining product work includes reservation deposits, waitlists and group bookings; supplier approval/payment terms; a full immutable double-entry accounting ledger and advanced country-specific tax posting; group-level consolidated subscriptions/invoices and pooled entitlements; and NPS/guest-survey campaign automation. Existing property subscriptions remain property-level.

## Verification
Per request, this implementation pass does not run tests or builds. Do not describe this branch as tested, build-verified or production-certified until checks are explicitly authorized and completed.