# Hotel OS external provider onboarding

This document separates code readiness from approvals and account credentials. Do not mark a channel LIVE until its vendor has granted production access and the matching adapter has passed the vendor's certification and property-level connection checks.

## Booking.com Connectivity

1. Booking.com currently states that it is pausing integrations with new connectivity providers until further notice. If ADK is not already an approved Connectivity Partner, request confirmation from Booking.com before investing in a production direct connector.
2. Individual properties cannot request a direct Connectivity API connection as a standalone property. They connect through a channel manager; the property owner must use the Booking.com Extranet channel-manager connection flow.
3. An approved provider needs a Connectivity Portal account, machine account, the required connection types and per-property approval. Use separate test and production machine accounts and token-based authentication.
4. Reservations, rates/availability, messaging, reviews and other capabilities are separately permissioned. Reservation APIs have PCI/PII and certification requirements. Do not enable these endpoints before certification.
5. Once approval exists, supply the approved machine-account configuration through the secret manager and map Booking.com property, room and rate-plan IDs in Hotel OS. The current OTA mapping UI can store these mappings and calculate a 90-day availability preflight. It does not send live Booking.com inventory updates yet.

Official resources:
- https://connect.booking.com/
- https://developers.booking.com/connectivity/docs
- https://developers.booking.com/connectivity/docs/authentication
- https://developers.booking.com/connectivity/docs/going_live

## Expedia Group Connectivity

1. Contact Expedia Group Connectivity / your Connectivity Manager and request partner access for the Hotel OS PMS/channel connectivity use case.
2. Obtain written API access, a test property, partner credentials, permitted lodging API products and the reservation notification/retrieval capability. Availability & Rates cannot be implemented alone; Expedia documents it as dependent on reservation management capability.
3. Complete Expedia's required certification and property onboarding before production use. Do not assume that a hotel property account alone grants connectivity-provider API access.
4. Add the approved account and room/rate-plan mappings. The current OTA mapping UI stores mappings and prepares availability previews; Expedia-specific production API calls are not enabled until the partner contract, exact API version, auth profile and certification are known.

Official resources:
- https://connectivityportal.expediagroup.com/documentation/expedia
- https://connectivityportal.expediagroup.com/documentation/expedia/avail_and_rate_apis/avail_rates/introduction
- https://developers.expediagroup.com/supply/lodging/license

## WhatsApp Cloud API

1. Create/verify the Meta Business Portfolio and WhatsApp Business Account. Add and verify the business phone number.
2. Create a Meta developer app, add WhatsApp, complete required business verification and request the permissions needed for the intended production use.
3. Create a long-lived/system-user access token with the appropriate WhatsApp permissions. Keep it in the backend secret manager; never paste it into the UI or commit it.
4. Configure provider key `whatsapp-cloud`, category `MESSAGING`, base URL `https://graph.facebook.com`, and the WhatsApp Phone Number ID as the account ID.
5. Set `INTEGRATION_WHATSAPP_CLOUD_TOKEN`, `INTEGRATION_WHATSAPP_APP_SECRET`, and `INTEGRATION_WHATSAPP_VERIFY_TOKEN` in the backend secret store. Activate the connection only after the token exists.
6. Register webhook URL `https://api.<your-domain>/integrations/whatsapp/webhook` for the messages field. Use the same verify token and app secret in the Meta app configuration. Subscribe to delivery status events.
7. Create and get approval for WhatsApp message templates in the correct languages. The Hotel OS sender currently sends approved template messages and reconciles sent/delivered/read/failed callbacks. Free-form session messaging, inbound conversational inbox and media handling are not implemented in this pass.

Official resource:
- https://developers.facebook.com/docs/whatsapp/cloud-api/

## Keycard / door-lock provider

A vendor and hardware model must be identified before a real integration can be written. Protocols differ substantially between cloud-managed locks, on-premise encoders, PMS middleware and proprietary SDKs. Obtain:
- Vendor and exact encoder/lock model and firmware
- API/SDK documentation and supported auth method
- Test tenant / sandbox credentials and webhook specification
- Whether issuance/revocation is performed via cloud API, local LAN gateway, USB encoder or vendor desktop agent

The generic HTTPS keycard adapter is only a contract placeholder. Do not issue a card using a made-up endpoint or assume that a generic cloud endpoint can control a physical lock.

## Production hosting, domain, TLS, database and monitoring

The repository contains Docker Compose deployment, Nginx TLS reverse-proxy configuration, database readiness, encrypted backup with optional S3 upload, and optional Prometheus/Grafana/Blackbox monitoring.

Before deployment, choose a hosting account/region and provide:
- A domain you own and access to its DNS zone (or confirmation that a new domain should be purchased)
- Hosting provider account / project access
- Production database decision: managed PostgreSQL with automated backups/PITR is preferred; otherwise use a private persistent volume
- Secret manager access for database, JWT, WhatsApp, OTA, keycard and backup credentials
- An off-host backup bucket and least-privilege upload identity
- Monitoring alert destination (email, Slack, Teams, PagerDuty or webhook) and recipient

Never send passwords, private keys, API tokens or backup encryption keys in chat. Connect the hosting provider or enter secrets directly in its secret manager. DNS and TLS must be provisioned against the actual domain; example hostnames in the Nginx template are placeholders.
