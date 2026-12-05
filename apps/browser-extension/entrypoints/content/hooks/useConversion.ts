import type { CurrencyCode } from "@cl/currency";
import { useCallback, useRef, useState } from "react";
import type { DetectedCurrency } from "@/lib/currency-detection";
import { messageTypes, sendMessage, type ConvertCurrenciesResponse } from "@/lib/messages";

type ConversionData = Extract<ConvertCurrenciesResponse, { success: true }>["data"];

export interface ConversionState {
  readonly data: ConversionData | null;
  readonly loading: boolean;
  readonly error: string | null;
}

const INITIAL_STATE: ConversionState = {
  data: null,
  loading: false,
  error: null,
};

/** Owns the validated request for one amount or both ends of a range in the in-page lens. */
export function useConversion() {
  const [state, setState] = useState<ConversionState>(INITIAL_STATE);
  const requestGeneration = useRef(0);

  const convert = useCallback(
    async (
      detectedCurrency: Pick<
        DetectedCurrency,
        "amount" | "currencyCode" | "upperAmount"
      > | null,
      targetCurrencies: readonly CurrencyCode[],
    ) => {
      const generation = requestGeneration.current + 1;
      requestGeneration.current = generation;

      if (detectedCurrency === null) {
        setState(INITIAL_STATE);
        return;
      }

      setState({ data: null, loading: true, error: null });

      try {
        const response = await sendMessage({
          type: messageTypes.CONVERT_CURRENCIES,
          payload: {
            amounts: getConversionAmounts(detectedCurrency),
            targetCurrencies: [...targetCurrencies],
          },
        });
        if (generation !== requestGeneration.current) {
          return;
        }
        setState(
          response.success
            ? { data: response.data, loading: false, error: null }
            : { data: null, loading: false, error: response.error },
        );
      } catch (error: unknown) {
        if (generation !== requestGeneration.current) {
          return;
        }
        setState({
          data: null,
          loading: false,
          error: error instanceof Error ? error.message : "Currency conversion failed.",
        });
      }
    },
    [],
  );

  const reset = useCallback(() => {
    requestGeneration.current += 1;
    setState(INITIAL_STATE);
  }, []);

  return { ...state, convert, reset };
}

/** Lists the amount, then the upper end of a range, as the request's source amounts. */
function getConversionAmounts(
  detectedCurrency: Pick<DetectedCurrency, "amount" | "currencyCode" | "upperAmount">,
) {
  const { amount, currencyCode, upperAmount } = detectedCurrency;
  return upperAmount === undefined
    ? [{ amount, currencyCode }]
    : [
        { amount, currencyCode },
        { amount: upperAmount, currencyCode },
      ];
}
