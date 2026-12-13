# Hotel OS — Global Multi-Tenant SaaS Architecture

## Product boundary

Hotel OS is a software platform operated by ADK Software Solutions. It is not the administration system of one hotel. Independent hotels and hotel groups worldwide subscribe to the same platform while their operational data remains isolated.

## Tenant hierarchy

Hotel OS Platform
- Platform Super Admin
  - Hotel Group / Organization A
    - Hotel / Property A1
    - Hotel / Property A2
    - Hotel / Property A3
  - Independent Hotel / Organization B
    - Hotel / Property B1

- **Platform Super Admin:** platform plans, tenant lifecycle, support governance, usage and platform-wide operations.
- **Organization / Hotel Group:** a legal or operating group that may own multiple properties, including properties in different countries.
- **Organization Membership:** a named user-to-group relationship with a group-level role. Membership is separate from a property's hotel-staff role.
- **Property:** one hotel/resort/hostel with its own rooms, reservations, staff, finance, tax, inventory, outlets and integrations.
- **Property Staff:** users remain restricted to their assigned property unless an explicit organization-level access flow grants a property context.

## Data isolation and migration compatibility

The current operational schema is property-scoped. The global hotel-group foundation adds Organization, OrganizationMembership, and nullable Property.organizationId. Tenant-safe group onboarding, invitations, membership lifecycle, ownership transfer, and property-context switching are implemented through the organization APIs.

- organizationId is nullable to keep existing standalone properties and installations valid.
- Existing property data is not automatically moved into a newly created organization.
- Organization membership does not, by itself, grant cross-property API access. Group switching, membership administration, and organization-scoped authorization must be implemented and reviewed before enabling group-wide access.
- Every business query and mutation must continue to enforce propertyId from the authenticated server-side context. Never trust a client-supplied property or organization ID as authorization.
- Platform support access must remain time-limited, reason-recorded and auditable.

## Global property configuration

Each property must own its operational locale rather than inheriting a server default:

- ISO 3166-1 alpha-2 country code.
- ISO 4217 three-letter currency code; money values must never be summed across currencies without an explicit conversion and valuation timestamp.
- IANA timezone; store timestamps in UTC and render/compute property business dates in the property's timezone.
- Locale and supported language preferences for staff and guest-facing content.
- Country-specific tax configuration and invoice/legal identifiers, maintained as configurable rules rather than hard-coded country assumptions.
- Local date, number, address, phone and measurement formatting.

The property schema now includes countryCode, locale, legalName and taxRegistrationNumber alongside country, currency and timezone. These fields are optional/defaulted for backward compatibility; country code, locale, legal entity and tax configuration completeness should be enforced through the property onboarding workflow before production billing or statutory documents are enabled.

## Global subscription model

The existing subscription records are property-level. This supports independent hotel subscriptions. Group-level commercial plans (one contract covering multiple properties, pooled room/user limits, consolidated invoices and per-property entitlements) require a separate billing design before they are offered. Do not infer group billing from organization membership.

## Regional infrastructure and privacy

- Start with a primary production region selected for latency, operational capability and applicable data-protection obligations.
- Keep tenant identity and authorization independent of infrastructure region so a future regional deployment can route a property to its approved region.
- Do not claim data residency, cross-region failover or regional replication until infrastructure, backups, observability and restore procedures are actually deployed and verified.
- Define retention, deletion, export, data-processing terms and incident procedures for each target market before onboarding paying customers.
- Encrypt data in transit and at rest; keep secrets in a managed secret store; never store provider credentials in tenant-editable JSON configuration.

## Worldwide readiness gates

1. Complete organization onboarding, invitation, membership lifecycle and secure group/property switching.
2. Add country/locale settings and validate property timezone/currency/tax settings.
3. Decide independent-property versus group-level subscriptions and payment-provider coverage.
4. Implement tenant-aware audit, exports, retention and support controls.
5. Complete vendor-approved OTA, messaging and lock integrations per property and region.
6. Deploy staging and production in the selected region, configure custom domains/TLS, managed PostgreSQL, off-site backups and external alerting.
7. Complete security review, migration validation, automated tests, restore drills and a pilot with real hotels before general availability.

## Current implementation status

The group APIs are implemented, but existing properties are not automatically assigned to organizations. Each additional property must approve its group invitation, and group membership does not grant cross-property data access without an explicit signed property context. Group-level consolidated subscriptions, pooled quotas and consolidated invoicing remain unimplemented. This is not a claim of worldwide production readiness.
