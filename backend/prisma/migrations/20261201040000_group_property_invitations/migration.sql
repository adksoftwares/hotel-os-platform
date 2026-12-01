CREATE TABLE "OrganizationPropertyInvitation" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "invitedByUserId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrganizationPropertyInvitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrganizationPropertyInvitation_tokenHash_key" ON "OrganizationPropertyInvitation"("tokenHash");
CREATE UNIQUE INDEX "OrganizationPropertyInvitation_organizationId_propertyId_key" ON "OrganizationPropertyInvitation"("organizationId", "propertyId");
CREATE INDEX "OrganizationPropertyInvitation_propertyId_expiresAt_acceptedAt_revokedAt_idx"
  ON "OrganizationPropertyInvitation"("propertyId", "expiresAt", "acceptedAt", "revokedAt");
ALTER TABLE "OrganizationPropertyInvitation" ADD CONSTRAINT "OrganizationPropertyInvitation_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
