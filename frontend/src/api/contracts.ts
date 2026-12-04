import { z } from "zod";
const nullableNumber = z.number().finite().nullable();
export const eventSchema = z.object({
  id: z.string(),
  ticker: z.string(),
  date: z.string(),
  event_status: z.string(),
  quarter: z.string().nullable().optional(),
  holding_weight: nullableNumber,
  contribution: nullableNumber,
  contrib_bp: nullableNumber,
  ret: nullableNumber,
  mkt_ret: nullableNumber,
  abn_ret: nullableNumber,
});
export type FinancialEvent = z.infer<typeof eventSchema>;
export const pageSchema = z.object({
  items: z.array(eventSchema),
  total: z.number(),
  tickers: z.array(z.string()),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  source: z.string(),
  dataset_start_date: z.string().nullable().optional(),
  dataset_end_date: z.string().nullable().optional(),
  selection_rules: z.array(z.string()).optional(),
});
const priceSchema = z.object({ date: z.string(), value: nullableNumber });
export type PricePoint = z.infer<typeof priceSchema>;
export const pricesSchema = z.object({
  stock: z.array(priceSchema),
  market: z.array(priceSchema),
  event_date: z.string(),
  source: z.string(),
});
export const evidenceSchema = z.object({
  chunk_id: z.string(),
  doc_id: z.string(),
  document_key: z.string(),
  section_title: z.string(),
  excerpt: z.string(),
  source_url: z.string().nullable(),
  score: nullableNumber,
  cited: z.boolean(),
  filing_type: z.string().nullable().optional(),
  accepted_at: z.string().nullable().optional(),
  title: z.string().nullable().optional(),
});
export type Evidence = z.infer<typeof evidenceSchema>;
const filingSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().nullable(),
});
const integrityMetadata = {
  candidate_integrity: z
    .object({
      status: z.string(),
      eligible_doc_ids: z.array(z.string()),
      candidate_count: z.number(),
      issues: z.array(
        z.object({
          doc_id: z.string().nullable(),
          reason: z.string(),
          accepted_at: z.string().nullable().optional(),
        }),
      ),
      window_start: z.string(),
      window_end_exclusive: z.string(),
    })
    .nullable()
    .optional(),
  temporal_context: z
    .object({
      contract_version: z.string(),
      timezone: z.string(),
      analysis_as_of: z.string(),
      analysis_basis: z.string(),
      window_start: z.string(),
      window_end_exclusive: z.string(),
      analysis_price_start: z.string().nullable(),
      analysis_price_end: z.string().nullable(),
      analysis_price_count: z.number(),
      chart_price_count: z.number(),
      post_event_price_count: z.number(),
      limitation: z.string(),
    })
    .nullable()
    .optional(),
  holding_context: z
    .object({
      status: z.string(),
      period: z.string().nullable().optional(),
      filed: z.string().nullable().optional(),
      accession: z.string().nullable().optional(),
      accepted_at: z.string().nullable().optional(),
      source_url: z.string().nullable().optional(),
      weight_basis: z.string().optional(),
    })
    .nullable()
    .optional(),
  evidence_reason: z.string().nullable().optional(),
};
export const filingsSchema = z.object({
  ...integrityMetadata,
  items: z.array(filingSchema),
  window_start: z.string(),
  window_end_exclusive: z.string(),
  timezone: z.string(),
  candidate_restricted: z.boolean(),
  questions: z.array(z.string()),
});
export const modelsSchema = z.object({
  mode: z.enum(["demo", "live"]),
  providers: z.array(
    z.object({
      provider: z.string(),
      models: z.array(z.string()),
      configured: z.boolean(),
    }),
  ),
  embedding: z.string().nullable(),
  notice: z.string(),
});
const metadata = {
  ...integrityMetadata,
  execution_mode: z.enum(["demo", "live"]),
  source: z.string(),
  provider: z.string(),
  requested_model: z.string(),
  elapsed_seconds: z.number(),
  validation_status: z.enum([
    "pass",
    "fail",
    "insufficient",
    "no_numbers",
    "unavailable",
  ]),
  model: z.string().nullable(),
  number_check: z.object({ total: z.number(), matched: z.number() }).nullable(),
};
export const analysisSchema = z.object({
  ...metadata,
  event: eventSchema,
  prices: z.array(priceSchema),
  chart_prices: z.array(priceSchema).optional(),
  analysis_prices: z.array(priceSchema).optional(),
  mode: z.enum(["rag", "baseline"]),
  evidence_status: z.enum(["available", "insufficient"]),
  cause_type: z.enum(["filing", "market", "unknown"]),
  analysis: z.string(),
  evidence: z.array(evidenceSchema),
  filings: z.array(filingSchema),
  review: z
    .object({ verdict: z.enum(["PASS", "FAIL"]), reason: z.string() })
    .nullable(),
  trace: z.array(z.string()),
  rewritten: z.boolean(),
});
export type Analysis = z.infer<typeof analysisSchema>;
export const questionSchema = z.object({
  ...metadata,
  question: z.string(),
  answer: z.string(),
  answerable: z.boolean(),
  supported: z.boolean(),
  evidence: z.array(evidenceSchema),
});
export type QuestionAnswer = z.infer<typeof questionSchema>;
export const healthSchema = z.object({
  server: z.string(),
  database: z.string(),
  mode: z.enum(["demo", "live"]),
  source: z.string(),
});
export const evaluationSchema = z.object({
  source: z.string(),
  events: z.number(),
  systems: z.array(
    z.object({
      system: z.string(),
      runs: z.number(),
      positive: z.number(),
      specificity_n: z.number(),
      filing_numbers_mean: nullableNumber,
      num_total: z.number(),
      num_matched: z.number(),
      citations: z.number(),
      cited_gold: z.number(),
      review_fail: z.number().nullable(),
      missing_responses: z.number(),
      seconds_median: z.number(),
      groups: z.array(
        z.object({
          group: z.string(),
          runs: z.number(),
          cause_matches: z.number(),
        }),
      ),
    }),
  ),
  qa: z.array(
    z.object({
      model: z.string(),
      questions: z.number(),
      answerable: z.number(),
      answered: z.number(),
      must_abstain: z.number(),
      correct_abstentions: z.number(),
      num_total: z.number(),
      num_matched: z.number(),
      types: z.array(
        z.object({ type: z.string(), total: z.number(), answered: z.number() }),
      ),
    }),
  ),
  limitations: z.array(z.string()),
});
export const evaluationRowsSchema = z.object({
  items: z.array(z.record(z.string(), z.string())),
  total: z.number(),
  source: z.string(),
});
