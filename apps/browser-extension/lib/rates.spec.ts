import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrencyCode } from "@cl/currency";
import { currencyCodeSchema } from "@/lib/currency";
import {
  RATE_STALE_AFTER_MS,
  convertedResultSchema,
  convertCurrencyBatch,
  createExchangeRateCache,
  fetchExchangeRateCache,
  formatCurrencyAmount,
  getRateSnapshot,
  isExchangeRateCacheStale,
} from "@/lib/rates";

const SOURCE_TIMESTAMP_SECONDS = 1_700_000_000;
const SOURCE_TIMESTAMP_MS = SOURCE_TIMESTAMP_SECONDS * 1_000;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createExchangeRateCache", () => {
  it("validates API data and preserves source and fetch timestamps separately", () => {
    const cache = createExchangeRateCache(
      {
        base: "USD",
        rates: { USD: 1, EUR: "0.9", JPY: 150 },
        timestamp: SOURCE_TIMESTAMP_SECONDS,
      },
      SOURCE_TIMESTAMP_MS + 5_000,
    );

    expect(cache).toEqual({
      base: "USD",
      rates: { USD: "1", EUR: "0.9", JPY: "150" },
      sourceTimestamp: SOURCE_TIMESTAMP_MS,
      fetchedAt: SOURCE_TIMESTAMP_MS + 5_000,
    });
  });

  it("rejects invalid API rates before they can replace a last-good cache", () => {
    expect(() =>
      createExchangeRateCache({
        base: "USD",
        rates: { USD: "1", EUR: "not-a-rate" },
        timestamp: SOURCE_TIMESTAMP_SECONDS,
      }),
    ).toThrow();
  });

  it("rejects a missing or non-unit base rate instead of silently repairing it", () => {
    expect(() =>
      createExchangeRateCache({
        base: "USD",
        rates: { EUR: "0.5" },
        timestamp: SOURCE_TIMESTAMP_SECONDS,
      }),
    ).toThrow(/base currency rate/u);
    expect(() =>
      createExchangeRateCache({
        base: "USD",
        rates: { USD: "2", EUR: "1" },
        timestamp: SOURCE_TIMESTAMP_SECONDS,
      }),
    ).toThrow(/base currency rate/u);
  });
});

describe("convertedResultSchema", () => {
  it("rejects non-numeric converted values at the runtime-message boundary", () => {
    const result = {
      amount: 10,
      convertedAmount: "15.25",
      fractionDigits: 2,
      fromCurrency: "USD",
      rate: "1.525e0",
      sourceIndex: 0,
      status: "converted",
      toCurrency: "EUR",
    };

    expect(convertedResultSchema.safeParse(result).success).toBe(true);
    expect(
      convertedResultSchema.safeParse({ ...result, convertedAmount: "not-a-number" })
        .success,
    ).toBe(false);
    expect(
      convertedResultSchema.safeParse({ ...result, convertedAmount: "1e9999" }).success,
    ).toBe(false);
    expect(convertedResultSchema.safeParse({ ...result, rate: "Infinity" }).success).toBe(
      false,
    );
  });

  it("accepts the widened digits of an amount below one unit, up to twenty", () => {
    const result = {
      amount: 0.0042,
      convertedAmount: "0.0038",
      fractionDigits: 4,
      fromCurrency: "USD",
      rate: "0.9",
      sourceIndex: 0,
      status: "converted",
      toCurrency: "EUR",
    };

    expect(convertedResultSchema.safeParse(result).success).toBe(true);
    expect(convertedResultSchema.safeParse({ ...result, fractionDigits: 20 }).success).toBe(
      true,
    );
    expect(convertedResultSchema.safeParse({ ...result, fractionDigits: 21 }).success).toBe(
      false,
    );
  });
});

describe("fetchExchangeRateCache", () => {
  it("requests and validates a successful API response", async () => {
    const fetchRates = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            base: "USD",
            rates: { USD: "1", EUR: "0.9" },
            timestamp: SOURCE_TIMESTAMP_SECONDS,
          }),
        ),
      ),
    );

    await expect(
      fetchExchangeRateCache("https://rates.example/v1/latest", fetchRates, 42),
    ).resolves.toEqual({
      base: "USD",
      rates: { USD: "1", EUR: "0.9" },
      sourceTimestamp: SOURCE_TIMESTAMP_MS,
      fetchedAt: 42,
    });
    expect(fetchRates).toHaveBeenCalledWith(
      new URL("https://rates.example/v1/latest"),
      expect.objectContaining({ method: "GET", headers: { Accept: "application/json" } }),
    );
  });

  it("rejects non-success responses before parsing their body", async () => {
    const response = new Response("unavailable", { status: 503 });
    const json = vi.spyOn(response, "json");

    await expect(
      fetchExchangeRateCache("https://rates.example/v1/latest", () =>
        Promise.resolve(response),
      ),
    ).rejects.toThrow("HTTP 503");
    expect(json).not.toHaveBeenCalled();
  });

  it("uses the global fetch implementation and current time by default", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-28T00:00:00Z"));
    const fetchRates = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            base: "USD",
            rates: { USD: "1" },
            timestamp: SOURCE_TIMESTAMP_SECONDS,
          }),
        ),
      ),
    );
    vi.stubGlobal("fetch", fetchRates);

    const cache = await fetchExchangeRateCache("https://rates.example/v1/latest");
    expect(cache.fetchedAt).toBe(Date.now());
    expect(fetchRates).toHaveBeenCalledOnce();
  });
});

describe("getRateSnapshot", () => {
  it("warns when source data reaches 24 hours old", () => {
    const cache = makeCache();

    expect(getRateSnapshot(cache, SOURCE_TIMESTAMP_MS + RATE_STALE_AFTER_MS)).toMatchObject(
      {
        isStale: true,
        warnings: [{ code: "RATES_STALE" }],
      },
    );
    expect(
      getRateSnapshot(cache, SOURCE_TIMESTAMP_MS + RATE_STALE_AFTER_MS - 1).isStale,
    ).toBe(false);
  });

  it("checks freshness against the current time by default", () => {
    vi.useFakeTimers();
    vi.setSystemTime(SOURCE_TIMESTAMP_MS + RATE_STALE_AFTER_MS + 1);
    expect(isExchangeRateCacheStale(makeCache())).toBe(true);
    expect(getRateSnapshot(makeCache()).isStale).toBe(true);
  });
});

describe("convertCurrencyBatch", () => {
  it("uses fiat minor units and capped crypto precision", () => {
    const cache = makeCache();
    const results = convertCurrencyBatch(
      cache,
      [{ amount: 123.45, currencyCode: code("USD") }],
      [code("JPY"), code("KWD"), code("BTC"), code("ETH")],
    );

    expect(results).toEqual([
      expect.objectContaining({
        status: "converted",
        toCurrency: "JPY",
        convertedAmount: "18518",
        fractionDigits: 0,
      }),
      expect.objectContaining({
        status: "converted",
        toCurrency: "KWD",
        convertedAmount: "37.035",
        fractionDigits: 3,
      }),
      expect.objectContaining({
        status: "converted",
        toCurrency: "BTC",
        convertedAmount: "0.00185175",
        fractionDigits: 8,
      }),
      expect.objectContaining({
        status: "converted",
        toCurrency: "ETH",
        convertedAmount: "0.061725",
        fractionDigits: 8,
      }),
    ]);
  });

  it("keeps two significant digits for an hourly price below one unit of the target", () => {
    const results = convertCurrencyBatch(
      makeCache(),
      [{ amount: 0.0042, currencyCode: code("USD") }],
      [code("USD"), code("EUR"), code("JPY"), code("BTC")],
    );

    expect(results).toEqual([
      expect.objectContaining({ convertedAmount: "0.0042", fractionDigits: 4 }),
      expect.objectContaining({ convertedAmount: "0.0038", fractionDigits: 4 }),
      expect.objectContaining({ convertedAmount: "0.63", fractionDigits: 2 }),
      expect.objectContaining({ convertedAmount: "0.000000063", fractionDigits: 9 }),
    ]);
  });

  it("returns explicit unavailable entries without discarding other conversions", () => {
    const results = convertCurrencyBatch(
      makeCache(),
      [{ amount: 10, currencyCode: code("USD") }],
      [code("EUR"), code("CAD")],
    );

    expect(results[0]).toMatchObject({ status: "converted", toCurrency: "EUR" });
    expect(results[1]).toEqual({
      status: "unavailable",
      sourceIndex: 0,
      amount: 10,
      fromCurrency: "USD",
      toCurrency: "CAD",
      reason: "RATE_UNAVAILABLE",
    });
  });

  it("marks a conversion that overflows as unavailable instead of throwing", () => {
    const results = convertCurrencyBatch(
      makeCache(),
      [{ amount: 1e308, currencyCode: code("USD") }],
      [code("JPY"), code("BTC")],
    );

    expect(results).toEqual([
      {
        status: "unavailable",
        sourceIndex: 0,
        amount: 1e308,
        fromCurrency: "USD",
        toCurrency: "JPY",
        reason: "AMOUNT_OUT_OF_RANGE",
      },
      expect.objectContaining({ status: "converted", toCurrency: "BTC" }),
    ]);
  });

  it("supports one source with the full five-target limit", () => {
    const results = convertCurrencyBatch(
      makeCache(),
      [{ amount: 1, currencyCode: code("USD") }],
      [code("USD"), code("EUR"), code("JPY"), code("KWD"), code("BTC")],
    );

    expect(results).toHaveLength(5);
    expect(results[0]).toMatchObject({ sourceIndex: 0, toCurrency: "USD" });
    expect(results[results.length - 1]).toMatchObject({
      sourceIndex: 0,
      toCurrency: "BTC",
    });
  });

  it("converts both ends of a range, keeping each end's source index", () => {
    const results = convertCurrencyBatch(
      makeCache(),
      [
        { amount: 10, currencyCode: code("USD") },
        { amount: 20, currencyCode: code("USD") },
      ],
      [code("EUR")],
    );

    expect(results).toMatchObject([
      { amount: 10, sourceIndex: 0, status: "converted", toCurrency: "EUR" },
      { amount: 20, sourceIndex: 1, status: "converted", toCurrency: "EUR" },
    ]);
  });

  it("rejects a batch beyond the public limits", () => {
    expect(() =>
      convertCurrencyBatch(
        makeCache(),
        [
          { amount: 1, currencyCode: code("USD") },
          { amount: 2, currencyCode: code("USD") },
          { amount: 3, currencyCode: code("USD") },
        ],
        [code("EUR")],
      ),
    ).toThrow(/At most 2 amounts/u);
  });

  it("rejects too many, duplicate, and invalid conversion inputs", () => {
    expect(() =>
      convertCurrencyBatch(
        makeCache(),
        [{ amount: 1, currencyCode: code("USD") }],
        [code("USD"), code("EUR"), code("JPY"), code("KWD"), code("BTC"), code("ETH")],
      ),
    ).toThrow(/At most 5 targets/u);
    expect(() =>
      convertCurrencyBatch(
        makeCache(),
        [{ amount: 1, currencyCode: code("USD") }],
        [code("EUR"), code("EUR")],
      ),
    ).toThrow(/unique/u);
    expect(() =>
      convertCurrencyBatch(
        makeCache(),
        [{ amount: Number.NaN, currencyCode: code("USD") }],
        [code("EUR")],
      ),
    ).toThrow(/positive finite/u);
    expect(() =>
      convertCurrencyBatch(
        makeCache(),
        [{ amount: 0, currencyCode: code("USD") }],
        [code("EUR")],
      ),
    ).toThrow(/positive finite/u);
  });

  it("treats invalid retained rate values as unavailable defensively", () => {
    const invalidCache = {
      ...makeCache(),
      rates: { USD: "1", EUR: "Infinity", JPY: "0" },
    } as ReturnType<typeof makeCache>;

    expect(
      convertCurrencyBatch(
        invalidCache,
        [{ amount: 1, currencyCode: code("USD") }],
        [code("EUR"), code("JPY")],
      ),
    ).toEqual([
      expect.objectContaining({ status: "unavailable", toCurrency: "EUR" }),
      expect.objectContaining({ status: "unavailable", toCurrency: "JPY" }),
    ]);
  });
});

describe("formatCurrencyAmount", () => {
  it("retains fixed fiat digits while trimming insignificant crypto zeros", () => {
    expect(formatCurrencyAmount(1.2, code("USD"))).toEqual({
      value: "1.20",
      fractionDigits: 2,
    });
    expect(formatCurrencyAmount(1.2, code("CNH"))).toEqual({
      value: "1.20",
      fractionDigits: 2,
    });
    expect(formatCurrencyAmount(1.2, code("BTC"))).toEqual({
      value: "1.2",
      fractionDigits: 8,
    });
    expect(formatCurrencyAmount(1.2, code("XAU"))).toEqual({
      value: "1.20000000",
      fractionDigits: 8,
    });
  });

  it.each([
    [0.5, "USD", "0.50", 2],
    [0.123, "EUR", "0.12", 2],
    [0.0107, "EUR", "0.011", 3],
    [0.00386, "EUR", "0.0039", 4],
    [0.00999, "EUR", "0.0100", 4],
    [0.63, "JPY", "0.63", 2],
    [1.74, "JPY", "2", 0],
    [0, "JPY", "0", 0],
    [4.2e-14, "USD", "0.000000000000042", 15],
  ])(
    "shows %s %s as %s so amounts below one unit never read as zero",
    (value, currency, expected, digits) => {
      expect(formatCurrencyAmount(value, code(currency))).toEqual({
        value: expected,
        fractionDigits: digits,
      });
    },
  );

  it("caps the widened digits at twenty decimal places", () => {
    expect(formatCurrencyAmount(4.2e-25, code("USD"))).toEqual({
      value: "0.00000000000000000000",
      fractionDigits: 20,
    });
  });

  it("rejects non-finite values", () => {
    expect(() => formatCurrencyAmount(Number.POSITIVE_INFINITY, code("USD"))).toThrow(
      /finite/u,
    );
  });

  it("normalizes exponent rates while rejecting numeric overflow", () => {
    expect(
      createExchangeRateCache({
        base: "USD",
        rates: { USD: "1", EUR: "9e-1" },
        timestamp: SOURCE_TIMESTAMP_SECONDS,
      }).rates["EUR"],
    ).toBe("9e-1");
    expect(() =>
      createExchangeRateCache({
        base: "USD",
        rates: { USD: "1", EUR: "1e9999" },
        timestamp: SOURCE_TIMESTAMP_SECONDS,
      }),
    ).toThrow(/positive finite/u);
  });
});

/** Parses a fixture code through the same runtime schema as production boundaries. */
function code(value: string): CurrencyCode {
  return currencyCodeSchema.parse(value);
}

/** Creates a representative validated cache for conversion tests. */
function makeCache() {
  return createExchangeRateCache(
    {
      base: "USD",
      rates: {
        USD: "1",
        EUR: "0.9",
        JPY: "150",
        KWD: "0.3",
        BTC: "0.000015",
        ETH: "0.0005",
      },
      timestamp: SOURCE_TIMESTAMP_SECONDS,
    },
    SOURCE_TIMESTAMP_MS + 5_000,
  );
}
