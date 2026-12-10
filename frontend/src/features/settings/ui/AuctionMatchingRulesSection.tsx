"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { requestApi } from "@/shared/api/client";
import type { components } from "@/shared/api/generated/openapi";
import { Input } from "@/shared/ui/primitives/input";
import { Textarea } from "@/shared/ui/primitives/textarea";

type Rules = components["schemas"]["AuctionMatchingRules"];
type Update = components["schemas"]["UpdateRules"];
type Market = NonNullable<Update["markets"]>[number];
type GradeField = NonNullable<Market["gradeOrder"]>[number];

const queryKey = ["settings", "auction-matching-rules"];
const endpoint = "/auction-matching-rules";
const labels: Record<GradeField, string> = {
  VARIETY_SUFFIX: "품종 코드",
  QUALITY: "품질",
  GRADE: "등급",
  MEMO: "메모",
};

function lines(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function aliases(text: string) {
  const parsed: Record<string, string> = Object.create(null);
  for (const line of lines(text)) {
    const [source, target, extra] = line.split("→").map((part) => part.trim());
    if (
      !source ||
      !target ||
      extra !== undefined ||
      Object.hasOwn(parsed, source)
    ) {
      throw new Error(`별칭을 확인해 주세요. ${line}`);
    }
    parsed[source] = target;
  }
  return parsed;
}

function memoAliases(text: string) {
  return lines(text).map((line) => {
    const [market, genus, source, target, extra] = line
      .split("|")
      .map((part) => part.trim());
    if (!market || !source || target === undefined || extra !== undefined) {
      throw new Error(`메모 별칭을 확인해 주세요. ${line}`);
    }
    return {
      market,
      genus: genus || undefined,
      source,
      varieties: target
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean),
    };
  });
}

function RulesForm({ rules }: { rules: Rules }) {
  const client = useQueryClient();
  const [message, setMessage] = useState("");
  const save = useMutation({
    mutationFn: (payload: Update) =>
      requestApi<Rules>(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      client.setQueryData(queryKey, updated);
      void client.invalidateQueries({
        queryKey: ["sales", "collected-auction-match-preview"],
      });
      void client.invalidateQueries({
        queryKey: ["sales", "collected-auction-review"],
      });
    },
  });
  const form = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      const markets = (rules.markets ?? []).map((market, index) => {
        const gradeOrder = String(fields.get(`grades-${index}`))
          .split(",")
          .map((value) => {
            const field = (Object.keys(labels) as GradeField[]).find(
              (key) => labels[key] === value.trim(),
            );
            if (!field)
              throw new Error(`규격 열 이름을 확인해 주세요. ${value}`);
            return field;
          });
        return {
          market: market.market ?? "",
          inheritMemo: fields.has(`inherit-${index}`),
          readMemoVariety: fields.has(`read-${index}`),
          gradeOrder,
          ignoredPrintedGrades: String(fields.get(`ignore-${index}`))
            .split(",")
            .map((grade) => grade.trim())
            .filter(Boolean),
        };
      });
      setMessage("");
      save.mutate({
        version: rules.version ?? 0,
        varietyAliases: aliases(String(fields.get("varieties"))),
        genusAliases: aliases(String(fields.get("genera"))),
        memoAliases: memoAliases(String(fields.get("memos"))),
        markets,
        printedNamesAllowMemo: lines(String(fields.get("printed"))),
        maxRounds: Number(fields.get("rounds")),
      });
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "입력값을 확인해 주세요.",
      );
    }
  };

  return (
    <form className="mt-4 space-y-4" onSubmit={form}>
      <fieldset disabled={save.isPending} className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          {[
            {
              name: "varieties",
              label: "품종 별칭",
              rules: rules.varietyAliases,
            },
            { name: "genera", label: "속 별칭", rules: rules.genusAliases },
          ].map((field) => (
            <label key={field.name} className="block space-y-1 text-sm">
              <span className="font-medium">{field.label}</span>
              <span className="block text-[#5c6a60]">
                한 줄에 별칭 → 정식 명칭
              </span>
              <Textarea
                className="min-h-0 p-2"
                rows={4}
                name={field.name}
                defaultValue={Object.entries(field.rules ?? {})
                  .map(([source, target]) => `${source} → ${target}`)
                  .join("\n")}
              />
            </label>
          ))}
        </div>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">메모 별칭</span>
          <span className="block text-[#5c6a60]">
            한 줄에 경매장 | 속(선택) | 메모 원문 | 품종명. 품종이 여러 개면
            쉼표로 구분합니다.
          </span>
          <Textarea
            className="min-h-0 p-2"
            rows={5}
            name="memos"
            defaultValue={(rules.memoAliases ?? [])
              .map(
                (alias) =>
                  `${alias.market} | ${alias.genus ?? ""} | ${alias.source} | ${(alias.varieties ?? []).join(", ")}`,
              )
              .join("\n")}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">메모를 함께 확인할 인쇄 품종명</span>
          <span className="block text-[#5c6a60]">한 줄에 품종명 하나</span>
          <Textarea
            className="min-h-0 p-2"
            rows={4}
            name="printed"
            defaultValue={(rules.printedNamesAllowMemo ?? []).join("\n")}
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span className="font-medium">경매 회차 상한</span>
          <span className="block text-[#5c6a60]">
            모든 경매장의 매칭 후보와 유찰 추정에 함께 적용합니다.
          </span>
          <Input
            className="p-2"
            type="number"
            min={1}
            max={30}
            name="rounds"
            defaultValue={rules.maxRounds}
            required
          />
        </label>
        <div className="grid gap-4 lg:grid-cols-2">
          {rules.markets?.map((market, index) => (
            <fieldset
              key={market.market}
              className="space-y-2 rounded border border-input p-3 text-sm"
            >
              <legend className="px-1 font-medium">{market.market}</legend>
              <label className="block">
                <input
                  type="checkbox"
                  name={`inherit-${index}`}
                  defaultChecked={market.inheritMemo}
                />{" "}
                빈 메모 승계
              </label>
              <label className="block">
                <input
                  type="checkbox"
                  name={`read-${index}`}
                  defaultChecked={market.readMemoVariety}
                />{" "}
                메모에서 품종 찾기
              </label>
              <label className="block">
                규격 열 우선순위
                <Input
                  className="p-2"
                  name={`grades-${index}`}
                  defaultValue={market.gradeOrder
                    ?.map((field) => labels[field])
                    .join(", ")}
                  required
                />
              </label>
              <label className="block">
                비교에서 제외할 인쇄 등급
                <Input
                  className="p-2"
                  name={`ignore-${index}`}
                  defaultValue={market.ignoredPrintedGrades?.join(", ")}
                />
              </label>
            </fieldset>
          ))}
        </div>
        <button
          type="submit"
          className="rounded bg-primary px-4 py-2 text-sm font-medium text-white"
        >
          규칙 저장
        </button>
      </fieldset>
      {(message || save.error) && (
        <p role="alert" className="text-sm text-red-700">
          {message || save.error?.message}
        </p>
      )}
    </form>
  );
}

export function AuctionMatchingRulesSection() {
  const rules = useQuery({
    queryKey,
    retry: false,
    queryFn: ({ signal }) => requestApi<Rules>(endpoint, { signal }),
  });
  return (
    <section className="rounded-md border border-[#d7ddd4] bg-white p-5 shadow-sm">
      <h2 className="text-xl font-semibold">경매 자동 매칭 규칙</h2>
      {rules.isPending && <p role="status">규칙을 불러오고 있습니다.</p>}
      {rules.error && (
        <p role="alert" className="text-sm text-[#5c6a60]">
          {rules.error.message}
        </p>
      )}
      {rules.data && (
        <>
          <p className="mt-1 text-sm text-[#5c6a60]">
            현재 버전 {rules.data.version} · 저장한 규칙은 다음 미확정 결과
            계산부터 적용됩니다.
          </p>
          <RulesForm key={rules.data.version} rules={rules.data} />
        </>
      )}
    </section>
  );
}
