-- ============================================================
-- Securite + performance
--  1. Role CLIENT : attribue aux inscriptions publiques (app mobile)
--     a la place de RECEPTION (qui donnait des droits staff a tout le monde).
--  2. Index sur les cles etrangeres et filtres frequents. PostgreSQL ne cree
--     PAS d'index automatiquement sur les cles etrangeres : chaque jointure ou
--     filtre (statusId, ticketId, ...) faisait un scan complet de la table.
-- Les noms suivent la convention Prisma ({Table}_{colonnes}_idx) pour que
-- `prisma migrate` ne detecte aucune derive.
-- ============================================================

INSERT INTO "Role" ("name", "code", "description")
VALUES ('Client', 'CLIENT', 'Client de l''hôtel inscrit depuis l''application')
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS "User_roleId_idx" ON "User"("roleId");
CREATE INDEX IF NOT EXISTS "Location_type_isActive_idx" ON "Location"("type", "isActive");
CREATE INDEX IF NOT EXISTS "LocationQrCode_locationId_idx" ON "LocationQrCode"("locationId");
CREATE INDEX IF NOT EXISTS "MaintenanceAgentProfile_teamId_idx" ON "MaintenanceAgentProfile"("teamId");
CREATE INDEX IF NOT EXISTS "MaintenanceAgentProfile_availabilityStatus_idx" ON "MaintenanceAgentProfile"("availabilityStatus");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_statusId_idx" ON "MaintenanceTicket"("statusId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_priorityId_idx" ON "MaintenanceTicket"("priorityId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_locationId_idx" ON "MaintenanceTicket"("locationId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_categoryId_idx" ON "MaintenanceTicket"("categoryId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_reportedByUserId_idx" ON "MaintenanceTicket"("reportedByUserId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_assignedToUserId_statusId_idx" ON "MaintenanceTicket"("assignedToUserId", "statusId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_createdAt_idx" ON "MaintenanceTicket"("createdAt");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_dueAt_idx" ON "MaintenanceTicket"("dueAt");
CREATE INDEX IF NOT EXISTS "MaintenanceTicket_resolvedAt_idx" ON "MaintenanceTicket"("resolvedAt");
CREATE INDEX IF NOT EXISTS "MaintenanceComment_ticketId_createdAt_idx" ON "MaintenanceComment"("ticketId", "createdAt");
CREATE INDEX IF NOT EXISTS "MaintenanceAttachment_ticketId_idx" ON "MaintenanceAttachment"("ticketId");
CREATE INDEX IF NOT EXISTS "MaintenanceAssignment_ticketId_idx" ON "MaintenanceAssignment"("ticketId");
CREATE INDEX IF NOT EXISTS "MaintenanceAssignment_assignedToUserId_idx" ON "MaintenanceAssignment"("assignedToUserId");
CREATE INDEX IF NOT EXISTS "MaintenanceTicketEvent_ticketId_createdAt_idx" ON "MaintenanceTicketEvent"("ticketId", "createdAt");
CREATE INDEX IF NOT EXISTS "MaintenanceInterventionMaterial_ticketId_idx" ON "MaintenanceInterventionMaterial"("ticketId");
CREATE INDEX IF NOT EXISTS "ServiceBooking_domain_bookingDate_idx" ON "ServiceBooking"("domain", "bookingDate");
CREATE INDEX IF NOT EXISTS "ServiceBooking_tableId_bookingDate_idx" ON "ServiceBooking"("tableId", "bookingDate");
CREATE INDEX IF NOT EXISTS "ServiceBooking_therapistId_bookingDate_idx" ON "ServiceBooking"("therapistId", "bookingDate");
CREATE INDEX IF NOT EXISTS "ServiceBooking_itemId_bookingDate_idx" ON "ServiceBooking"("itemId", "bookingDate");
CREATE INDEX IF NOT EXISTS "ServiceOrder_domain_status_createdAt_idx" ON "ServiceOrder"("domain", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "ServiceOrder_createdAt_idx" ON "ServiceOrder"("createdAt");
