# Provider integration contract

The platform deliberately does not claim a live vendor connection until credentials, account approval and a vendor-specific adapter have been configured.

## Backend secret naming
For a provider key such as `payhere`, inject:
- `INTEGRATION_PAYHERE_TOKEN`
- `INTEGRATION_PAYHERE_WEBHOOK_SECRET`

Never store raw API keys in `ProviderIntegration.config`. The database stores the provider key, category, HTTPS base URL and a secret reference only.

## Generic HTTPS routes expected by this adapter
- Payment: `POST /v1/payment-intents` with amount, currency, reference, returnUrl and metadata; response should include `id` and `checkoutUrl`.
- Messaging: `POST /v1/messages` with to, channel, template and variables; response should include `id` or `messageId`.
- Keycards: `POST /v1/keycards/issue` with stayId, roomNumber and validity; response should include `cardId` or `id`.
- Keycard revoke: `POST /v1/keycards/revoke` with cardId and stayId.
- Webhooks: send JSON with `x-provider-signature: sha256=<hex HMAC-SHA256>`, calculated over the exact JSON serialization used by this API adapter. Payment events include `eventId`, `type`, and `metadata.paymentId` or `metadata.platformInvoiceId`. OTA events include `id` and `type`.

## Vendor certification still required
These are adapter contracts, not a promise that PayHere, Stripe, Booking.com, Expedia, WhatsApp, a door-lock vendor or any other provider uses these paths or signature formats. Implement a vendor-specific adapter and test it against the vendor sandbox before enabling production. OTA webhook events are durably recorded for reconciliation; automatic reservation mapping is not enabled without a provider-specific mapping contract. Keycard provisioning must be verified against the actual lock system before guests are issued cards.