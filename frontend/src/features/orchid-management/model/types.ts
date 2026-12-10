import type { components } from "@/shared/api/generated/openapi";
import type {
  BedZone,
  OrchidManagementBedOrderItem,
  OrchidManagementViewport,
  OrchidGroup,
  OrchidGroupWorkHistory,
  SelectedBedZone,
  SelectedOrchidGroup,
  WorkOperation,
} from "@/entities/farm/types";

export type SelectedHouse = {
  type: "HOUSE";
  houseId: number;
};

export type SelectedPhysicalBed = {
  type: "PHYSICAL_BED";
  physicalBedId: number;
};

export type OrchidSelection =
  | SelectedHouse
  | SelectedPhysicalBed
  | SelectedBedZone
  | SelectedOrchidGroup;

export type OrchidListSelection =
  | SelectedHouse
  | SelectedPhysicalBed
  | SelectedBedZone;

export type MutationMode = "CREATE" | "EDIT" | null;

export type MapCellRangePick = {
  active: boolean;
  completed: boolean;
  excludeOrchidGroupId: number | null;
  targetBedZoneId: number | null;
  startCell: number | null;
  endCell: number | null;
  version: number;
};

export type OrchidFormState = {
  varietyId: string;
  varietyQuery: string;
  genus: string;
  varietyName: string;
  quantity: string;
  potSize: string;
  ageYear: string;
  status: string;
  placementType: string;
  trayCount: string;
  splitPlacementAllowed: boolean;
  startPosition: string;
  endPosition: string;
  memo: string;
};

export type OrchidFormDraft = {
  form: OrchidFormState;
  selectedVariety: {
    id: number;
    genus: string;
    name: string;
    defaultPotSize: string | null;
    active: boolean;
  } | null;
};

export type MutationPayload = {
  bedZoneId?: number;
  varietyId: number;
  quantity: number;
  potSize: string | null;
  ageYear: number | null;
  status: string;
  placementType: string | null;
  trayCount: number | null;
  splitPlacementAllowed: boolean;
  startPosition: number | null;
  endPosition: number | null;
  memo: string | null;
};

export type OrchidGroupBatchUpdateItem = {
  orchidGroupId: number;
  update: MutationPayload;
};

export type WorkOperationCorrectionAdjustment = {
  orchidGroupId: number;
  beforeQuantity: number;
  afterQuantity: number;
  beforeStatus: string;
  afterStatus: string;
};

export type WorkOperationCorrectionItem = NonNullable<
  import("@/shared/api/generated/openapi").components["schemas"]["WorkOperationCorrectionsResponse"]["corrections"]
>[number];

export type WorkOperationCorrections = {
  quantityCorrectionEnabled: import("@/shared/api/generated/openapi").components["schemas"]["WorkOperationCorrectionsResponse"]["quantityCorrectionEnabled"];
  originalOperation: WorkOperation;
  corrections: WorkOperationCorrectionItem[];
  quantityBalances: NonNullable<
    import("@/shared/api/generated/openapi").components["schemas"]["WorkOperationCorrectionsResponse"]["quantityBalances"]
  >;
};

export type OrchidGroupLineageRelationType = NonNullable<
  components["schemas"]["OrchidGroupLineageItemResponse"]["relationType"]
>;

export type OrchidGroupLineageItem = {
  id: number;
  relationType: OrchidGroupLineageRelationType;
  workOperationId: number;
  sourceQuantity: number;
  resultQuantity: number;
  createdAt: string;
  sourceOrchidGroup: OrchidGroup;
  resultOrchidGroup: OrchidGroup;
};

export type OrchidGroupLineage = {
  orchidGroupId: number;
  sources: OrchidGroupLineageItem[];
  results: OrchidGroupLineageItem[];
  transformations: OrchidGroupLineageTransformation[];
};

export type OrchidGroupLineageNode = {
  quantity: number | null;
  orchidGroup: OrchidGroup;
};

export type OrchidGroupLineageTransformation = {
  id: number;
  relationType: OrchidGroupLineageRelationType;
  workOperationId: number;
  totalInputQuantity: number;
  totalResultQuantity: number;
  lossQuantity: number | null;
  increaseQuantity: number | null;
  createdAt: string;
  sources: OrchidGroupLineageNode[];
  results: OrchidGroupLineageNode[];
};

export type WorkRecordSummary = {
  latestRecords: OrchidGroupWorkHistory[];
  latestByType: {
    pesticide: OrchidGroupWorkHistory | null;
    fertilizer: OrchidGroupWorkHistory | null;
    repot: OrchidGroupWorkHistory | null;
  };
};

export type OrchidManagementSearchState = {
  keyword: string;
  status: string;
};

export type WorkHistoryPage = {
  content: OrchidGroupWorkHistory[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export type OrchidGroupCollectionMember = {
  membershipId: number;
  orchidGroupId: number;
  varietyName: string;
  quantity: number;
  status: string;
  potSize: string | null;
  ageYear: number | null;
  houseNumber: number;
  physicalBedNumber: number;
  bedZoneName: string;
  joinedAt: string;
};

export type OrchidGroupCollection = {
  id: number;
  name: string;
  description: string | null;
  purpose: string | null;
  status: NonNullable<
    components["schemas"]["OrchidGroupCollectionResponse"]["status"]
  >;
  orchidGroupCount: number;
  totalQuantity: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  members: OrchidGroupCollectionMember[];
};

export type DerivedOrchidGroup = {
  groupKey: string;
  varietyId: number;
  varietyName: string;
  genus: string | null;
  ageYear: number | null;
  potSizeCode: OrchidGroup["potSizeCode"];
  potSize: string | null;
  orchidGroupCount: number;
  totalQuantity: number;
  locationCount: number;
};

export type OrchidManagementMapProps = {
  initialViewport: OrchidManagementViewport;
  initialBedOrder: OrchidManagementBedOrderItem[];
  initialSelectedOrchidGroupId: number | null;
  initialSelectedPhysicalBedId?: number | null;
  initialSelectedBedZoneId?: number | null;
  initialSearchFilters?: OrchidManagementSearchState;
};

export type OrchidMutationContext = {
  selectedOrchidGroup: OrchidGroup | null;
  selectedBedZone: BedZone | null;
  resolvedZone: BedZone | null;
};
