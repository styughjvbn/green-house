import { resultKey } from "./auctionMatchingQueries";
import { BatchControls } from "./BatchControls";
import type { BatchNavigation } from "./useMatchingBatches";
import { useState, type RefObject } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type {
  MatchingAuctionGroup,
  MatchingConnection,
  MatchingResult,
} from "./auctionMatchingQueries";
import type { RegisterMatchingRow } from "./useConnectionPositions";
import { ConnectionBoundaryOverlay } from "./ConnectionBoundaryOverlay";
import type { ConnectionBoundary } from "./connectionGeometry";
import {
  cell,
  formatAmount,
  headCell,
  input,
  matchingRowBorders,
  pane,
  scrollPane,
  searchKey,
} from "./matchingPaneStyles";

const labels = {
  UNLINKED: "미연결",
  REVIEW_REQUIRED: "판독 검토",
  FAILED: "유찰",
  LINKED: "연결 완료",
  CORRECTION_REQUIRED: "정정 필요",
} satisfies Record<NonNullable<MatchingResult["state"]>, string>;

export function AuctionResultPane({
  groups,
  market,
  selected,
  focusedResultId,
  links,
  viewport,
  boundaries,
  navigation,
  onFocus,
  highlighted,
  onJump,
  onScroll,
  register,
  canSelect,
  onToggle,
}: {
  groups: MatchingAuctionGroup[];
  market: string;
  selected: ReadonlySet<number>;
  focusedResultId?: number;
  links: ReadonlyMap<number, MatchingConnection[]>;
  viewport: RefObject<HTMLDivElement | null>;
  boundaries: ConnectionBoundary[];
  navigation: BatchNavigation;
  onFocus: (id: number, date: string) => void;
  highlighted: ReadonlySet<number>;
  onJump: (boundary: ConnectionBoundary) => void;
  onScroll: () => void;
  register: RegisterMatchingRow;
  canSelect: (result: MatchingResult, date: string) => boolean;
  onToggle: (row: MatchingResult, date: string, key: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [unlinkedOnly, setUnlinkedOnly] = useState(false);
  const [revealedSelection, setRevealedSelection] = useState<number | null>(
    null,
  );
  const { closed, toggleGroup } = navigation;
  const query = searchKey(search);
  const shown = groups.flatMap((group) => {
    const results = (group.results ?? []).filter((row) => {
      if (
        row.resultId != null &&
        row.resultId === revealedSelection &&
        selected.has(row.resultId)
      )
        return true;
      const linked = links.get(row.resultId ?? 0) ?? [];
      return (
        (!unlinkedOnly || linked.length === 0) &&
        searchKey(
          `${row.auctionNumber} ${row.item} ${row.grade ?? ""} ${row.memo ?? ""} ${linked.map((edge) => edge.lotId).join(" ")}`,
        ).includes(query)
      );
    });
    return results.length
      ? [{ ...group, total: group.results?.length ?? 0, results }]
      : [];
  });
  const resultCount = shown.reduce(
    (count, group) => count + group.results.length,
    0,
  );

  return (
    <section
      className={`${pane} col-start-3 row-start-1 max-[720px]:col-start-1 max-[720px]:row-start-2`}
      aria-label="경매 결과 목록"
    >
      <div className="space-y-2 border-b border-[#dfe5dc] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <h3 className="text-sm font-bold">경매 결과 목록</h3>
            <span className="text-xs text-[#5c6960] tabular-nums">
              경매 묶음 {formatAmount(shown.length)}개 · 결과{" "}
              {formatAmount(resultCount)}행
            </span>
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-[#5c6960]">
            <input
              type="checkbox"
              className="accent-[#159447]"
              checked={unlinkedOnly}
              onChange={(event) => {
                setRevealedSelection(null);
                setUnlinkedOnly(event.target.checked);
              }}
            />
            미연결만
          </label>
        </div>
        <input
          type="search"
          value={search}
          onChange={(event) => {
            setRevealedSelection(null);
            setSearch(event.target.value);
          }}
          className={`${input} w-full`}
          aria-label="경매 결과 검색"
          placeholder="경매번호, 품목, 메모 검색"
        />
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
            표시할 경매 결과가 없습니다.
          </p>
        )}
        <table className="w-full min-w-[350px] table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            {[7, 18, 24, 11, 11, 13, 16].map((width, index) => (
              <col key={index} style={{ width: `${width}%` }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#f7f9f6] text-[#4b584f]">
            <tr>
              {[
                "선택",
                "경매번호",
                "품목 / 메모",
                "등급",
                "수량",
                "단가",
                "연결 품목",
              ].map((label) => (
                <th scope="col" key={label} className={headCell}>
                  <span className={label === "선택" ? "sr-only" : undefined}>
                    {label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {shown.map((group) => {
            const groupId = `${group.auctionDate}/${group.round ?? ""}`;
            const expanded = !closed.has(groupId);
            const Icon = expanded ? ChevronDown : ChevronRight;
            return (
              <tbody key={groupId} data-match-group-key={groupId}>
                <tr className="bg-muted" data-match-anchor={`group-${groupId}`}>
                  <th colSpan={7} scope="rowgroup">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => toggleGroup(groupId)}
                      className="flex w-full items-center gap-1.5 px-2 py-2 text-left text-xs"
                    >
                      <Icon size={14} aria-hidden="true" />
                      <strong>{group.auctionDate}</strong>
                      <span className="text-[#5c6960]">
                        {market}
                        {group.round ? ` · 경매 #${group.round}` : ""}
                      </span>
                      <span className="ml-auto whitespace-nowrap text-[#5c6960]">
                        {group.linkedCount ?? 0}/{group.total} 연결
                      </span>
                    </button>
                  </th>
                </tr>
                {group.results.map((row) => {
                  const id = row.resultId;
                  if (id == null) return null;
                  const checked = selected.has(id);
                  const focused = id === focusedResultId;
                  const enabled = canSelect(row, group.auctionDate ?? "");
                  const connected = links.get(id) ?? [];
                  return (
                    <tr
                      key={id}
                      hidden={!expanded}
                      data-match-anchor={`row-${id}`}
                      ref={(node) => {
                        register("result", id, node);
                      }}
                      className={`${matchingRowBorders(checked)} ${checked || highlighted.has(id) ? "bg-[#eaf7eb]" : "hover:bg-[#f0f8ef]"} cursor-pointer`}
                      onClick={() => {
                        onFocus(
                          id,
                          resultKey(group.auctionDate ?? "", group.round),
                        );
                      }}
                    >
                      <td className={`${cell} relative`}>
                        <label
                          className={`before:absolute before:inset-0 ${enabled ? "cursor-pointer" : "cursor-not-allowed"}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            className="relative [cursor:inherit] accent-[#159447]"
                            aria-label={`${row.auctionNumber} 선택`}
                            checked={checked}
                            disabled={!enabled}
                            onChange={() =>
                              onToggle(row, group.auctionDate ?? "", groupId)
                            }
                          />
                        </label>
                      </td>
                      <th
                        scope="row"
                        className={`${cell} text-left font-medium`}
                      >
                        <button
                          type="button"
                          aria-pressed={focused}
                          className="text-left focus-visible:outline-2 focus-visible:outline-[#159447]"
                          onClick={(event) => {
                            event.stopPropagation();
                            onFocus(
                              id,
                              resultKey(group.auctionDate ?? "", group.round),
                            );
                          }}
                        >
                          {row.auctionNumber}
                        </button>
                      </th>
                      <td className={cell}>
                        <span className="block truncate" title={row.item}>
                          {row.item || "미확인"}
                        </span>
                        {row.memo?.trim() && (
                          <span
                            className="block truncate text-[11px] text-[#5c6960]"
                            title={row.memo}
                          >
                            {row.memo}
                          </span>
                        )}
                      </td>
                      <td className={cell}>{row.grade || "–"}</td>
                      <td className={cell}>{formatAmount(row.quantity)}</td>
                      <td className={cell}>{formatAmount(row.unitPrice)}</td>
                      <td
                        className={`${cell} ${connected.length ? "text-[#246b38]" : "text-[#5c6960]"}`}
                      >
                        {connected.length
                          ? connected.map((edge) => (
                              <span
                                key={edge.lotId}
                                className="block whitespace-nowrap"
                                title={`출하 품목 #${edge.lotId} · ${edge.quantity}분`}
                              >
                                #{edge.lotId}
                              </span>
                            ))
                          : labels[row.state ?? "REVIEW_REQUIRED"]}
                        {row.state === "CORRECTION_REQUIRED" &&
                          connected.length > 0 && (
                            <span className="text-[#a64835]">정정 필요</span>
                          )}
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
