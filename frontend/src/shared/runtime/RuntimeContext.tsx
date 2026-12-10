"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { RuntimeContext } from "@/shared/api/runtimeContext";
import type { AppEnvironment } from "@/shared/config/appEnvironment";

type ApplicationRuntimeContext = {
  appEnvironment: AppEnvironment;
  imagePreparationConcurrency: number;
  businessContext: RuntimeContext | null;
};

const RuntimeContextValue = createContext<ApplicationRuntimeContext | null>(
  null,
);

export function RuntimeContextProvider({
  appEnvironment,
  imagePreparationConcurrency,
  children,
  value,
}: {
  appEnvironment: AppEnvironment;
  imagePreparationConcurrency: number;
  children: ReactNode;
  value: RuntimeContext | null;
}) {
  return (
    <RuntimeContextValue.Provider
      value={{
        appEnvironment,
        imagePreparationConcurrency,
        businessContext: value,
      }}
    >
      {children}
    </RuntimeContextValue.Provider>
  );
}

export function useRuntimeContext() {
  const value = useContext(RuntimeContextValue);
  if (!value?.businessContext) {
    throw new Error("농장 업무일자 정보를 불러오지 못했습니다.");
  }
  return value.businessContext;
}

/** For chrome such as the header that must still render without a business context. */
export function useOptionalRuntimeContext() {
  return useContext(RuntimeContextValue)?.businessContext ?? null;
}

export function useAppEnvironment() {
  const value = useContext(RuntimeContextValue);
  if (!value) {
    throw new Error("애플리케이션 실행 환경 정보를 불러오지 못했습니다.");
  }
  return value.appEnvironment;
}

export function useImagePreparationConcurrency() {
  const value = useContext(RuntimeContextValue);
  if (!value)
    throw new Error("애플리케이션 실행 환경 정보를 불러오지 못했습니다.");
  return value.imagePreparationConcurrency;
}
