import type { z } from "zod";
import {
  analysisSchema,
  eventSchema,
  evaluationRowsSchema,
  evaluationSchema,
  filingsSchema,
  healthSchema,
  modelsSchema,
  pageSchema,
  pricesSchema,
  questionSchema,
} from "./contracts";
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    let message = `요청에 실패했습니다 (${response.status}).`;
    try {
      const data: unknown = await response.json();
      if (
        data &&
        typeof data === "object" &&
        "detail" in data &&
        typeof data.detail === "string"
      )
        message = data.detail;
    } catch {
      /* Keep HTTP status when a proxy returns HTML. */
    }
    throw new Error(message);
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success)
    throw new Error(
      "API 응답 형식이 화면의 계약과 다릅니다. 서버 버전을 확인하세요.",
    );
  return parsed.data;
}
export type Selection = {
  provider: string;
  model: string;
  mode: "demo" | "live";
};
export const api = {
  health: () => request("/health", healthSchema),
  models: () => request("/models", modelsSchema),
  events: (params: URLSearchParams) => request(`/events?${params}`, pageSchema),
  event: (id: string) =>
    request(`/events/${encodeURIComponent(id)}`, eventSchema),
  prices: (id: string) =>
    request(`/events/${encodeURIComponent(id)}/prices`, pricesSchema),
  filings: (id: string) =>
    request(`/events/${encodeURIComponent(id)}/filings`, filingsSchema),
  analyze: (id: string, mode: "rag" | "baseline", selection: Selection) =>
    request(`/events/${encodeURIComponent(id)}/analyze`, analysisSchema, {
      mode,
      provider: selection.provider,
      model: selection.model,
    }),
  ask: (id: string, question: string, selection: Selection) =>
    request(`/events/${encodeURIComponent(id)}/qa`, questionSchema, {
      question,
      provider: selection.provider,
      model: selection.model,
    }),
  evaluation: () => request("/evaluation/summary", evaluationSchema),
  results: (params: URLSearchParams) =>
    request(`/evaluation/results?${params}`, evaluationRowsSchema),
};
