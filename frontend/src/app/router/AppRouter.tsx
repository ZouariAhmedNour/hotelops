import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";

import LoginPage from "../../features/auth/pages/LoginPage";
import SignupPage from "../../features/auth/pages/SignupPage";

import DashboardPage from "../../features/dashboard/pages/DashboardPage";

import TicketListPage from "../../features/maintenance/pages/TicketListPage";
import TicketCreatePage from "../../features/maintenance/pages/TicketCreatePage";
import TicketDetailPage from "../../features/maintenance/pages/TicketDetailPage";

import HousekeepingPage from "../../features/housekeeping/pages/HousekeepingPage";
import StockCatalogPage from "../../features/stock/pages/StockCatalogPage";
import StockItemDetailPage from "../../features/stock/pages/StockItemDetailPage";
import StockItemFormPage from "../../features/stock/pages/StockItemFormPage";
import StockSuppliersPage from "../../features/stock/pages/StockSuppliersPage";
import StockWarehousesPage from "../../features/stock/pages/StockWarehousesPage";
import StockCategoriesPage from "../../features/stock/pages/StockCategoriesPage";
import FinancePage from "../../features/finance/pages/FinancePage";
import ReportsPage from "../../features/reports/pages/ReportsPage";
import UsersPage from "../../features/users/pages/UsersPage";

import MaintenanceStaffPage from "../../features/maintenance-staff/pages/MaintenanceStaffPage";
import MaintenanceStaffStatsPage from "../../features/maintenance-staff/pages/MaintenanceStaffStatsPage";
import MaintenanceTeamsPage from "../../features/maintenance-staff/pages/MaintenanceTeamsPage";
import MaintenanceSkillsPage from "../../features/maintenance-staff/pages/MaintenanceSkillsPage";
import AgentCreatePage from "../../features/maintenance-staff/pages/AgentCreatePage";
import AgentListPage from "../../features/maintenance-staff/pages/AgentListPage";
import AgentDetailPage from "../../features/maintenance-staff/pages/AgentDetailPage";

import QrCodeManagementPage from "../../features/qr-codes/pages/QrCodeManagementPage";

import { ROUTES } from "../../shared/config/routes";
import { ROLES } from "../../shared/config/roles";

import ProtectedRoute from "./ProtectedRoute";
import RoleGuard from "./RoleGuard";
import AppLayout from "../../shared/components/layout/AppLayout";
import LocationManagementPage from "../../features/locations/pages/LocationManagementPage";
import MaintenanceCertificationsPage from "../../features/maintenance-staff/pages/MaintenanceCertificationsPage";
import AssetManagementPage from "../../features/assets/pages/AssetManagementPage";
import LocationHistoryPage from "../../features/locations/pages/LocationHistoryPage";
import ServicesDashboardPage from "../../features/services/pages/ServicesDashboardPage";
import ServiceCatalogPage from "../../features/services/pages/ServiceCatalogPage";

import StockMovementsPage from "../../features/stock/pages/StockMovementsPage";
import StockReceiptPage from "../../features/stock/pages/StockReceiptPage";
import StockWorkOrdersPage from "../../features/stock/pages/StockWorkOrdersPage";
import StockTicketPartsPage from "../../features/stock/pages/StockTicketPartsPage";
import StockAssetCostsPage from "../../features/stock/pages/StockAssetCostsPage";
import StockToolsPage from "../../features/stock/pages/StockToolsPage";
import StockReplenishmentPage from "../../features/stock/pages/StockReplenishmentPage";
import StockPurchaseOrdersPage from "../../features/stock/pages/StockPurchaseOrdersPage";
import StockPurchaseOrderFormPage from "../../features/stock/pages/StockPurchaseOrderFormPage";
import StockPurchaseOrderDetailPage from "../../features/stock/pages/StockPurchaseOrderDetailPage";
import StockCountsPage from "../../features/stock/pages/StockCountsPage";
import StockCountDetailPage from "../../features/stock/pages/StockCountDetailPage";
import StockCountEntryPage from "../../features/stock/pages/StockCountEntryPage";
import StockMobilePage from "../../features/stock/pages/StockMobilePage";
import StockDashboardPage from "../../features/stock/pages/StockDashboardPage";
import StockReportsPage from "../../features/stock/pages/StockReportsPage";

const AppRouter = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={ROUTES.LOGIN} element={<LoginPage />} />
        <Route path={ROUTES.SIGNUP} element={<SignupPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route
              path="/"
              element={<Navigate to={ROUTES.DASHBOARD} replace />}
            />

            <Route path={ROUTES.DASHBOARD} element={<DashboardPage />} />

            {/* Liste et création : rôles autorisés par le backend (requireManager).
                Avant, un agent voyait le menu mais recevait une erreur 403. */}
            <Route
              element={
                <RoleGuard
                  allowedRoles={[ROLES.ADMIN, ROLES.RECEPTION, ROLES.CHEF_MAINT]}
                />
              }
            >
              <Route path={ROUTES.TICKETS} element={<TicketListPage />} />
              <Route
                path={ROUTES.TICKET_CREATE}
                element={<TicketCreatePage />}
              />
            </Route>

            {/* Fiche d'un ticket : aussi accessible à l'agent (depuis son tableau de bord). */}
            <Route
              element={
                <RoleGuard
                  allowedRoles={[
                    ROLES.ADMIN,
                    ROLES.RECEPTION,
                    ROLES.CHEF_MAINT,
                    ROLES.MAINTENANCE_AGENT,
                  ]}
                />
              }
            >
              <Route
                path={ROUTES.TICKET_DETAIL}
                element={<TicketDetailPage />}
              />
            </Route>

            <Route
              element={
                <RoleGuard
                  allowedRoles={[
                    ROLES.ADMIN,
                    ROLES.RECEPTION,
                    ROLES.HOUSEKEEPING,
                  ]}
                />
              }
            >
              <Route
                path={ROUTES.HOUSEKEEPING}
                element={<HousekeepingPage />}
              />
            </Route>

            {/* Module services : mêmes rôles que STAFF_ROLES côté backend */}
            <Route
              element={
                <RoleGuard allowedRoles={[ROLES.ADMIN, ROLES.RECEPTION]} />
              }
            >
              <Route path={ROUTES.SERVICES} element={<ServicesDashboardPage />} />
              <Route
                path={ROUTES.SERVICES_CATALOG}
                element={<ServiceCatalogPage />}
              />
            </Route>

            <Route
              element={
                <RoleGuard allowedRoles={[ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.MAINTENANCE_AGENT]} />
              }
            >
              <Route path={ROUTES.STOCKS} element={<StockCatalogPage />} />
              <Route path={ROUTES.STOCK_ITEM_DETAIL} element={<StockItemDetailPage />} />
              <Route path={ROUTES.STOCK_WAREHOUSES} element={<StockWarehousesPage />} />
              <Route path={ROUTES.STOCK_MOVEMENTS} element={<StockMovementsPage />} />
              <Route path={ROUTES.STOCK_WORK_ORDERS} element={<StockWorkOrdersPage />} />
              <Route path={ROUTES.STOCK_TICKET_PARTS} element={<StockTicketPartsPage />} />
              <Route path={ROUTES.STOCK_TOOLS} element={<StockToolsPage />} />
              <Route path={ROUTES.STOCK_REPLENISHMENT} element={<StockReplenishmentPage />} />
              <Route path={ROUTES.STOCK_COUNTS} element={<StockCountsPage />} />
              <Route path={ROUTES.STOCK_COUNT_DETAIL} element={<StockCountDetailPage />} />
              <Route path={ROUTES.STOCK_COUNT_ENTRY} element={<StockCountEntryPage />} />
              <Route path={ROUTES.STOCK_MOBILE} element={<StockMobilePage />} />
            </Route>

            <Route
              element={
                <RoleGuard allowedRoles={[ROLES.ADMIN, ROLES.CHEF_MAINT]} />
              }
            >
              <Route path={ROUTES.STOCK_ITEM_CREATE} element={<StockItemFormPage />} />
              <Route path={ROUTES.STOCK_ITEM_EDIT} element={<StockItemFormPage />} />
              <Route path={ROUTES.STOCK_SUPPLIERS} element={<StockSuppliersPage />} />
              <Route path={ROUTES.STOCK_CATEGORIES} element={<StockCategoriesPage />} />
              <Route path={ROUTES.STOCK_RECEIPT} element={<StockReceiptPage />} />
              <Route path={ROUTES.STOCK_ASSET_COSTS} element={<StockAssetCostsPage />} />
              <Route path={ROUTES.STOCK_PURCHASE_ORDERS} element={<StockPurchaseOrdersPage />} />
              <Route path={ROUTES.STOCK_PURCHASE_ORDER_NEW} element={<StockPurchaseOrderFormPage />} />
              <Route path={ROUTES.STOCK_PURCHASE_ORDER_DETAIL} element={<StockPurchaseOrderDetailPage />} />
              <Route path={ROUTES.STOCK_PURCHASE_ORDER_EDIT} element={<StockPurchaseOrderFormPage />} />
              <Route path={ROUTES.STOCK_DASHBOARD} element={<StockDashboardPage />} />
              <Route path={ROUTES.STOCK_REPORTS} element={<StockReportsPage />} />
            </Route>

            <Route
              element={
                <RoleGuard allowedRoles={[ROLES.ADMIN, ROLES.FINANCE]} />
              }
            >
              <Route path={ROUTES.FINANCE} element={<FinancePage />} />
            </Route>

            <Route
              element={
                <RoleGuard
                  allowedRoles={[ROLES.ADMIN, ROLES.CHEF_MAINT, ROLES.FINANCE]}
                />
              }
            >
              <Route path={ROUTES.REPORTS} element={<ReportsPage />} />
            </Route>

            <Route element={<RoleGuard allowedRoles={[ROLES.ADMIN]} />}>
              <Route path={ROUTES.USERS} element={<UsersPage />} />

              <Route
                path={ROUTES.LOCATIONS}
                element={<LocationManagementPage />}
              />

              <Route
                path={ROUTES.LOCATION_HISTORY}
                element={<LocationHistoryPage />}
              />

              <Route path={ROUTES.ASSETS} element={<AssetManagementPage />} />

              <Route
                path={ROUTES.QR_CODES}
                element={<QrCodeManagementPage />}
              />

              <Route
                path={ROUTES.QR_CODES}
                element={<QrCodeManagementPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF}
                element={<MaintenanceStaffPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_STATS}
                element={<MaintenanceStaffStatsPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_TEAMS}
                element={<MaintenanceTeamsPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_SKILLS}
                element={<MaintenanceSkillsPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_CERTIFICATIONS}
                element={<MaintenanceCertificationsPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_AGENT_CREATE}
                element={<AgentCreatePage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_AGENTS}
                element={<AgentListPage />}
              />

              <Route
                path={ROUTES.MAINTENANCE_STAFF_AGENT_DETAIL}
                element={<AgentDetailPage />}
              />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to={ROUTES.DASHBOARD} replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default AppRouter;
