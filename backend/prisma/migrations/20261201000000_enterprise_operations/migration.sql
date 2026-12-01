-- Enterprise hotel operations: feedback, cashier reconciliation, subscriptions and provider adapters
CREATE TABLE "GuestFeedback" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "guestId" TEXT, "stayId" TEXT, "reservationId" TEXT,
"rating" INTEGER NOT NULL, "category" TEXT NOT NULL DEFAULT 'GENERAL', "title" TEXT, "comment" TEXT,
"status" TEXT NOT NULL DEFAULT 'NEW', "source" TEXT NOT NULL DEFAULT 'IN_HOUSE', "isPublic" BOOLEAN NOT NULL DEFAULT false,
"response" TEXT, "respondedBy" TEXT, "respondedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "GuestFeedback_pkey" PRIMARY KEY ("id"));
CREATE INDEX "GuestFeedback_propertyId_createdAt_idx" ON "GuestFeedback"("propertyId","createdAt");
CREATE INDEX "GuestFeedback_propertyId_status_idx" ON "GuestFeedback"("propertyId","status");
ALTER TABLE "GuestFeedback" ADD CONSTRAINT "GuestFeedback_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuestFeedback" ADD CONSTRAINT "GuestFeedback_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "CashierShift" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "cashierId" TEXT NOT NULL, "shiftNumber" TEXT NOT NULL,
"status" TEXT NOT NULL DEFAULT 'OPEN', "openingFloat" DECIMAL(12,2) NOT NULL, "expectedCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
"countedCash" DECIMAL(12,2), "cashVariance" DECIMAL(12,2), "notes" TEXT, "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"closedAt" TIMESTAMP(3), "closedBy" TEXT, CONSTRAINT "CashierShift_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "CashierShift_propertyId_shiftNumber_key" ON "CashierShift"("propertyId","shiftNumber");
CREATE INDEX "CashierShift_propertyId_cashierId_status_idx" ON "CashierShift"("propertyId","cashierId","status");
ALTER TABLE "CashierShift" ADD CONSTRAINT "CashierShift_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "CashierTransaction" (
"id" TEXT NOT NULL, "shiftId" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "paymentId" TEXT, "type" TEXT NOT NULL,
"method" TEXT NOT NULL, "amount" DECIMAL(12,2) NOT NULL, "reference" TEXT, "notes" TEXT, "createdBy" TEXT NOT NULL,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "CashierTransaction_pkey" PRIMARY KEY ("id"));
CREATE INDEX "CashierTransaction_propertyId_createdAt_idx" ON "CashierTransaction"("propertyId","createdAt");
ALTER TABLE "CashierTransaction" ADD CONSTRAINT "CashierTransaction_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "CashierShift"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "SubscriptionPlan" (
"id" TEXT NOT NULL, "code" TEXT NOT NULL, "name" TEXT NOT NULL, "description" TEXT,
"monthlyPrice" DECIMAL(12,2) NOT NULL, "annualPrice" DECIMAL(12,2) NOT NULL, "currency" TEXT NOT NULL DEFAULT 'USD',
"includedUsers" INTEGER NOT NULL DEFAULT 5, "includedRooms" INTEGER NOT NULL DEFAULT 25, "features" JSONB,
"isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "SubscriptionPlan_code_key" ON "SubscriptionPlan"("code");
CREATE TABLE "PropertySubscription" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "planId" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'TRIAL',
"billingCycle" TEXT NOT NULL DEFAULT 'MONTHLY', "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"currentPeriodStart" TIMESTAMP(3) NOT NULL, "currentPeriodEnd" TIMESTAMP(3) NOT NULL, "trialEndsAt" TIMESTAMP(3),
"cancelledAt" TIMESTAMP(3), "externalCustomerId" TEXT, "externalSubscriptionId" TEXT,
CONSTRAINT "PropertySubscription_pkey" PRIMARY KEY ("id"));
CREATE INDEX "PropertySubscription_propertyId_status_idx" ON "PropertySubscription"("propertyId","status");
ALTER TABLE "PropertySubscription" ADD CONSTRAINT "PropertySubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "PlatformInvoice" (
"id" TEXT NOT NULL, "subscriptionId" TEXT NOT NULL, "invoiceNumber" TEXT NOT NULL, "currency" TEXT NOT NULL,
"subtotal" DECIMAL(12,2) NOT NULL, "tax" DECIMAL(12,2) NOT NULL DEFAULT 0, "total" DECIMAL(12,2) NOT NULL,
"status" TEXT NOT NULL DEFAULT 'DRAFT', "dueAt" TIMESTAMP(3) NOT NULL, "paidAt" TIMESTAMP(3), "providerRef" TEXT,
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "PlatformInvoice_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PlatformInvoice_invoiceNumber_key" ON "PlatformInvoice"("invoiceNumber");
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "PropertySubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "PlatformUsageRecord" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "metric" TEXT NOT NULL, "quantity" DECIMAL(14,2) NOT NULL,
"periodStart" TIMESTAMP(3) NOT NULL, "periodEnd" TIMESTAMP(3) NOT NULL, "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "PlatformUsageRecord_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "PlatformUsageRecord_propertyId_metric_periodStart_periodEnd_key" ON "PlatformUsageRecord"("propertyId","metric","periodStart","periodEnd");
CREATE TABLE "ProviderIntegration" (
"id" TEXT NOT NULL, "propertyId" TEXT, "provider" TEXT NOT NULL, "category" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'DISABLED',
"config" JSONB, "secretRef" TEXT, "lastVerifiedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "ProviderIntegration_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "ProviderIntegration_propertyId_provider_category_key" ON "ProviderIntegration"("propertyId","provider","category");
CREATE TABLE "IntegrationEvent" (
"id" TEXT NOT NULL, "provider" TEXT NOT NULL, "category" TEXT NOT NULL, "externalId" TEXT, "eventType" TEXT NOT NULL,
"status" TEXT NOT NULL DEFAULT 'RECEIVED', "payload" JSONB, "error" TEXT, "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
"processedAt" TIMESTAMP(3), CONSTRAINT "IntegrationEvent_pkey" PRIMARY KEY ("id"));
CREATE INDEX "IntegrationEvent_provider_externalId_idx" ON "IntegrationEvent"("provider","externalId");
CREATE INDEX "IntegrationEvent_category_receivedAt_idx" ON "IntegrationEvent"("category","receivedAt");
CREATE TABLE "OtaReservationLink" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "provider" TEXT NOT NULL, "externalId" TEXT NOT NULL,
"reservationId" TEXT NOT NULL, "externalStatus" TEXT, "lastSyncedAt" TIMESTAMP(3),
"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "OtaReservationLink_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "OtaReservationLink_provider_externalId_key" ON "OtaReservationLink"("provider","externalId");
CREATE INDEX "OtaReservationLink_propertyId_reservationId_idx" ON "OtaReservationLink"("propertyId","reservationId");
CREATE TABLE "MessageDelivery" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "provider" TEXT NOT NULL, "channel" TEXT NOT NULL,
"recipient" TEXT NOT NULL, "template" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'QUEUED',
"providerRef" TEXT, "error" TEXT, "sentAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "MessageDelivery_pkey" PRIMARY KEY ("id"));
CREATE INDEX "MessageDelivery_propertyId_createdAt_idx" ON "MessageDelivery"("propertyId","createdAt");
CREATE TABLE "KeycardCredential" (
"id" TEXT NOT NULL, "propertyId" TEXT NOT NULL, "stayId" TEXT NOT NULL, "provider" TEXT NOT NULL,
"externalCardId" TEXT, "status" TEXT NOT NULL DEFAULT 'ACTIVE', "validFrom" TIMESTAMP(3) NOT NULL,
"validUntil" TIMESTAMP(3) NOT NULL, "revokedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT "KeycardCredential_pkey" PRIMARY KEY ("id"));
CREATE INDEX "KeycardCredential_propertyId_stayId_idx" ON "KeycardCredential"("propertyId","stayId");

CREATE UNIQUE INDEX "CashierShift_one_open_per_cashier" ON "CashierShift"("propertyId", "cashierId") WHERE "status" = 'OPEN';

CREATE UNIQUE INDEX "IntegrationEvent_provider_category_externalId_key" ON "IntegrationEvent"("provider", "category", "externalId");


ALTER TABLE "CashierTransaction" ADD CONSTRAINT "CashierTransaction_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PropertySubscription" ADD CONSTRAINT "PropertySubscription_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlatformUsageRecord" ADD CONSTRAINT "PlatformUsageRecord_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProviderIntegration" ADD CONSTRAINT "ProviderIntegration_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OtaReservationLink" ADD CONSTRAINT "OtaReservationLink_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MessageDelivery" ADD CONSTRAINT "MessageDelivery_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KeycardCredential" ADD CONSTRAINT "KeycardCredential_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "GuestFeedback" ADD CONSTRAINT "GuestFeedback_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "Stay"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GuestFeedback" ADD CONSTRAINT "GuestFeedback_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CashierTransaction" ADD CONSTRAINT "CashierTransaction_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OtaReservationLink" ADD CONSTRAINT "OtaReservationLink_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KeycardCredential" ADD CONSTRAINT "KeycardCredential_stayId_fkey" FOREIGN KEY ("stayId") REFERENCES "Stay"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE TABLE "OtaRoomMapping" (
  "id" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "roomTypeId" TEXT NOT NULL,
  "externalPropertyId" TEXT NOT NULL,
  "externalRoomId" TEXT NOT NULL,
  "externalRatePlanId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "lastSyncedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OtaRoomMapping_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OtaRoomMapping_propertyId_provider_roomTypeId_key" ON "OtaRoomMapping"("propertyId","provider","roomTypeId");
CREATE UNIQUE INDEX "OtaRoomMapping_provider_externalPropertyId_externalRoomId_externalRatePlanId_key" ON "OtaRoomMapping"("provider","externalPropertyId","externalRoomId","externalRatePlanId");
CREATE INDEX "OtaRoomMapping_propertyId_provider_isActive_idx" ON "OtaRoomMapping"("propertyId","provider","isActive");
ALTER TABLE "OtaRoomMapping" ADD CONSTRAINT "OtaRoomMapping_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OtaRoomMapping" ADD CONSTRAINT "OtaRoomMapping_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "RoomType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OtaSyncRun" (
  "id" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "syncType" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "dateFrom" TIMESTAMP(3),
  "dateTo" TIMESTAMP(3),
  "requestCount" INTEGER NOT NULL DEFAULT 0,
  "successCount" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "details" JSONB,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OtaSyncRun_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OtaSyncRun_propertyId_provider_createdAt_idx" ON "OtaSyncRun"("propertyId","provider","createdAt");
ALTER TABLE "OtaSyncRun" ADD CONSTRAINT "OtaSyncRun_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;
