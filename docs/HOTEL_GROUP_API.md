# Hotel Group APIs

All endpoints require a valid Hotel OS bearer access token unless stated otherwise. The group APIs derive the current organization from the authenticated active property and re-check active membership on each request. Client-supplied organization IDs are never accepted as proof of authorization.

## Organization onboarding

- `POST /organizations/onboard` — Hotel ADMIN creates an organization for the currently assigned, ungrouped property. Creates the first GROUP_OWNER membership and links that property atomically.
- `GET /organizations/current` — returns the active group, membership and current property.
- `GET /organizations/available` — lists active group memberships and their active properties for the signed-in account.
- `POST /organizations/select` — body `{ "organizationId": "...", "propertyId": "..." }`; verifies active membership, organization status and property ownership before issuing a short-lived scoped access token.

## Membership management

- `POST /organizations/invitations` — group owner/admin invites an email address (existing or new account) with GROUP_ADMIN, GROUP_MANAGER or GROUP_VIEWER role. When Resend and the invitation URL are configured, Hotel OS emails a single-use, seven-day acceptance link. Without email credentials the API returns a one-time manual fallback link/token.
- `GET /organizations/invitations` — list pending invitations.
- `DELETE /organizations/invitations/:invitationId` — revoke a pending invitation.
- `POST /organizations/invitations/register` — public, rate-limited self-service account creation for a new invitee; body `{ "token": "...", "firstName": "...", "lastName": "...", "username": "...", "password": "..." }`. Creates the account and group membership atomically, then returns a scoped session.
- `POST /organizations/invitations/accept` — existing users sign in and submit `{ "token": "..." }`; authenticated email must match the invitation.
- `GET /organizations/members` — list group memberships.
- `PATCH /organizations/members/:membershipId` — update role or active state. Only owner can appoint another GROUP_ADMIN; ownership cannot be changed through this endpoint.
- `DELETE /organizations/members/:membershipId` — remove a non-owner member. Owner transfer and self-leave are separate operations.
- `POST /organizations/transfer-ownership` — body `{ "membershipId": "..." }`; current owner transfers ownership to an active member.

## Adding properties to a group

- `POST /organizations/property-invitations` — owner/admin/manager invites an ungrouped property by its ID. The target property's own ADMIN must approve.
- `GET /organizations/property-invitations` — list pending property invitations.
- `DELETE /organizations/property-invitations/:invitationId` — revoke a pending property invitation.
- `POST /organizations/property-invitations/accept` — body `{ "token": "..." }`; only an ADMIN authenticated for the exact target property can accept. Property linking and membership creation are transactional.

## Hotel switching

- `GET /organizations/properties` — list active properties in the current group.
- `POST /organizations/switch-property` — body `{ "propertyId": "..." }`; verifies that the target is active and belongs to the same group, then issues a two-hour scoped token.
- Group switching and property switching are revalidated by the JWT strategy against current membership and organization status. Revoked/deactivated memberships and suspended groups invalidate switched tokens.
- GROUP_VIEWER sessions are read-only at the global roles guard.

## Group roles

| Role | Intended access |
|---|---|
| GROUP_OWNER | Full group governance and ownership transfer |
| GROUP_ADMIN | Group membership and property administration; cannot appoint another group admin |
| GROUP_MANAGER | Operational group access and property switching |
| GROUP_VIEWER | Read-only group context |

Hotel operational permissions remain separately enforced by the existing property role policies. Group membership does not directly change the user's stored hotel role.

## Important limits

- Group invitation self-registration is supported for new invitees; existing invitees must authenticate with the invited email address. Email delivery depends on the Resend API key, verified sender domain and configured invitation URL.
- Configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` and `INVITATION_ACCEPT_URL` in the backend secret manager. Never commit real provider credentials.
- Existing properties are not automatically assigned to organizations. Each additional property must explicitly approve its group invitation through an ADMIN account on that property.
- Group-level consolidated subscriptions, pooled limits and consolidated invoicing are not included; current subscription billing remains property-level.
