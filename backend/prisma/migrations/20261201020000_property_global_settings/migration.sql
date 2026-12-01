-- Per-property legal and localization settings for global operations.
ALTER TABLE "Property"
  ADD COLUMN "legalName" TEXT,
  ADD COLUMN "countryCode" TEXT,
  ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'en',
  ADD COLUMN "taxRegistrationNumber" TEXT;
