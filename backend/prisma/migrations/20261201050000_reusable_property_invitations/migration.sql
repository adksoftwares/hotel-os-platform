DROP INDEX IF EXISTS "OrganizationPropertyInvitation_organizationId_propertyId_key";
CREATE INDEX IF NOT EXISTS "OrganizationPropertyInvitation_organizationId_propertyId_createdAt_idx"
  ON "OrganizationPropertyInvitation"("organizationId", "propertyId", "createdAt");
