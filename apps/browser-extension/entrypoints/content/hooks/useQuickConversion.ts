import type { CurrencyCode } from "@cl/currency";
import { useEffect } from "react";
import {
  type ConversionPhase,
  type HeldAmount,
  useHeldAmount,
} from "@/components/conversion/ConvertedAmount";
import { selectQuickConversionTarget, type Config } from "@/lib/currency";
import type { DetectedCurrency } from "@/lib/currency-detection";
import { formatCurrencyAmount, getRangeSeparator, type UiLocale } from "@/lib/i18n";
import type { ConvertCurrenciesResponse } from "@/lib/messages";
import type { ConversionResult } from "@/lib/rates";
import type { QuickConversion } from "@/entrypoints/content/components/FloatingIcon";
import { useConversion } from "@/entrypoints/content/hooks/useConversion";

type ConvertedResult = Extract<
  Extract<ConvertCurrenciesResponse, { success: true }>["data"]["results"][number],
  { status: "converted" }
>;

/** Converts the selected amount into the top conversion target shown on the selection trigger. */
export function useQuickConversion(
  detection: DetectedCurrency | undefined,
  config: Pick<Config, "favorites"> | null,
  locale: UiLocale,
): QuickConversion | null {
  const { convert, data, error, reset } = useConversion();
  const amount = detection?.amount;
  const upperAmount = detection?.upperAmount;
  const sourceCurrency = detection?.currencyCode;
  const targetCurrency =
    sourceCurrency === undefined || config === null
      ? null
      : selectQuickConversionTarget(config.favorites, sourceCurrency);

  useEffect(() => {
    if (amount === undefined || sourceCurrency === undefined || targetCurrency === null) {
      reset();
      return;
    }
    void convert(
      {
        amount,
        currencyCode: sourceCurrency,
        ...(upperAmount === undefined ? {} : { upperAmount }),
      },
      [targetCurrency],
    );
  }, [amount, convert, reset, sourceCurrency, targetCurrency, upperAmount]);

  const { result, upperResult } = selectResults(
    data?.results ?? [],
    detection,
    targetCurrency,
  );
  const current =
    result?.status === "converted" &&
    (upperResult === undefined || upperResult.status === "converted")
      ? toQuickConversion(result, upperResult, locale)
      : null;
  // Until the current selection's result or failure arrives, the previous amount rolls into it.
  const held = useHeldAmount(current, getConversionPhase(targetCurrency, result, error));
  return selectShownConversion(held, targetCurrency);
}

/**
 * Finds the results for the current selection, so a result from an earlier selection does not
 * label it. A range has its result once both ends do, which arrive in the same response.
 */
function selectResults(
  results: readonly ConversionResult[],
  detection: DetectedCurrency | undefined,
  targetCurrency: CurrencyCode | null,
): { readonly result?: ConversionResult; readonly upperResult?: ConversionResult } {
  const findResult = (sourceIndex: number, sourceAmount: number | undefined) =>
    results.find(
      (candidate) =>
        candidate.sourceIndex === sourceIndex &&
        candidate.amount === sourceAmount &&
        candidate.fromCurrency === detection?.currencyCode &&
        candidate.toCurrency === targetCurrency,
    );
  const result = findResult(0, detection?.amount);
  if (detection?.upperAmount === undefined) {
    return result === undefined ? {} : { result };
  }
  const upperResult = findResult(1, detection.upperAmount);
  return result === undefined || upperResult === undefined ? {} : { result, upperResult };
}

/** Treats a missing result without an error as a conversion still on its way. */
function getConversionPhase(
  targetCurrency: CurrencyCode | null,
  result: unknown,
  error: string | null,
): ConversionPhase {
  if (targetCurrency === null) {
    return "idle";
  }
  return result === undefined && error === null ? "pending" : "settled";
}

/**
 * Formats a converted result, and the upper end of a range, with the target currency's symbol
 * and fraction digits.
 */
function toQuickConversion(
  result: ConvertedResult,
  upperResult: ConvertedResult | undefined,
  locale: UiLocale,
): QuickConversion {
  return {
    amount: {
      text: formatResultAmount(result, locale),
      value: Number(result.convertedAmount),
      ...(upperResult === undefined
        ? {}
        : {
            upper: {
              separator: getRangeSeparator(locale),
              text: formatResultAmount(upperResult, locale),
              value: Number(upperResult.convertedAmount),
            },
          }),
    },
    currencyCode: result.toCurrency,
    pending: false,
  };
}

/** Formats one converted amount with its currency's symbol and fraction digits. */
function formatResultAmount(result: ConvertedResult, locale: UiLocale): string {
  return formatCurrencyAmount(
    result.convertedAmount,
    result.toCurrency,
    result.fractionDigits,
    locale,
  );
}

/** Shows a held amount only while it still belongs to the current conversion target. */
function selectShownConversion(
  held: HeldAmount<QuickConversion>,
  targetCurrency: CurrencyCode | null,
): QuickConversion | null {
  if (held.amount === null || held.amount.currencyCode !== targetCurrency) {
    return null;
  }
  return held.held ? { ...held.amount, pending: true } : held.amount;
}
