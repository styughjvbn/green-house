import type { components } from "@/shared/api/generated/openapi";
import type {
  BusinessPartner,
  DashboardSummary,
  FarmStatusMapData,
  House,
  PartnerBalanceSummary,
  WorkOperationStatus,
  WorkTypeTemplate,
} from "@/entities/farm/types";
import type { AnalyticsTab } from "@/shared/config/routes";

export type { AnalyticsTab };

export type AnalyticsPageProps = {
  activeTab?: AnalyticsTab;
  businessPartners: BusinessPartner[];
  houses: House[];
  partnerBalances: PartnerBalanceSummary[];
  mapData: FarmStatusMapData;
  partnerAnalytics: PartnerAnalyticsData | null;
  salesAnalytics: SalesAnalyticsData | null;
  salesSlips: AnalyticsSlipSummary[];
  summary: DashboardSummary;
  workAnalytics: WorkAnalyticsData | null;
  dateRange: AnalyticsFilters;
};

export type RankedValue = {
  label: string;
  value: number;
  secondary?: string;
};

export type SalesInsight = {
  tone: "green" | "red" | "orange" | "blue";
  text: string;
  actionLabel?: string;
  actionHref?: string;
};

export type PartnerAnalyticsStat = {
  partnerId: number;
  partnerName: string;
  partnerType: BusinessPartner["partnerType"];
  totalSales: number;
  transactionCount: number;
  unpaidAmount: number;
  paidAmount: number;
  receivableBalance: number;
  creditBalance: number;
  unappliedPaymentAmount: number;
  latestSaleDate: string | null;
};

export type AnalyticsSlipSummary = {
  id: number;

  saleDate: string;
  partnerName: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: string;
  paymentCategory: AnalyticsPaymentCategory | null;
  salesStatus: string;
};

export type AnalyticsPaymentCategory = NonNullable<
  components["schemas"]["AnalyticsSlipSummaryResponse"]["paymentCategory"]
>;

export type SalesAnalyticsData = {
  currentMonthSales: number;
  previousMonthSales: number;
  shippedQuantity: number;
  previousMonthShippedQuantity: number;
  unpaidAmount: number;
  saleableQuantity: number;
  monthlySales: RankedValue[];
  varietySales: RankedValue[];
  varietyInventory: VarietyInventoryStat[];
  partnerSales: RankedValue[];
  paymentBreakdown: RankedValue[];
  recentSlips: AnalyticsSlipSummary[];
  unpaidSlips: AnalyticsSlipSummary[];
  salesInsights: SalesInsight[];
};

export type VarietyInventoryStat = {
  varietyName: string;
  saleableQuantity: number;
  warningGroupCount: number;
};

export type PartnerAnalyticsData = {
  partnerStats: PartnerAnalyticsStat[];
  partnerSales: RankedValue[];
};

export type WorkAnalyticsData = {
  totalCount: number;
  movementCount: number;
  statusCount: number;
  latestWorkDate: string | null;
  workTypeCounts: RankedValue[];
  recentRecords: WorkAnalyticsItem[];
};

export type WorkAnalyticsItem = {
  id: number;
  workDate: string;
  workType: string;
  workTypeTemplate: WorkTypeTemplate;
  title: string;
  sourceScopeType: NonNullable<
    components["schemas"]["WorkAnalyticsItemResponse"]["sourceScopeType"]
  >;
  worker: string | null;
  memo: string | null;
  status: WorkOperationStatus;
};

export type AnalyticsViewModel = {
  currentMonthSales: number;
  previousMonthSales: number;
  shippedQuantity: number;
  previousMonthShippedQuantity: number;
  unpaidAmount: number;
  saleableQuantity: number;
  monthlySales: RankedValue[];
  varietySales: RankedValue[];
  varietyInventory: VarietyInventoryStat[];
  partnerSales: RankedValue[];
  partnerStats: PartnerAnalyticsStat[];
  paymentBreakdown: RankedValue[];
  recentSlips: AnalyticsSlipSummary[];
  salesInsights: SalesInsight[];
  unpaidSlips: AnalyticsSlipSummary[];
};

export type AnalyticsFilters = {
  dateFrom: string;
  dateTo: string;
};
