import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { request } from "./client";
afterEach(() => vi.unstubAllGlobals());
describe("API boundary", () => {
  it("rejects an HTTP success with an incompatible response", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ wrong: "shape" }), { status: 200 }),
        ),
    );
    await expect(
      request("/test", z.object({ required: z.number() })),
    ).rejects.toThrow("API 응답 형식");
  });
  it("surfaces service failures and never substitutes demo data", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ detail: "DB 조회 실패" }), {
            status: 503,
          }),
        ),
    );
    await expect(request("/events", z.unknown())).rejects.toThrow(
      "DB 조회 실패",
    );
  });
});
