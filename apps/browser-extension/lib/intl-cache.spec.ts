import { afterEach, describe, expect, it, vi } from "vitest";
import { clearIntlCache, getDisplayNames, getNumberFormat } from "@/lib/intl-cache";

afterEach(() => {
  vi.restoreAllMocks();
  clearIntlCache();
});

describe("Intl formatter cache", () => {
  it("reuses one number formatter per locale and option set", () => {
    const first = getNumberFormat("en", { maximumFractionDigits: 2 });

    expect(getNumberFormat("en", { maximumFractionDigits: 2 })).toBe(first);
    expect(getNumberFormat("en", { maximumFractionDigits: 3 })).not.toBe(first);
    expect(getNumberFormat("de", { maximumFractionDigits: 2 })).not.toBe(first);
    expect(getNumberFormat("en")).toBe(getNumberFormat("en"));
    expect(first.format(1.234)).toBe("1.23");
  });

  it("reuses display names", () => {
    const names = getDisplayNames("en", { type: "currency" });
    expect(getDisplayNames("en", { type: "currency" })).toBe(names);
    expect(names.of("JPY")).toBe("Japanese Yen");
  });

  it("builds new formatters after the cache is cleared", () => {
    const first = getNumberFormat("en");

    clearIntlCache();

    expect(getNumberFormat("en")).not.toBe(first);
  });

  it("does not cache a constructor that throws", () => {
    const options = { currency: "DASH", style: "currency" } as const;

    expect(() => getNumberFormat("en", options)).toThrow(RangeError);
    const spy = vi.spyOn(Intl, "NumberFormat");
    expect(() => getNumberFormat("en", options)).toThrow(RangeError);
    expect(spy).toHaveBeenCalledOnce();
  });
});
