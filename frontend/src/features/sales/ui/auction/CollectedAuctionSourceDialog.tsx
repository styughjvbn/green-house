"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { Button } from "@/shared/ui/primitives/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/primitives/dialog";
import { SalesSlipPhotoViewer } from "../slips/SalesSlipPhotoViewer";
import {
  gradeLabel,
  label,
  memoLabel,
  rowKey,
  type Result,
} from "./collectedAuctionDisplay";

type SourcePage = components["schemas"]["FaxOriginalPage"];

export function CollectedAuctionSourceDialog({
  documents,
  selected,
}: {
  documents: ReadonlyMap<string, Result[]>;
  selected?: Result;
}) {
  const initialDocument = selected?.documentId ?? selected?.originalPath;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={documents.size === 0}
        >
          원본 결과지
        </Button>
      </DialogTrigger>
      <DialogContent className="border-border bg-card flex max-h-[92dvh] max-w-3xl flex-col gap-3 rounded-lg border p-4">
        <DialogTitle className="pr-10 font-semibold">원본 결과지</DialogTitle>
        <DialogDescription className="sr-only">
          팩스 원본 사진을 보고 페이지를 이동할 수 있습니다.
        </DialogDescription>
        <SourceViewer
          key={selected ? rowKey(selected) : initialDocument}
          documents={documents}
          selected={selected}
          initialDocument={initialDocument}
        />
      </DialogContent>
    </Dialog>
  );
}

function SourceViewer({
  documents,
  selected,
  initialDocument,
}: {
  documents: ReadonlyMap<string, Result[]>;
  selected?: Result;
  initialDocument?: string;
}) {
  const [documentId, setDocumentId] = useState(initialDocument);
  const [selectedPage, setSelectedPage] = useState<number>();
  const currentDocument =
    documentId && documents.has(documentId)
      ? documentId
      : documents.keys().next().value;
  const sourceRows = (currentDocument && documents.get(currentDocument)) || [];
  const reference =
    sourceRows.find((row) => row === selected && row.resultId != null) ??
    sourceRows.find((row) => row.resultId != null);
  const selectedSource = sourceRows.find((row) => row === selected);
  const page =
    selectedPage ?? selectedSource?.pageNumber ?? reference?.pageNumber ?? 1;
  const image = useQuery({
    queryKey: ["sales", "fax-original-page", reference?.resultId, page],
    enabled: reference != null,
    queryFn: ({ signal }) =>
      requestApi<SourcePage>(
        `/auction-results/${reference?.resultId}/source-image?page=${page}`,
        { signal },
        "팩스 원본 사진을 불러오지 못했습니다.",
      ),
    retry: false,
    gcTime: 0,
  });

  return (
    <>
      {documents.size > 1 && (
        <label className="flex items-center gap-2 pr-10 text-sm">
          결과지
          <select
            value={currentDocument}
            className="border-input min-w-0 rounded-md border px-2 py-1"
            onChange={(event) => {
              setDocumentId(event.target.value);
              setSelectedPage(undefined);
            }}
          >
            {[...documents].map(([id, rows]) => (
              <option key={id} value={id}>
                {rows[0]?.originalPath ?? id}
              </option>
            ))}
          </select>
        </label>
      )}
      {sourceRows[0] && (
        <p className="text-muted-foreground text-xs break-all">
          {sourceRows[0].originalPath ?? currentDocument}
        </p>
      )}
      {reference && (
        <div className="flex shrink-0 items-center justify-center gap-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={image.isPending || page <= 1}
            onClick={() => setSelectedPage(page - 1)}
          >
            이전 페이지
          </Button>
          <span aria-live="polite">
            {page}쪽
            {image.data?.pageCount != null && ` / ${image.data.pageCount}쪽`}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={page >= (image.data?.pageCount ?? page)}
            onClick={() => setSelectedPage(page + 1)}
          >
            다음 페이지
          </Button>
        </div>
      )}
      <div className="min-h-0 space-y-3 overflow-auto">
        {!reference ? (
          <p className="text-muted-foreground py-2 text-sm">
            이 결과지에 연결된 팩스 사진이 없습니다.
          </p>
        ) : image.isPending ? (
          <p role="status" className="text-muted-foreground py-2 text-sm">
            원본 사진을 불러오는 중입니다.
          </p>
        ) : image.isError ? (
          <p role="alert" className="text-destructive py-2 text-sm">
            {image.error.message}
          </p>
        ) : (
          image.data?.contentBase64 && (
            <SalesSlipPhotoViewer
              key={`${currentDocument}/${page}`}
              alt={`팩스 원본 ${page}쪽`}
              title="팩스 원본"
              src={`data:image/png;base64,${image.data.contentBase64}`}
              width={image.data.width}
              height={image.data.height}
              className="max-h-[65dvh] w-full object-contain"
            />
          )
        )}
        {sourceRows.length > 0 && (
          <details
            className="border-border rounded-md border text-xs"
            open={!reference || image.isError}
          >
            <summary className="bg-muted cursor-pointer px-3 py-2 font-semibold">
              OCR 원문
            </summary>
            <ul className="divide-border divide-y">
              {sourceRows.map((row) => (
                <li key={rowKey(row)} className="space-y-0.5 px-3 py-2">
                  <p className="font-medium">
                    {label(row.auctionNumber)} · {row.pageNumber}쪽{" "}
                    {row.rowNumber}행 · OCR v{row.version}
                  </p>
                  <p className="text-muted-foreground break-words">
                    {label(row.itemName)} · 등급 {gradeLabel(row)} · 메모{" "}
                    {memoLabel(row)}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </>
  );
}
