import { describe, expect, it } from "vitest";
import {
  getSignificantFractionDigits,
  MAX_AMOUNT_FRACTION_DIGITS,
} from "@/lib/amount-precision";

describe("getSignificantFractionDigits", () => {
  it.each([
    [1500.4, 0, 0],
    [1, 2, 2],
    [0.5, 2, 2],
    [0.123, 2, 2],
    [0.0107, 2, 3],
    [0.0042, 2, 4],
    [-0.0042, 2, 4],
    [0.63, 0, 2],
    [0.0001, 2, 5],
    [0.00029085, 8, 8],
    [0, 2, 2],
  ])("gives %s with %s usual digits %s fraction digits", (value, usual, expected) => {
    expect(getSignificantFractionDigits(value, usual)).toBe(expected);
  });

  it("never widens past the maximum fraction digits", () => {
    expect(getSignificantFractionDigits(1e-30, 2)).toBe(MAX_AMOUNT_FRACTION_DIGITS);
  });
});
