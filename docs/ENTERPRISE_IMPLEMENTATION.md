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

## Current implementation slice
Added a tenant-scoped operations analytics endpoint and live report UI for occupancy, arrivals/departures, stays, housekeeping, maintenance, restaurant orders, folio totals and captured payments. Non-Super-Admin users are scoped to their own property. Super Admin must explicitly provide a propertyId.

## Remaining delivery gates
- Endpoint-by-endpoint role authorization and tenant isolation audit.
- Replace all remaining placeholder reports with domain-specific queries and permission checks.
- Add subscription plans, billing lifecycle and platform-level usage metering; these models are not present in the current schema.
- Complete reservation modifications, cancellations, deposits, waitlists, group bookings and guest CRM workflows.
- Finish recipe-level stock deductions, purchase approval workflows, supplier payment terms and stock reconciliation.
- Complete immutable finance ledger, cashier shifts and configurable tax posting/reconciliation.
- Add real OTA, payment, messaging, IoT and keycard adapters only with provider credentials/contracts.
- Deployment runbooks, backups, monitoring and operational documentation.

## Verification
Per request, this implementation pass does not run tests or builds. Do not describe this branch as tested, build-verified or production-certified until checks are explicitly authorized and completed.