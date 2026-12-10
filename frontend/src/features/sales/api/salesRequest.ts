import { requestApi } from "@/shared/api/client";

export async function requestJson<T>(
  path: string,
  init: RequestInit,
  fallbackMessage: string,
): Promise<T> {
  return requestApi<T>(path, init, fallbackMessage);
}
