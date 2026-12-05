import type { CurrencyCode } from "@cl/currency";
import { CircleAlert, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type ReactNode,
} from "react";
import type { DetectedCurrency } from "@/lib/currency-detection";
import type { CurrencyDropPlacement } from "@/lib/currency-order";
import { translate, type UiLocale } from "@/lib/i18n";
import type { ConversionResult } from "@/lib/rates";
import {
  ConversionEditor,
  parseConversionSourceAmount,
  type ConversionTargetEditing,
} from "@/components/conversion/ConversionEditor";
import { createConversionTargetAmounts } from "@/components/conversion/conversion-target-amounts";
import { RateTimestamp } from "@/components/conversion/RateTimestamp";
import { Stack } from "@/components/layout/Stack";
import { RatesScreen } from "@/components/rates/RatesScreen";
import {
  RatesScreenSwitch,
  type RatesScreenView,
} from "@/components/rates/RatesScreenSwitch";
import { TargetTrend } from "@/components/rates/TargetTrend";
import { IconButton } from "@/components/ui/icon-button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { List, ListItem, ListItemRow } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";
import { RateHistoryProvider, type RateHistoryPreview } from "@/stores/rate-history";
import { ChartColorsProvider } from "@/stores/chart-colors";
import type { ChartColorSettings } from "@/lib/trend-colors";

export interface ConversionPopupData {
  readonly base: CurrencyCode;
  readonly fetchedAt: number;
  readonly isStale: boolean;
  readonly results: readonly ConversionResult[];
  readonly sourceTimestamp: number;
}

/** Carries the height the page leaves for the card, which the card caps itself to. */
export const CONVERSION_CARD_MAX_HEIGHT_PROPERTY = "--conversion-card-max-height";

export type ConversionDismissReason = "close-button" | "escape" | "outside-pointer";

export type ConversionSource = DetectedCurrency;

interface ConversionPopupProps {
  /** Fixed chart colors for previews and tests, which then never read or follow storage. */
  readonly chartColorsPreview?: ChartColorSettings | undefined;
  readonly data: ConversionPopupData | null;
  readonly detection: DetectedCurrency | null;
  readonly error: string | null;
  readonly floatingStyles: CSSProperties;
  /** Fixed rate history for previews and tests, which then never request it. */
  readonly historyPreview?: RateHistoryPreview | undefined;
  readonly loading: boolean;
  readonly locale: UiLocale;
  readonly onClose: (reason: ConversionDismissReason) => void;
  readonly onReorderTarget?:
    | ((
        sourceCurrency: CurrencyCode,
        targetCurrency: CurrencyCode,
        placement: CurrencyDropPlacement,
      ) => void)
    | undefined;
  readonly onSourceChange?: ((source: ConversionSource | null) => void) | undefined;
  readonly settingsSaveFailed?: boolean | undefined;
  readonly setFloating: (element: HTMLElement | null) => void;
  readonly targetCurrencies?: readonly CurrencyCode[] | undefined;
  readonly targetEditing?: ConversionTargetEditing | undefined;
  readonly visible: boolean;
}

/** Displays one selected amount in a native top-layer dialog containing a shadcn card. */
export function ConversionPopup({
  chartColorsPreview,
  data,
  detection,
  error,
  floatingStyles,
  historyPreview,
  loading,
  locale,
  onClose,
  onReorderTarget,
  onSourceChange,
  settingsSaveFailed = false,
  setFloating,
  targetCurrencies,
  targetEditing,
  visible,
}: ConversionPopupProps) {
  const titleId = useId();
  const popupReference = useRef<HTMLDialogElement>(null);
  const setReferences = useCallback(
    (element: HTMLDialogElement | null) => {
      popupReference.current = element;
      setFloating(element);
    },
    [setFloating],
  );

  useTopLayerDialog(visible, popupReference);
  useDismissableLayer(visible, popupReference, onClose);

  if (!visible) {
    return null;
  }

  return (
    <dialog
      aria-labelledby={titleId}
      // The card sits in a host page of any language, so it declares its own for glyphs and speech.
      lang={locale}
      className="inset-auto m-0 w-96 max-h-(--conversion-card-max-height) max-w-[calc(100vw_-_--spacing(6))] flex-col overflow-visible open:flex border-0 bg-transparent p-0 text-inherit outline-none backdrop:bg-transparent"
      onCancel={(event) => {
        event.preventDefault();
        onClose("escape");
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose("escape");
        }
      }}
      popover="manual"
      ref={setReferences}
      style={floatingStyles}
      tabIndex={-1}
    >
      <Card className="relative w-full" layer="overlay" spacing="flush">
        <h2 className="sr-only" id={titleId}>
          {translate(locale, "conversionResult")}
        </h2>
        {/* Opening the card again starts the rates over at one month of every target. */}
        <RateHistoryProvider preview={historyPreview}>
          {/* Follows the saved chart colors, including changes made while the card is open. */}
          <ChartColorsProvider preview={chartColorsPreview}>
            <ConversionCardBody
              closeButton={
                <IconButton
                  label={translate(locale, "closeApp")}
                  onClick={() => onClose("close-button")}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </IconButton>
              }
              data={data}
              detection={detection}
              error={error}
              loading={loading}
              locale={locale}
              onReorderTarget={onReorderTarget}
              onSourceChange={onSourceChange}
              settingsSaveFailed={settingsSaveFailed}
              targetCurrencies={targetCurrencies}
              targetEditing={targetEditing}
            />
          </ChartColorsProvider>
        </RateHistoryProvider>
      </Card>
    </dialog>
  );
}

type ConversionCardBodyProps = {
  readonly closeButton: ReactNode;
} & Pick<
  ConversionPopupProps,
  | "data"
  | "detection"
  | "error"
  | "loading"
  | "locale"
  | "onReorderTarget"
  | "onSourceChange"
  | "settingsSaveFailed"
  | "targetCurrencies"
  | "targetEditing"
>;

/** Selects exactly one mutually exclusive body state. */
function ConversionCardBody({
  closeButton,
  data,
  detection,
  error,
  loading,
  locale,
  onReorderTarget,
  onSourceChange,
  settingsSaveFailed = false,
  targetCurrencies,
  targetEditing,
}: ConversionCardBodyProps) {
  if (detection === null) {
    return (
      <ConversionCardFrame closeButton={closeButton}>
        {loading ? (
          <ConversionSkeleton locale={locale} />
        ) : error === null ? (
          <p className="text-center text-sm text-muted-foreground">
            {translate(locale, "conversionEmpty")}
          </p>
        ) : (
          <ErrorState locale={locale} />
        )}
      </ConversionCardFrame>
    );
  }
  return (
    <ConversionDetails
      closeButton={closeButton}
      data={data}
      detection={detection}
      error={error}
      loading={loading}
      locale={locale}
      onReorderTarget={onReorderTarget}
      onSourceChange={onSourceChange}
      settingsSaveFailed={settingsSaveFailed}
      targetCurrencies={targetCurrencies}
      targetEditing={targetEditing}
    />
  );
}

interface ConversionDetailsProps {
  readonly closeButton: ReactNode;
  readonly data: ConversionPopupData | null;
  readonly detection: DetectedCurrency;
  readonly error: string | null;
  readonly loading: boolean;
  readonly locale: UiLocale;
  readonly onReorderTarget?: ConversionPopupProps["onReorderTarget"];
  readonly onSourceChange?: ((source: ConversionSource | null) => void) | undefined;
  readonly settingsSaveFailed: boolean;
  readonly targetCurrencies?: readonly CurrencyCode[] | undefined;
  readonly targetEditing?: ConversionTargetEditing | undefined;
}

type RatePresentation = Pick<ConversionPopupData, "isStale" | "sourceTimestamp">;

/**
 * Renders the source amount and ordered conversion results, or the rates against the source
 * currency, behind the same switch as the popup. The base of the rates is this card's source,
 * so changing either changes both without touching the saved settings.
 */
function ConversionDetails({
  closeButton,
  data,
  detection,
  error,
  loading,
  locale,
  onReorderTarget,
  onSourceChange,
  settingsSaveFailed,
  targetCurrencies,
  targetEditing,
}: ConversionDetailsProps) {
  const [amountText, setAmountText] = useState(String(detection.amount));
  const [upperAmountText, setUpperAmountText] = useState(
    formatUpperAmount(detection.upperAmount),
  );
  const [currencyCode, setCurrencyCode] = useState(detection.currencyCode);
  const [view, setView] = useState<RatesScreenView>("converter");
  const checkedViewReference = useRef<HTMLButtonElement>(null);
  const shownView = useRef(view);
  const lastRatePresentation = useRef<RatePresentation | null>(
    data === null
      ? null
      : {
          isStale: data.isStale,
          sourceTimestamp: data.sourceTimestamp,
        },
  );
  const sourceIsValid =
    parseConversionSourceAmount(amountText) !== null &&
    (upperAmountText === undefined ||
      parseConversionSourceAmount(upperAmountText) !== null);
  const sourceResults = useMemo(
    () => data?.results.filter((result) => result.sourceIndex === 0) ?? [],
    [data],
  );
  const isRange = upperAmountText !== undefined;
  const upperResults = useMemo(
    () =>
      isRange
        ? (data?.results.filter((result) => result.sourceIndex === 1) ?? [])
        : undefined,
    [data, isRange],
  );
  const displayedTargetCurrencies = useMemo(
    () => targetCurrencies ?? sourceResults.map((result) => result.toCurrency),
    [sourceResults, targetCurrencies],
  );
  const targetAmounts = useMemo(
    () =>
      createConversionTargetAmounts({
        currencyCodes: displayedTargetCurrencies,
        loading:
          targetCurrencies !== undefined && error === null && (loading || data === null),
        locale,
        results: sourceResults,
        sourceIsValid,
        upperResults,
      }),
    [
      data,
      displayedTargetCurrencies,
      error,
      loading,
      locale,
      sourceIsValid,
      sourceResults,
      targetCurrencies,
      upperResults,
    ],
  );
  const targetFallback = sourceIsValid
    ? getConversionTargetFallback(
        data,
        error,
        loading,
        locale,
        targetCurrencies === undefined,
      )
    : undefined;

  useEffect(() => {
    setAmountText(String(detection.amount));
  }, [detection.amount]);

  useEffect(() => {
    setUpperAmountText(formatUpperAmount(detection.upperAmount));
  }, [detection.upperAmount]);

  useEffect(() => {
    setCurrencyCode(detection.currencyCode);
  }, [detection.currencyCode]);

  useEffect(() => {
    if (data !== null) {
      lastRatePresentation.current = {
        isStale: data.isStale,
        sourceTimestamp: data.sourceTimestamp,
      };
    }
  }, [data]);

  useEffect(() => {
    if (shownView.current === view) {
      return;
    }
    shownView.current = view;
    // A trend opens the rates in place of itself, and the converter focuses its amount when it
    // returns, so focus follows the switch to the screen now shown.
    checkedViewReference.current?.focus({ preventScroll: true });
  }, [view]);

  const ratePresentation = error === null ? (data ?? lastRatePresentation.current) : null;

  const notifySourceChange = (
    nextAmountText: string,
    nextUpperAmountText: string | undefined,
    nextCurrency: CurrencyCode,
  ) => {
    const nextAmount = parseConversionSourceAmount(nextAmountText);
    const nextUpperAmount =
      nextUpperAmountText === undefined
        ? undefined
        : parseConversionSourceAmount(nextUpperAmountText);
    onSourceChange?.(
      nextAmount === null || nextUpperAmount === null
        ? null
        : {
            ...detection,
            amount: nextAmount,
            currencyCode: nextCurrency,
            ...(nextUpperAmount === undefined ? {} : { upperAmount: nextUpperAmount }),
          },
    );
  };
  const changeCurrency = (nextCurrency: CurrencyCode) => {
    setCurrencyCode(nextCurrency);
    notifySourceChange(amountText, upperAmountText, nextCurrency);
  };
  // Stays stable while only the amount changes, so typing does not rerender the target list.
  const renderTargetTrend = useCallback(
    (targetCurrency: CurrencyCode) => (
      <TargetTrend
        currencyCode={targetCurrency}
        favorites={displayedTargetCurrencies}
        locale={locale}
        onOpenRates={() => setView("rates")}
        sourceCurrency={currencyCode}
      />
    ),
    [currencyCode, displayedTargetCurrencies, locale],
  );

  return (
    <ConversionCardFrame
      closeButton={closeButton}
      screenSwitch={
        <RatesScreenSwitch
          checkedItemRef={checkedViewReference}
          locale={locale}
          onValueChange={setView}
          value={view}
        />
      }
    >
      {settingsSaveFailed ? (
        <Alert role="alert" variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{translate(locale, "autoSaveError")}</AlertDescription>
        </Alert>
      ) : null}

      {view === "rates" ? (
        <RatesScreen
          baseCurrency={currencyCode}
          favorites={displayedTargetCurrencies}
          headingLevel={3}
          locale={locale}
          onBaseCurrencyChange={changeCurrency}
          portalled={false}
          rateTime={ratePresentation}
        />
      ) : (
        <ConversionEditor
          amountText={amountText}
          currencyCode={currencyCode}
          locale={locale}
          onAmountTextChange={(nextAmountText) => {
            setAmountText(nextAmountText);
            notifySourceChange(nextAmountText, upperAmountText, currencyCode);
          }}
          onUpperAmountTextChange={(nextUpperAmountText) => {
            setUpperAmountText(nextUpperAmountText);
            notifySourceChange(amountText, nextUpperAmountText, currencyCode);
          }}
          onCurrencyChange={changeCurrency}
          onReorderTarget={onReorderTarget}
          portalled={false}
          renderTargetTrend={renderTargetTrend}
          sourceHeadingLevel={3}
          targetAmounts={targetAmounts}
          targetCurrencies={displayedTargetCurrencies}
          targetEditing={targetEditing}
          targetFallback={targetFallback}
          targetFooter={
            sourceIsValid && ratePresentation !== null ? (
              <RateTimestamp
                isStale={ratePresentation.isStale}
                locale={locale}
                sourceTimestamp={ratePresentation.sourceTimestamp}
              />
            ) : undefined
          }
          targetHeadingLevel={3}
          targetTitle={translate(locale, "convertedHeading")}
          upperAmountText={upperAmountText}
        />
      )}
    </ConversionCardFrame>
  );
}

/** Writes the upper end of a range as the text of its amount field, or nothing for one amount. */
function formatUpperAmount(upperAmount: number | undefined): string | undefined {
  return upperAmount === undefined ? undefined : String(upperAmount);
}

interface ConversionCardFrameProps {
  readonly children: ReactNode;
  readonly closeButton: ReactNode;
  readonly screenSwitch?: ReactNode | undefined;
}

/**
 * Keeps the close button on a row of its own with the screen switch below it, and scrolls only
 * the screen beneath them, like the popup's frame. The dialog caps the card to the space the
 * page leaves, so a tall screen scrolls inside the card instead of leaving the viewport. Both
 * parts pad themselves by the card's 8px, so content scrolls under the card's edges without
 * clipping shadows or focus rings.
 */
function ConversionCardFrame({
  children,
  closeButton,
  screenSwitch,
}: ConversionCardFrameProps) {
  return (
    <>
      <Stack className="shrink-0 p-2" data-slot="conversion-card-header" gap={2}>
        <div className="flex justify-end" data-slot="conversion-card-toolbar">
          {closeButton}
        </div>
        {screenSwitch}
      </Stack>
      <Stack
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
        data-slot="conversion-card-body"
        gap={3}
      >
        {children}
      </Stack>
    </>
  );
}

/** Selects the one non-list target body used for loading, error, or empty data. */
function getConversionTargetFallback(
  data: ConversionPopupData | null,
  error: string | null,
  loading: boolean,
  locale: UiLocale,
  useBoundaryFallback: boolean,
): ReactNode | undefined {
  if (loading && useBoundaryFallback) {
    return <ConversionResultsSkeleton locale={locale} />;
  }
  if (error !== null) {
    return <ErrorState locale={locale} />;
  }
  if (data === null && useBoundaryFallback) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {translate(locale, "conversionEmpty")}
      </p>
    );
  }
  return undefined;
}

type DialogPresentation = "modal" | "popover";

/** Promotes the dialog to the document top layer without making the host page inert. */
function useTopLayerDialog(
  visible: boolean,
  dialogReference: RefObject<HTMLDialogElement | null>,
): void {
  useLayoutEffect(() => {
    if (!visible) {
      return undefined;
    }
    const dialog = dialogReference.current!;
    const presentation = showDialog(dialog);
    return () => hideDialog(dialog, presentation);
  }, [dialogReference, visible]);
}

/** Uses the Popover API first and retains a native-dialog fallback for older browsers. */
function showDialog(dialog: HTMLDialogElement): DialogPresentation {
  if (typeof dialog.showPopover === "function") {
    try {
      dialog.showPopover();
      dialog.focus({ preventScroll: true });
      return "popover";
    } catch {
      dialog.removeAttribute("popover");
    }
  }
  dialog.showModal();
  dialog.focus({ preventScroll: true });
  return "modal";
}

/** Reverses exactly the presentation mechanism used when the dialog was shown. */
function hideDialog(dialog: HTMLDialogElement, presentation: DialogPresentation): void {
  if (presentation === "popover") {
    dialog.hidePopover();
    return;
  }
  dialog.close();
}

/** Wires Escape and outside-pointer dismissal across the open shadow boundary. */
function useDismissableLayer(
  visible: boolean,
  popupReference: RefObject<HTMLElement | null>,
  onClose: (reason: ConversionDismissReason) => void,
): void {
  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose("escape");
      }
    };
    const handlePointerDown = (event: PointerEvent) => {
      const popup = popupReference.current;
      if (popup !== null && !event.composedPath().includes(popup)) {
        onClose("outside-pointer");
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [onClose, popupReference, visible]);
}

/** Preserves the result-list shape while conversion data is loading. */
function ConversionResultsSkeleton({ locale }: { readonly locale: UiLocale }) {
  return (
    <Card aria-label={translate(locale, "loadingConversion")} role="status" spacing="flush">
      <List>
        {[0, 1].map((row) => (
          <ListItem key={row}>
            <ListItemRow>
              <Skeleton className="h-9 w-full" />
            </ListItemRow>
          </ListItem>
        ))}
      </List>
    </Card>
  );
}

/** Preserves the full conversion-card shape before a source is available. */
function ConversionSkeleton({ locale }: { readonly locale: UiLocale }) {
  return (
    <Stack aria-label={translate(locale, "loadingConversion")} gap={3} role="status">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </Stack>
  );
}

/** Presents a localized conversion failure without leaking boundary details. */
function ErrorState({ locale }: { readonly locale: UiLocale }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{translate(locale, "conversionError")}</AlertTitle>
      <AlertDescription className="text-pretty">
        {translate(locale, "conversionRetry")}
      </AlertDescription>
    </Alert>
  );
}
