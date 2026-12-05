import type { CurrencyCode } from "@cl/currency";
import type { RangeEndSnapshot } from "@/components/conversion/ConvertedAmount";
import { formatConvertedAmount, getRangeSeparator, type UiLocale } from "@/lib/i18n";
import type { ConversionResult } from "@/lib/rates";

export type ConversionTargetAmount =
  | {
      readonly status: "converted";
      readonly text: string;
      readonly value: number;
      readonly upper?: RangeEndSnapshot | undefined;
    }
  | { readonly status: "loading" }
  | { readonly status: "placeholder" }
  | { readonly status: "unavailable" };

interface CreateConversionTargetAmountsOptions {
  readonly currencyCodes: readonly CurrencyCode[];
  readonly loading: boolean;
  readonly locale: UiLocale;
  readonly results: readonly ConversionResult[];
  readonly sourceIsValid: boolean;
  /** Results for the upper end of a range, whose lower end has `results`. */
  readonly upperResults?: readonly ConversionResult[] | undefined;
}

/** Builds the display state for every configured conversion target. */
export function createConversionTargetAmounts({
  currencyCodes,
  loading,
  locale,
  results,
  sourceIsValid,
  upperResults,
}: CreateConversionTargetAmountsOptions): ReadonlyMap<
  CurrencyCode,
  ConversionTargetAmount
> {
  const resultsByCurrency = indexByTargetCurrency(results);
  const upperResultsByCurrency =
    upperResults === undefined ? undefined : indexByTargetCurrency(upperResults);
  return new Map(
    currencyCodes.map((currencyCode) => [
      currencyCode,
      createConversionTargetAmount(
        resultsByCurrency.get(currencyCode),
        upperResultsByCurrency === undefined
          ? undefined
          : (upperResultsByCurrency.get(currencyCode) ?? null),
        sourceIsValid,
        loading,
        locale,
      ),
    ]),
  );
}

/** Looks results up by the currency they convert into. */
function indexByTargetCurrency(
  results: readonly ConversionResult[],
): ReadonlyMap<CurrencyCode, ConversionResult> {
  return new Map(results.map((result) => [result.toCurrency, result] as const));
}

/**
 * Selects one target's mutually exclusive placeholder, loading, converted, or unavailable state.
 * A range is converted only when both of its ends are, and `null` marks a missing upper end.
 */
function createConversionTargetAmount(
  result: ConversionResult | undefined,
  upperResult: ConversionResult | null | undefined,
  sourceIsValid: boolean,
  loading: boolean,
  locale: UiLocale,
): ConversionTargetAmount {
  if (!sourceIsValid) {
    return { status: "placeholder" };
  }
  if (loading) {
    return { status: "loading" };
  }
  if (
    result?.status !== "converted" ||
    (upperResult !== undefined && upperResult?.status !== "converted")
  ) {
    return { status: "unavailable" };
  }
  return {
    status: "converted",
    text: formatConvertedAmount(result.convertedAmount, locale),
    value: Number(result.convertedAmount),
    ...(upperResult === undefined
      ? {}
      : {
          upper: {
            separator: getRangeSeparator(locale),
            text: formatConvertedAmount(upperResult.convertedAmount, locale),
            value: Number(upperResult.convertedAmount),
          },
        }),
  };
}
