import { shipmentKey } from "./auctionMatchingQueries";
import { BatchControls } from "./BatchControls";
import type { BatchNavigation } from "./useMatchingBatches";
import { useEffect, useRef, useState, type RefObject } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { auctionStatusLabel } from "../../../lib/auctionDisplay";
import type { MatchingShipmentGroup } from "./auctionMatchingQueries";
import { ConnectionBoundaryOverlay } from "./ConnectionBoundaryOverlay";
import type { ConnectionBoundary } from "./connectionGeometry";
import type { RegisterMatchingRow } from "./useConnectionPositions";
import {
  cell,
  formatAmount,
  headCell,
  input,
  lotCandidateColors,
  matchingRowBorders,
  pane,
  scrollPane,
  searchKey,
  toolButton,
  type LotCandidateLabel,
} from "./matchingPaneStyles";

export function ShipmentLotPane({
  groups,
  market,
  selectedId,
  pending,
  candidates,
  viewport,
  boundaries,
  navigation,
  highlighted,
  onJump,
  onScroll,
  register,
  onSelect,
}: {
  groups: MatchingShipmentGroup[];
  market: string;
  selectedId: number | null;
  pending: boolean;
  candidates: ReadonlyMap<number, LotCandidateLabel>;
  viewport: RefObject<HTMLDivElement | null>;
  boundaries: ConnectionBoundary[];
  navigation: BatchNavigation;
  highlighted: ReadonlySet<number>;
  onJump: (boundary: ConnectionBoundary) => void;
  onScroll: () => void;
  register: RegisterMatchingRow;
  onSelect: (id: number, date: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [waitingOnly, setWaitingOnly] = useState(false);
  const [revealedSelection, setRevealedSelection] = useState<number | null>(
    null,
  );
  const { closed, toggleGroup } = navigation;
  const requestedScroll = useRef(selectedId);
  const query = searchKey(search);
  const shown = groups.flatMap((group) => {
    const lots = (group.lots ?? []).filter(
      (lot) =>
        (lot.lotId === selectedId && lot.lotId === revealedSelection) ||
        ((!waitingOnly || (lot.waiting ?? 0) > 0) &&
          searchKey(
            `${group.slipId ?? group.shipmentId} ${lot.lotId} ${lot.variety} ${lot.genus} ${lot.grade ?? ""}`,
          ).includes(query)),
    );
    return lots.length ? [{ ...group, lots }] : [];
  });
  const lotCount = shown.reduce((count, group) => count + group.lots.length, 0);
  const slipCount = shown.filter((group) => group.slipId != null).length;
  const withoutSlipCount = shown.length - slipCount;
  const visibleLots = shown.flatMap((group) =>
    closed.has(shipmentKey(group.shipmentDate ?? "", group.shipmentId ?? 0))
      ? []
      : group.lots.map((lot) => ({
          ...lot,
          key: shipmentKey(group.shipmentDate ?? "", group.shipmentId ?? 0),
        })),
  );
  const selectedIndex = visibleLots.findIndex(
    (lot) => lot.lotId === selectedId,
  );
  const selectable = (lot: (typeof visibleLots)[number]) =>
    lot.selectable || (lot.lotId != null && candidates.has(lot.lotId));
  const next =
    visibleLots.slice(selectedIndex + 1).find(selectable) ??
    visibleLots.slice(0, Math.max(0, selectedIndex)).find(selectable);

  useEffect(() => {
    if (selectedId == null || requestedScroll.current !== selectedId) return;
    const container = viewport.current;
    const row = container?.querySelector(`[data-lot-id="${selectedId}"]`);
    if (!container || !row) return;
    const viewportBounds = container.getBoundingClientRect();
    const rowBounds = row.getBoundingClientRect();
    if (
      rowBounds.top < viewportBounds.top + 32 ||
      rowBounds.bottom > viewportBounds.bottom
    )
      container.scrollBy({ top: rowBounds.top - viewportBounds.top - 36 });
    requestedScroll.current = null;
  }, [selectedId, viewport]);

  return (
    <section
      className={`${pane} col-start-1 row-start-1`}
      aria-label="출하 품목 목록"
    >
      <div className="space-y-2 border-b border-[#dfe5dc] p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-bold">출하 품목 목록</h3>
            <span className="text-xs text-[#5c6960] tabular-nums">
              전표 {formatAmount(slipCount)}건 · 품목 {formatAmount(lotCount)}개
              {withoutSlipCount > 0 &&
                ` · 전표 없는 출하 ${formatAmount(withoutSlipCount)}건`}
            </span>
          </div>
          <label className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-[#5c6960]">
            <input
              type="checkbox"
              className="accent-[#159447]"
              checked={waitingOnly}
              onChange={(event) => {
                setRevealedSelection(null);
                setWaitingOnly(event.target.checked);
              }}
            />
            대기만
          </label>
        </div>
        <div className="flex gap-2">
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setRevealedSelection(null);
              setSearch(event.target.value);
            }}
            className={input}
            aria-label="출하 품목 검색"
            placeholder="품목 번호, 전표, 품종 검색"
          />
        </div>
      </div>
      <div
        ref={viewport}
        {...navigation.edgeEvents}
        onScroll={onScroll}
        className={scrollPane}
        tabIndex={0}
      >
        {shown.length === 0 && (
          <p className="p-3 text-xs text-[#68756c]">
            표시할 출하 품목이 없습니다.
          </p>
        )}
        <table className="w-full min-w-[360px] table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            {[12, 26, 11, 11, 11, 11, 18].map((width, index) => (
              <col key={index} style={{ width: `${width}%` }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#f7f9f6] text-[#4b584f]">
            <tr>
              {[
                "번호",
                "품종 / 속",
                "등급",
                "출하",
                "판매",
                "대기",
                "상태",
              ].map((label) => (
                <th scope="col" key={label} className={headCell}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          {shown.map((group) => {
            const groupId = group.shipmentId ?? 0;
            const key = shipmentKey(group.shipmentDate ?? "", groupId);
            const expanded = !closed.has(key);
            const Icon = expanded ? ChevronDown : ChevronRight;
            const selectedGroup = group.lots.some(
              (lot) => lot.lotId === selectedId,
            );
            return (
              <tbody key={groupId} data-match-group-key={key}>
                <tr
                  data-match-anchor={`group-${groupId}`}
                  className={selectedGroup ? "bg-[#eaf7eb]" : "bg-muted"}
                >
                  <th colSpan={7} scope="rowgroup">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggleGroup(key)}
                      className="flex w-full items-center gap-1.5 px-2 py-2 text-left text-xs"
                    >
                      <Icon size={14} aria-hidden="true" />
                      <strong>
                        {group.slipId == null
                          ? `출하 #${groupId}`
                          : `전표 #${group.slipId}`}
                      </strong>
                      <span className="text-[#5c6960]">
                        {group.shipmentDate} · {market}
                      </span>
                      {selectedGroup && (
                        <span className="text-[#246b38]">선택</span>
                      )}
                      <span className="ml-auto whitespace-nowrap text-[#5c6960]">
                        {group.processedCount ?? 0}/
                        {groups.find(
                          (candidate) => candidate.shipmentId === groupId,
                        )?.lots?.length ?? 0}{" "}
                        처리
                      </span>
                    </button>
                  </th>
                </tr>
                {group.lots.map((lot) => {
                  const id = lot.lotId;
                  if (id == null) return null;
                  const selected = id === selectedId;
                  const candidate = candidates.get(id);
                  const background =
                    selected || (!candidate && highlighted.has(id))
                      ? "bg-[#eaf7eb]"
                      : candidate
                        ? lotCandidateColors[candidate].background
                        : "hover:bg-[#f0f8ef]";
                  return (
                    <tr
                      key={id}
                      hidden={!expanded}
                      data-match-anchor={`row-${id}`}
                      ref={(node) => register("lot", id, node)}
                      data-lot-id={id}
                      className={`${matchingRowBorders(selected)} ${background} ${pending ? "" : "cursor-pointer"}`}
                      onClick={() => {
                        if (!pending) onSelect(id, key);
                      }}
                    >
                      <th scope="row" className={`${cell} text-left`}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          aria-label={`출하 품목 #${id} 선택`}
                          aria-description={candidate && `${candidate} 품목`}
                          className="inline-flex items-center gap-1 font-medium text-[#246b38] focus-visible:outline-2 focus-visible:outline-[#159447]"
                          disabled={pending}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(id, key);
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className={`size-2.5 shrink-0 rounded-full border border-[#159447] ${selected ? "bg-[#159447]" : "bg-white"}`}
                          />
                          #{id}
                        </button>
                      </th>
                      <td className={cell}>
                        <span className="block truncate" title={lot.variety}>
                          {lot.variety}
                        </span>
                        <span
                          className="block truncate text-[10px] text-[#738077]"
                          title={lot.genus}
                        >
                          {lot.genus}
                        </span>
                      </td>
                      <td className={cell}>{lot.grade || "–"}</td>
                      <td className={cell}>{formatAmount(lot.shipped)}</td>
                      <td className={cell}>{formatAmount(lot.sold)}</td>
                      <td className={`${cell} font-semibold`}>
                        {formatAmount(lot.waiting)}
                      </td>
                      <td
                        className={`${cell} ${lot.waiting === 0 ? "text-[#246b38]" : "text-[#435047]"}`}
                      >
                        {auctionStatusLabel(lot.status ?? "")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
        </table>
      </div>
      <BatchControls navigation={navigation} />
      <ConnectionBoundaryOverlay
        boundaries={boundaries}
        onJump={(boundary) => {
          if (boundary.source === "selection")
            setRevealedSelection(boundary.targetId);
          onJump(boundary);
        }}
      />
    </section>
  );
}
