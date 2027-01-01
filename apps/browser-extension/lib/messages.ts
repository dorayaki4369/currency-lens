import * as z from "zod/mini";
import { MAX_FAVORITE_CURRENCIES, configSchema, currencyCodeSchema } from "@/lib/currency";
import {
  MAX_CONVERSION_AMOUNTS,
  conversionResultSchema,
  exchangeRateCacheSchema,
  rateWarningSchema,
} from "@/lib/rates";
import { rateHistoryQuerySchema, rateHistorySchema } from "@/lib/rate-history";
import {
  CHANGE_DIRECTIONS,
  chartColorSettingsSchema,
  hexColorSchema,
} from "@/lib/trend-colors";

export const messageTypes = {
  GET_CONFIG: "GET_CONFIG",
  SET_CONFIG: "SET_CONFIG",
  CONVERT_CURRENCIES: "CONVERT_CURRENCIES",
  GET_RATES: "GET_RATES",
  GET_RATE_HISTORY: "GET_RATE_HISTORY",
  GET_CHART_COLORS: "GET_CHART_COLORS",
  SET_CHART_COLORS: "SET_CHART_COLORS",
} as const;

const failureResponseSchema = z.strictObject({
  success: z.literal(false),
  error: z.string().check(z.minLength(1)),
});

const rateMetadataSchema = z.strictObject({
  base: currencyCodeSchema,
  sourceTimestamp: z.int().check(z.nonnegative()),
  fetchedAt: z.int().check(z.nonnegative()),
  isStale: z.boolean(),
  warnings: z.array(rateWarningSchema).check(z.maxLength(1)),
});

const conversionAmountSchema = z.strictObject({
  amount: z.number().check(z.positive()),
  currencyCode: currencyCodeSchema,
});

const targetCurrenciesSchema = z.array(currencyCodeSchema).check(
  z.minLength(1),
  z.maxLength(MAX_FAVORITE_CURRENCIES),
  z.refine(
    (codes) => new Set(codes).size === codes.length,
    "Target currencies must be unique",
  ),
);

export const getConfigRequestSchema = z.strictObject({
  type: z.literal(messageTypes.GET_CONFIG),
});

export const getConfigResponseSchema = z.union([
  z.strictObject({ success: z.literal(true), data: configSchema }),
  failureResponseSchema,
]);

export const setConfigRequestSchema = z.strictObject({
  type: z.literal(messageTypes.SET_CONFIG),
  payload: configSchema,
});

export const setConfigResponseSchema = z.union([
  z.strictObject({ success: z.literal(true), data: configSchema }),
  failureResponseSchema,
]);

export const convertCurrenciesRequestSchema = z.strictObject({
  type: z.literal(messageTypes.CONVERT_CURRENCIES),
  payload: z.strictObject({
    amounts: z
      .array(conversionAmountSchema)
      .check(z.minLength(1), z.maxLength(MAX_CONVERSION_AMOUNTS)),
    targetCurrencies: targetCurrenciesSchema,
  }),
});

export const convertCurrenciesResponseSchema = z.union([
  z.strictObject({
    success: z.literal(true),
    data: z.extend(rateMetadataSchema, {
      results: z
        .array(conversionResultSchema)
        .check(z.maxLength(MAX_CONVERSION_AMOUNTS * MAX_FAVORITE_CURRENCIES)),
    }),
  }),
  failureResponseSchema,
]);

export const getRatesRequestSchema = z.strictObject({
  type: z.literal(messageTypes.GET_RATES),
});

export const getRatesResponseSchema = z.union([
  z.strictObject({
    success: z.literal(true),
    data: z.extend(rateMetadataSchema, { rates: exchangeRateCacheSchema.shape.rates }),
  }),
  failureResponseSchema,
]);

export const getRateHistoryRequestSchema = z.strictObject({
  type: z.literal(messageTypes.GET_RATE_HISTORY),
  payload: rateHistoryQuerySchema,
});

export const getRateHistoryResponseSchema = z.union([
  z.strictObject({ success: z.literal(true), data: rateHistorySchema }),
  failureResponseSchema,
]);

export const getChartColorsRequestSchema = z.strictObject({
  type: z.literal(messageTypes.GET_CHART_COLORS),
});

export const setChartColorsRequestSchema = z.strictObject({
  type: z.literal(messageTypes.SET_CHART_COLORS),
  // One direction at a time; null returns it to the locale default.
  payload: z.strictObject({
    color: z.nullable(hexColorSchema),
    direction: z.enum(CHANGE_DIRECTIONS),
  }),
});

const chartColorsResponseSchema = z.union([
  z.strictObject({
    success: z.literal(true),
    data: z.strictObject(chartColorSettingsSchema.shape),
  }),
  failureResponseSchema,
]);

export const getChartColorsResponseSchema = chartColorsResponseSchema;
export const setChartColorsResponseSchema = chartColorsResponseSchema;

export const messageSchema = z.discriminatedUnion("type", [
  getConfigRequestSchema,
  setConfigRequestSchema,
  convertCurrenciesRequestSchema,
  getRatesRequestSchema,
  getRateHistoryRequestSchema,
  getChartColorsRequestSchema,
  setChartColorsRequestSchema,
]);

export type GetConfigRequest = z.infer<typeof getConfigRequestSchema>;
export type GetConfigResponse = z.infer<typeof getConfigResponseSchema>;
export type SetConfigRequest = z.infer<typeof setConfigRequestSchema>;
export type SetConfigResponse = z.infer<typeof setConfigResponseSchema>;
export type ConvertCurrenciesRequest = z.infer<typeof convertCurrenciesRequestSchema>;
export type ConvertCurrenciesResponse = z.infer<typeof convertCurrenciesResponseSchema>;
export type GetRatesRequest = z.infer<typeof getRatesRequestSchema>;
export type GetRatesResponse = z.infer<typeof getRatesResponseSchema>;
export type GetRateHistoryRequest = z.infer<typeof getRateHistoryRequestSchema>;
export type GetRateHistoryResponse = z.infer<typeof getRateHistoryResponseSchema>;
export type GetChartColorsRequest = z.infer<typeof getChartColorsRequestSchema>;
export type SetChartColorsRequest = z.infer<typeof setChartColorsRequestSchema>;
export type ChartColorsResponse = z.infer<typeof chartColorsResponseSchema>;
export type Message = z.infer<typeof messageSchema>;
export type MessageResponse =
  | GetConfigResponse
  | SetConfigResponse
  | ConvertCurrenciesResponse
  | GetRatesResponse
  | GetRateHistoryResponse
  | ChartColorsResponse;

const responseSchemaByMessageType: Record<
  Message["type"],
  z.ZodMiniType<MessageResponse>
> = {
  [messageTypes.CONVERT_CURRENCIES]: convertCurrenciesResponseSchema,
  [messageTypes.GET_CONFIG]: getConfigResponseSchema,
  [messageTypes.GET_RATES]: getRatesResponseSchema,
  [messageTypes.GET_RATE_HISTORY]: getRateHistoryResponseSchema,
  [messageTypes.GET_CHART_COLORS]: getChartColorsResponseSchema,
  [messageTypes.SET_CHART_COLORS]: setChartColorsResponseSchema,
  [messageTypes.SET_CONFIG]: setConfigResponseSchema,
};

/** Sends a validated request and validates the corresponding background response. */
export function sendMessage(message: GetConfigRequest): Promise<GetConfigResponse>;
export function sendMessage(message: SetConfigRequest): Promise<SetConfigResponse>;
export function sendMessage(
  message: ConvertCurrenciesRequest,
): Promise<ConvertCurrenciesResponse>;
export function sendMessage(message: GetRatesRequest): Promise<GetRatesResponse>;
export function sendMessage(
  message: GetRateHistoryRequest,
): Promise<GetRateHistoryResponse>;
export function sendMessage(message: GetChartColorsRequest): Promise<ChartColorsResponse>;
export function sendMessage(message: SetChartColorsRequest): Promise<ChartColorsResponse>;
export async function sendMessage(message: Message): Promise<MessageResponse> {
  const validatedMessage = messageSchema.parse(message);
  const response: unknown = await browser.runtime.sendMessage(validatedMessage);
  return parseMessageResponse(validatedMessage.type, response);
}

/** Validates a response with the schema selected by its originating request type. */
export function parseMessageResponse(
  messageType: Message["type"],
  response: unknown,
): MessageResponse {
  return responseSchemaByMessageType[messageType].parse(response);
}
