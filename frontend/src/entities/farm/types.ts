import type { Page } from "@/shared/api/page";

import type { components } from "@/shared/api/generated/openapi";

type ApiSchemas = components["schemas"];

export type { Page } from "@/shared/api/page";

export type BedZoneSide = NonNullable<ApiSchemas["BedZoneResponse"]["side"]>;

export type BedZoneType = NonNullable<
  ApiSchemas["BedZoneResponse"]["zoneType"]
>;

export type PlacementCapacityMode = NonNullable<
  ApiSchemas["BedZoneCapacityRequest"]["capacityMode"]
>;

export type OrchidGroupStatusCategory = NonNullable<
  ApiSchemas["OrchidGroupResponse"]["statusCategory"]
>;

export type OrchidGroup = {
  id: number;
  bedZoneId: number;
  varietyId: number | null;
  varietyColor: string | null;
  genus: string | null;
  varietyName: string;
  quantity: number;
  potSize: string | null;
  potSizeCode: NonNullable<ApiSchemas["OrchidGroupResponse"]["potSizeCode"]>;
  ageYear: number | null;
  status: string;
  statusCategory: OrchidGroupStatusCategory;
  placementType: string | null;
  trayCount: number | null;
  splitPlacementAllowed: boolean;
  startPosition: number | null;
  endPosition: number | null;
  sortOrder: number;
  memo: string | null;
  houseId: number;
  houseNumber: number;
  physicalBedNumber: number;
  bedZoneName: string;
};

export type VarietyOption = {
  id: number;
  genus: string;
  name: string;
  defaultPotSize: string | null;
  active: boolean;
};

export type BedZoneCapacity = {
  id: number | null;
  placementType: string;
  potSize: string | null;
  capacityMode: PlacementCapacityMode;
  capacityValue: number;
  unitSpan: number;
  allowed: boolean;
  memo: string | null;
};

export type BedZonePlacementProfile = {
  bedZoneId: number;
  bedZoneName: string;
  houseNumber: number;
  physicalBedNumber: number;
  positionUnitCount: number | null;
  positionUnitLabel: string | null;
  capacities: BedZoneCapacity[];
};

export type BedZone = {
  id: number;
  physicalBedId: number;
  physicalBedNumber: number;
  houseId: number;
  houseNumber: number;
  name: string;
  side: BedZoneSide;
  zoneType: BedZoneType;
  sortOrder: number;
  active: boolean;
  memo: string | null;
  orchidGroups: OrchidGroup[];
};

export type PhysicalBed = {
  id: number;
  houseId: number;
  houseNumber: number;
  number: number;
  displayOrder: number;
  lengthCm: number | null;
  widthCm: number | null;
  wireCount: number | null;
  supportIntervalCm: number | null;
  positionUnitCount: number | null;
  positionUnitLabel: string | null;
  memo: string | null;
  bedZones: BedZone[];
};

export type House = {
  id: number;
  number: number;
  name: string;
  memo: string | null;
  physicalBeds: PhysicalBed[];
};

export type FarmZoomLevel = "FARM" | "HOUSE" | "PHYSICAL_BED" | "BED_ZONE";

export type OrchidManagementViewMode = "REAL_DIRECTION" | "ROTATED" | "BY_BED";

export type FarmStatusTargetType = NonNullable<
  ApiSchemas["FarmStatusOrchidGroupListResponse"]["targetType"]
>;

export type DashboardSummary = {
  houseCount: number;
  physicalBedCount: number;
  bedZoneCount: number;
  orchidGroupCount: number;
  warningCount: number;
  repotDueCount: number;
  latestWorkDate: string | null;
};

export type HouseStatusSummary = {
  houseId: number;
  houseNumber: number;
  houseName: string;
  orchidGroupCount: number;
  warningCount: number;
  repotDueCount: number;
  latestWorkDate: string | null;
  physicalBeds: PhysicalBed[];
};

export type FarmStatusMapOrchidGroup = {
  orchidGroupId: number;
  houseId: number;
  physicalBedId: number;
  bedZoneId: number;
  startPosition: number | null;
  endPosition: number | null;
  varietyId: number | null;
  varietyColor: string | null;
  varietyName: string;
  quantity: number;
  status: string;
  statusCategory: OrchidGroupStatusCategory;
  ageYear: number | null;
  potSize: string | null;
  sortOrder: number;
};

export type FarmStatusMapData = {
  houses: HouseStatusSummary[];
  orchidGroups: FarmStatusMapOrchidGroup[];
};

export type VisibleBedCount = 2 | 3 | 4;

export type OrchidManagementBedOrderItem = {
  id: number;
  houseId: number;
  houseNumber: number;
  number: number;
};

export type OrchidManagementViewport = {
  startBedId: number | null;
  bedCount: VisibleBedCount;
  beds: PhysicalBed[];
  hasPrevious: boolean;
  hasNext: boolean;
  summary: {
    orchidGroupCount: number;
    totalQuantity: number;
    abnormalCount: number;
    bedZoneCount: number;
  };
};

export type FarmStatusOrchidGroupItem = {
  orchidGroupId: number;
  varietyName: string;
  genus: string | null;
  quantity: number;
  status: string;
  statusCategory: OrchidGroupStatusCategory;
  houseId: number;
  houseNumber: number;
  physicalBedId: number;
  physicalBedNumber: number;
  physicalBedName: string;
  bedZoneId: number;
  bedZoneName: string;
};

export type FarmStatusOrchidGroupList = {
  targetType: FarmStatusTargetType;
  targetId: number;
  targetName: string;
  items: FarmStatusOrchidGroupItem[];
};

export type FarmStatusZoomData = {
  level: Exclude<FarmZoomLevel, "FARM">;
  houseId: number;
  houseNumber: number;
  physicalBeds: PhysicalBed[];
  bedZones: BedZone[];
};

export type SelectedBedZone = {
  type: "BED_ZONE";
  bedZoneId: number;
};

export type SelectedOrchidGroup = {
  type: "ORCHID_GROUP";
  orchidGroupId: number;
};

export type WorkRecordTargetType =
  | "FARM"
  | "HOUSE"
  | "PHYSICAL_BED"
  | "BED_ZONE"
  | "ORCHID_GROUP";

export type WorkTypeTemplate = NonNullable<
  ApiSchemas["WorkTypeResponse"]["template"]
>;

export type WorkType = {
  id: number;
  code: string;
  name: string;
  template: WorkTypeTemplate;
  defaultType: boolean;
  systemType: boolean;
  active: boolean;
  sortOrder: number;
  settingsEditable: boolean;
  registrationModes: WorkRegistrationMode[];
  workflow: WorkTypeWorkflow;
  targetSource: NonNullable<ApiSchemas["WorkTypeResponse"]["targetSource"]>;
};

export type WorkRegistrationMode = NonNullable<
  ApiSchemas["WorkTypeResponse"]["registrationModes"]
>[number];

export type WorkTypeWorkflow = NonNullable<
  ApiSchemas["WorkTypeResponse"]["workflow"]
>;

export type WorkOperationStatus = NonNullable<
  ApiSchemas["WorkOperationResponse"]["status"]
>;

export type WorkTargetExecutionStatus = NonNullable<
  ApiSchemas["WorkOperationTargetResponse"]["executionStatus"]
>;

export type WorkOperationAction = NonNullable<
  ApiSchemas["WorkOperationResponse"]["availableActions"]
>[number];

export type WorkTargetAction = NonNullable<
  ApiSchemas["WorkOperationTargetResponse"]["availableActions"]
>[number];

export type WorkLocationSnapshot = {
  houseId: number;
  houseNumber: number;
  physicalBedId: number;
  physicalBedNumber: number;
  bedZoneId: number;
  bedZoneName: string;
  tempLocation?: string | null;
  pottingDueDate?: string | null;
};

export type WorkOperationTarget = {
  id: number | null;
  targetReferenceType: NonNullable<
    ApiSchemas["WorkOperationTargetResponse"]["targetReferenceType"]
  >;
  orchidGroupId: number | null;
  inboundRecordId: number | null;
  inclusionSource: NonNullable<
    ApiSchemas["WorkOperationTargetResponse"]["inclusionSource"]
  > | null;
  varietyName: string;
  quantitySnapshot: number;
  ageYearSnapshot: number | null;
  potSizeCodeSnapshot: string | null;
  potSizeSnapshot: string | null;
  locationSnapshot: WorkLocationSnapshot;
  processedQuantity: number;
  remainingQuantity: number;
  executionStatus: WorkTargetExecutionStatus;
  startedAt: string | null;
  completedAt: string | null;
  effectAppliedAt: string | null;
  worker: string | null;
  resultDetails: Record<string, unknown> | null;
  resultOrchidGroupIds: number[];
  availableActions: WorkTargetAction[];
};

export type WorkTargetPreview = {
  orchidGroupCount: number;
  totalQuantity: number;
  targets: WorkOperationTarget[];
};

export type WorkOperation = {
  id: number;
  workTypeId: number;
  workTypeCode: string;
  workType: string;
  workTypeTemplate: WorkTypeTemplate;
  workTypeWorkflow: WorkTypeWorkflow;
  title: string;
  status: WorkOperationStatus;
  plannedStartDate: string;
  plannedEndDate: string | null;
  actualStartAt: string | null;
  actualEndAt: string | null;
  sourceScopeType:
    | WorkRecordTargetType
    | "NONE"
    | "DERIVED_GROUP"
    | "USER_COLLECTION"
    | "MANUAL_SELECTION"
    | "INBOUND_RECORD_SELECTION";
  sourceScopeId: number | null;
  sourceConditionSnapshot: Record<string, unknown>;
  targetSnapshotAt: string;
  details: Record<string, unknown> | null;
  worker: string | null;
  memo: string | null;
  parentOperationId: number | null;
  relationType: "MOVEMENT_DISCARD" | null;
  voidedAt: string | null;
  voidReason: string | null;
  voidMutationId: number | null;
  correctionCount: number;
  relationSummary?: WorkOperationRelationSummary;
  progress: {
    total: number;
    pending: number;
    inProgress: number;
    partial: number;
    completed: number;
    skipped: number;
    canceled: number;
    failed: number;
    progressPercent: number;
  };
  targets: WorkOperationTarget[];
  availableActions: WorkOperationAction[];
};

export type WorkOperationSummary = Omit<WorkOperation, "targets">;

export type WorkOperationRelationSummary = {
  originType: NonNullable<
    ApiSchemas["WorkOperationRelationSummaryResponse"]["originType"]
  >;
  inboundRecordIds: number[];
  creationBatchSize: number;
  hasLinkedOperations: boolean;
  linkedOperationCount: number;
};

export type WorkOperationCancellationEligibility = {
  workOperationId: number;
  cancellable: boolean;
  affectedOperations: Array<{
    workOperationId: number;
    title: string;
    workTypeName: string;
    workDate: string;
    primary: boolean;
  }>;
  affectedOrchidGroups: Array<{
    orchidGroupId: number;
    varietyName: string | null;
    quantity: number | null;
    impactType: NonNullable<ApiSchemas["AffectedOrchidGroup"]["impactType"]>;
  }>;
  blockers: Array<{
    code: string;
    message: string;
    count: number;
  }>;
};

export type OrchidGroupWorkHistory = {
  sourceKind: "WORK_OPERATION" | "WORK_OPERATION_EFFECT";
  workOperationId: number;
  workTypeId: number | null;
  workTypeCode: string | null;
  workType: string;
  title: string;
  workDate: string;
  status: string;
  propagated: boolean;
  sourceScopeType:
    | WorkRecordTargetType
    | "NONE"
    | "DERIVED_GROUP"
    | "USER_COLLECTION"
    | "MANUAL_SELECTION";
  sourceScopeId: number | null;
  locationSnapshot: WorkLocationSnapshot | null;
  currentLocation: WorkLocationSnapshot;
  worker: string | null;
  memo: string | null;
  correctable: boolean;
};

export type PartnerType = NonNullable<
  ApiSchemas["BusinessPartnerResponse"]["partnerType"]
>;

export type BusinessPartnerOption = Required<
  ApiSchemas["BusinessPartnerOptionResponse"]
>;
export type BusinessPartnerOptionPage = Page<BusinessPartnerOption>;

export type BusinessPartner = {
  id: number;
  name: string;
  partnerType: PartnerType;
  ownerName: string | null;
  phone: string | null;
  address: string | null;
  memo: string | null;
  active: boolean;
};

export type BusinessPartnerPage = Page<BusinessPartner>;

export type SettlementUnit = NonNullable<
  ApiSchemas["PartnerSettlementSettingsRequest"]["settlementUnit"]
>;
export type SettlementCapabilities = ApiSchemas["SettlementCapabilities"];
export type PaymentDayMode = NonNullable<
  ApiSchemas["PartnerSettlementSettingsRequest"]["paymentDayMode"]
>;
export type PartnerPrintTemplate = NonNullable<
  ApiSchemas["PartnerSettlementSettingsResponse"]["printTemplate"]
>;

export type PartnerSettlementSettings = {
  id: number;
  partnerId: number;
  settlementUnit: SettlementUnit;
  paymentDelayDays: number;
  paymentDayMode: PaymentDayMode;
  autoMatchEnabled: boolean;
  autoSettleEnabled: boolean;
  amountTolerance: number;
  depositorAliases: string[];
  allowPrepayment: boolean;
  creditAutoApplyEnabled: boolean;
  ruleJson: Record<string, unknown> | null;
  memo: string | null;
  printTemplate: PartnerPrintTemplate;
  shipperCode: string | null;
  shipperName: string | null;
  capabilities: SettlementCapabilities;
};

export type SalesSlipItem = {
  varietyId?: ApiSchemas["SalesSlipItemResponse"]["varietyId"];
  auctionLot?: ApiSchemas["SalesSlipItemResponse"]["auctionLot"];
  id: number;
  auctionShipmentLotId: number | null;
  itemName: string;
  genus: string | null;
  spec: string | null;
  unit: number | null;
  boxes: number | null;
  quantity: number;
  unitPrice: number;
  amount: number;
  memo: string | null;
  allocations: SalesSlipItemAllocation[];
};

export type SalesSlipItemAllocation = {
  id: number;
  orchidGroupId: number;
  varietyName: string;
  allocatedQuantity: number;
  availableQuantity: number;
  houseNumber: number;
  physicalBedNumber: number;
  bedZoneName: string;
  creationSnapshot: SalesOrchidGroupSnapshot | null;
  outboundSnapshot: SalesOrchidGroupSnapshot | null;
};

export type SalesOrchidGroupSnapshot = {
  snapshotType: NonNullable<
    ApiSchemas["SalesOrchidGroupSnapshotResponse"]["snapshotType"]
  >;
  captureSource: NonNullable<
    ApiSchemas["SalesOrchidGroupSnapshotResponse"]["captureSource"]
  >;
  capturedAt: string;
  orchidGroupId: number;
  varietyId: number | null;
  varietyName: string;
  genus: string | null;
  ageYear: number | null;
  potSizeCode: string | null;
  potSize: string | null;
  quantity: number;
  reservedQuantity: number;
  status: string;
  allocatedQuantity: number;
  houseId: number;
  houseNumber: number;
  physicalBedId: number;
  physicalBedNumber: number;
  bedZoneId: number;
  bedZoneName: string;
  startPosition: number | null;
  endPosition: number | null;
};

export type SalesOrchidGroupOption = {
  id: number;
  varietyId: number | null;
  varietyName: string;
  genus: string;
  status: string;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  potSize: string | null;
  ageYear: number | null;
  houseNumber: number;
  physicalBedNumber: number;
  bedZoneName: string;
};

export type SalesSlipAction = NonNullable<
  ApiSchemas["SalesSlipResponse"]["availableActions"]
>[number];

export type SalesSlip = {
  id: number;

  saleDate: string;
  salesType: NonNullable<ApiSchemas["SalesSlipResponse"]["salesType"]>;
  auctionShipmentId: number | null;
  auctionMarket: string | null;
  partner: BusinessPartner;
  totalAmount: number;
  expectedPaymentDate: string;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: string;
  salesStatus: string;
  paymentMethod: string | null;
  memo: string | null;
  items: SalesSlipItem[];
  availableActions: SalesSlipAction[];
  financialReviewRequired?: ApiSchemas["SalesSlipResponse"]["financialReviewRequired"];
};

export type SalesSlipListItem = Omit<SalesSlip, "items" | "availableActions">;

export type SalesSlipPage = Page<SalesSlipListItem>;

export type AuctionShipmentOption = {
  id: number;
  shipmentDate: string;
  auctionHouseId: number;
  auctionMarket: string;
  lots: Array<{
    id: number;
    itemName: string;
    varietyName: string;
    shipmentGrade: string | null;
    shippedQuantity: number;
  }>;
};

export type AuctionLotStatus = NonNullable<
  ApiSchemas["AuctionLotResponse"]["currentStatus"]
>;

export type AuctionInspectionStatus = NonNullable<
  ApiSchemas["AuctionResultLineResponse"]["inspectionStatus"]
>;

export type AuctionResultLine = {
  id: number;
  auctionDate: string;
  auctionGrade: string | null;
  quantity: number;
  unitPrice: number;
  amount: number;
  note: string | null;
  inspectionStatus: AuctionInspectionStatus;
} & Pick<
  ApiSchemas["AuctionResultLineResponse"],
  | "inferredFailure"
  | "inferredFailureConfirmedAt"
  | "failureConfirmationAllowed"
  | "failureDismissalAllowed"
>;

export type AuctionAttemptStatus = NonNullable<
  ApiSchemas["AuctionLotResultRequest"]["attemptStatus"]
>;

export type AuctionAttempt = {
  id: number;
  auctionDate: string;
  attemptNo: number;
  attemptStatus: AuctionAttemptStatus;
  failedReason: string | null;
  memo: string | null;
  resultLines: AuctionResultLine[];
};

export type AuctionStatusHistory = {
  id: number;
  previousStatus: AuctionLotStatus | null;
  newStatus: AuctionLotStatus;
  changedAt: string;
  reason: string;
  worker: string | null;
  memo: string | null;
} & Pick<
  ApiSchemas["AuctionStatusHistoryResponse"],
  | "previousSoldQuantity"
  | "newSoldQuantity"
  | "previousWaitingQuantity"
  | "newWaitingQuantity"
  | "previousReturnedQuantity"
  | "newReturnedQuantity"
>;

export type AuctionLot = {
  id: number;
  shipmentDate: string;
  auctionMarket: string;
  itemName: string;
  varietyName: string;
  shipmentGrade: string | null;
  boxes: number | null;
  shippedQuantity: number;
  soldQuantity: number;
  waitingQuantity: number;
  returnedQuantity: number;
  returnConfirmableQuantity: number;
  returnConfirmedDate: string | null;
  currentStatus: AuctionLotStatus;
  latestAuctionDate: string | null;
  failedCount: number;
  totalAmount: number;
  inspectionStatus: AuctionInspectionStatus;
  memo: string | null;
  attempts: AuctionAttempt[];
  statusHistory: AuctionStatusHistory[];
  quantityAdjustmentAllowed: ApiSchemas["AuctionLotResponse"]["quantityAdjustmentAllowed"];
  followUpAttemptId?: ApiSchemas["AuctionLotResponse"]["followUpAttemptId"];
};

export type AuctionLotPage = Page<AuctionLot>;

export type AuctionTrackingSummary = {
  lotCount: number;
  shippedQuantity: number;
  soldQuantity: number;
  waitingQuantity: number;
  returnedQuantity: number;
  reviewRequiredCount: number;
  totalAmount: number;
};

export type AuctionProceeds = Required<ApiSchemas["AuctionProceedsResponse"]>;
export type AuctionProceedsResult = Required<
  ApiSchemas["AuctionProceedsResultReference"]
>;
export type AuctionProceedsPage = Page<AuctionProceeds>;

export type PaymentTargetType = NonNullable<
  ApiSchemas["PartnerPaymentEventResponse"]["targetType"]
>;
export type PartnerPaymentEvent = Required<
  ApiSchemas["PartnerPaymentEventResponse"]
>;
export type PartnerPaymentEventPage = Page<PartnerPaymentEvent>;

export type PartnerBalanceSummary = {
  partnerId: number;
  partnerName: string;
  creditBalance: number;
  unappliedPaymentAmount: number;
  receivableBalance: number;
};
