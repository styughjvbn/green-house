export const pane =
  "relative flex min-h-0 min-w-0 flex-col rounded-lg border border-[#dfe5dc] bg-white";
export const input =
  "h-8 min-w-0 grow rounded border border-[#d9e0d8] bg-white px-2.5 text-xs text-[#233127] outline-none placeholder:text-[#738077] focus-visible:border-[#159447]";
export const toolButton =
  "rounded border border-[#d7ded5] px-2.5 py-1.5 text-xs text-[#435047] hover:bg-[#f6f8f5] focus-visible:outline-2 focus-visible:outline-[#159447] disabled:opacity-50";
export const headCell = "px-2 py-2 text-left font-medium";
export const cell = "px-2 py-1.5 tabular-nums";
export const scrollPane =
  "min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-gutter:stable]";

export const lotCandidateColors = {
  후보: { background: "bg-sky-50", swatchBorder: "border-sky-400" },
  추천: { background: "bg-violet-50", swatchBorder: "border-violet-400" },
};

export type LotCandidateLabel = keyof typeof lotCandidateColors;

export function matchingRowBorders(selected: boolean) {
  return `[&>*]:border-y [&>*:first-child]:border-l [&>*:last-child]:border-r ${selected ? "[&>*]:border-[#159447]" : "[&>*]:[border-color:transparent_transparent_#edf0ec]"}`;
}

export function searchKey(value: string) {
  return value.toLocaleLowerCase("ko-KR").replaceAll(/[#\s]/g, "");
}

export function toggleKey<T>(keys: Set<T>, key: T) {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

export function formatAmount(value: number | null | undefined) {
  return value == null ? "–" : value.toLocaleString("ko-KR");
}
