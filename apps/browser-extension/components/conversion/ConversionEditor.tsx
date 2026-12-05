import type { CurrencyCode } from "@cl/currency";
import { Settings2, X } from "lucide-react";
import {
  createContext,
  memo,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { MAX_FAVORITE_CURRENCIES } from "@/lib/currency";
import type { CurrencyDropPlacement } from "@/lib/currency-order";
import {
  getCurrencyDisplayName,
  getRangeSeparator,
  translate,
  type UiLocale,
} from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ConversionTargetAmount } from "@/components/conversion/conversion-target-amounts";
import { ConvertedAmount, useHeldAmount } from "@/components/conversion/ConvertedAmount";
import { CurrencyValueRow } from "@/components/conversion/CurrencyValueRow";
import { ReorderableCurrencyList } from "@/components/conversion/ReorderableCurrencyList";
import { CurrencyCombobox } from "@/components/currency/CurrencyCombobox";
import { CurrencyIdentity } from "@/components/currency/CurrencyIdentity";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Stack } from "@/components/layout/Stack";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { ListItem } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";

export type { ConversionTargetAmount } from "@/components/conversion/conversion-target-amounts";

export interface ConversionTargetEditing {
  readonly availableCurrencyCodes?: readonly CurrencyCode[] | undefined;
  readonly maximum?: number | undefined;
  readonly onAdd: (currencyCode: CurrencyCode) => void;
  readonly onRemove: (currencyCode: CurrencyCode) => void;
}

interface ConversionEditorProps {
  readonly amountText: string;
  readonly currencyCode: CurrencyCode;
  readonly currencyCodes?: readonly CurrencyCode[] | undefined;
  readonly locale: UiLocale;
  readonly onAmountTextChange: (amountText: string) => void;
  /** Edits the upper end of a range, whose lower end is `amountText`. */
  readonly onUpperAmountTextChange?: ((amountText: string) => void) | undefined;
  readonly onCurrencyChange: (currencyCode: CurrencyCode) => void;
  readonly onReorderTarget?:
    | ((
        sourceCurrency: CurrencyCode,
        targetCurrency: CurrencyCode,
        placement: CurrencyDropPlacement,
      ) => void)
    | undefined;
  readonly portalled?: boolean | undefined;
  /**
   * Adds a trend cell to each target row. Rows then share the widest name's width so the
   * trend cells line up. Keep the callback stable to avoid rerendering the target list.
   */
  readonly renderTargetTrend?: ((currencyCode: CurrencyCode) => ReactNode) | undefined;
  /** Sits at the end of the source heading's row, such as the conversion card's close button. */
  readonly sourceAction?: ReactNode | undefined;
  readonly sourceHeadingLevel?: 2 | 3 | undefined;
  readonly targetAmounts: ReadonlyMap<CurrencyCode, ConversionTargetAmount>;
  readonly targetCurrencies: readonly CurrencyCode[];
  readonly targetEditing?: ConversionTargetEditing | undefined;
  readonly targetFallback?: ReactNode | undefined;
  readonly targetFooter?: ReactNode | undefined;
  readonly targetHeadingLevel?: 2 | 3 | undefined;
  readonly targetTitle: ReactNode;
  /** The upper end of a range, shown in a second amount field below `amountText`. */
  readonly upperAmountText?: string | undefined;
}

const UNAVAILABLE_TARGET_AMOUNT: ConversionTargetAmount = { status: "unavailable" };
const EMPTY_TARGET_AMOUNTS: ReadonlyMap<CurrencyCode, ConversionTargetAmount> = new Map();
const TargetAmountsContext = createContext(EMPTY_TARGET_AMOUNTS);
// Amount cells remount when target editing swaps the list frame; this outlives them.
const ShownTargetAmountsContext = createContext<Set<CurrencyCode> | null>(null);
const TARGET_EDITING_MOTION_SELECTOR = [
  '[data-slot="currency-value-row"]',
  '[data-slot="currency-leading-action"]',
  '[data-slot="currency-trailing-action"]',
  '[data-slot="target-add-reveal"]',
  '[data-slot="target-add-row"]',
].join(",");

type TargetEditingPhase = "active" | "entering" | "exiting" | "inactive";

/** Renders the shared source editor and ordered conversion targets. */
export function ConversionEditor({
  amountText,
  currencyCode,
  currencyCodes,
  locale,
  onAmountTextChange,
  onCurrencyChange,
  onReorderTarget,
  portalled = true,
  renderTargetTrend,
  sourceAction,
  sourceHeadingLevel = 2,
  targetAmounts,
  targetCurrencies,
  targetEditing,
  targetFallback,
  targetFooter,
  targetHeadingLevel = 2,
  targetTitle,
  onUpperAmountTextChange,
  upperAmountText,
}: ConversionEditorProps) {
  const sourceHeadingId = useId();
  const sourceCurrencyId = useId();
  const targetHeadingId = useId();
  const sourceAmountReference = useRef<HTMLInputElement>(null);
  const [targetEditingPhase, setTargetEditingPhase] =
    useState<TargetEditingPhase>("inactive");
  const targetEditingIsRendered =
    targetEditing !== undefined && targetEditingPhase !== "inactive";
  const targetAmountsAreLoading = targetCurrencies.some(
    (targetCurrencyCode) => targetAmounts.get(targetCurrencyCode)?.status === "loading",
  );

  useEffect(() => {
    sourceAmountReference.current!.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (targetEditing === undefined) {
      setTargetEditingPhase("inactive");
    }
  }, [targetEditing]);

  useEffect(() => {
    if (targetEditingPhase !== "entering") {
      return undefined;
    }
    const frame = window.requestAnimationFrame(() => {
      setTargetEditingPhase((current) => (current === "entering" ? "active" : current));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [targetEditingPhase]);

  const toggleTargetEditing = useCallback(() => {
    setTargetEditingPhase((current) => (current === "inactive" ? "entering" : "exiting"));
  }, []);

  const finishTargetEditing = useCallback(() => {
    setTargetEditingPhase("inactive");
  }, []);

  return (
    <Stack gap={3} data-slot="conversion-editor">
      <Stack as="section" aria-labelledby={sourceHeadingId}>
        <SectionHeader
          action={sourceAction}
          headingLevel={sourceHeadingLevel}
          id={sourceHeadingId}
          title={translate(locale, "sourceHeading")}
        />
        <CurrencyValueRow
          amount={
            <SourceAmountFields
              amountText={amountText}
              locale={locale}
              lowerReference={sourceAmountReference}
              onAmountTextChange={onAmountTextChange}
              onUpperAmountTextChange={onUpperAmountTextChange}
              upperAmountText={upperAmountText}
            />
          }
          identity={
            <Card className="overflow-hidden" spacing="flush">
              <Label className="sr-only" htmlFor={sourceCurrencyId}>
                {translate(locale, "sourceCurrency")}
              </Label>
              <CurrencyCombobox
                ariaLabel={translate(locale, "sourceCurrency")}
                contentClassName={portalled ? undefined : "w-64"}
                currencyCodes={currencyCodes}
                id={sourceCurrencyId}
                locale={locale}
                onValueChange={onCurrencyChange}
                placeholder={translate(locale, "targetChoose")}
                portalled={portalled}
                value={currencyCode}
                variant="row"
              />
            </Card>
          }
          currencyCode={currencyCode}
          mode="edit"
        />
      </Stack>

      <Stack
        as="section"
        aria-busy={targetAmountsAreLoading || undefined}
        aria-labelledby={targetHeadingId}
      >
        <SectionHeader
          action={
            <TargetEditingAction
              active={targetEditingIsRendered}
              exiting={targetEditingPhase === "exiting"}
              enabled={targetEditing !== undefined}
              locale={locale}
              onToggle={toggleTargetEditing}
              portalled={portalled}
            />
          }
          headingLevel={targetHeadingLevel}
          id={targetHeadingId}
          title={targetTitle}
        />
        {targetAmountsAreLoading ? (
          <output aria-label={translate(locale, "loadingConversion")} className="sr-only">
            {translate(locale, "loadingConversion")}
          </output>
        ) : null}
        <ConversionTargetArea
          editing={targetEditingIsRendered ? targetEditing : undefined}
          entering={targetEditingPhase === "entering"}
          exiting={targetEditingPhase === "exiting"}
          fallback={targetFallback}
          locale={locale}
          onExitComplete={finishTargetEditing}
          onReorder={targetEditingIsRendered ? onReorderTarget : undefined}
          portalled={portalled}
          renderTrend={renderTargetTrend}
          targetAmounts={targetAmounts}
          targetCurrencies={targetCurrencies}
        />
        {targetFooter}
      </Stack>
    </Stack>
  );
}

/**
 * Edits the source amount, or both ends of a range in two fields, with one error below them
 * that describes whichever field is invalid.
 */
function SourceAmountFields({
  amountText,
  locale,
  lowerReference,
  onAmountTextChange,
  onUpperAmountTextChange,
  upperAmountText,
}: Pick<
  ConversionEditorProps,
  | "amountText"
  | "locale"
  | "onAmountTextChange"
  | "onUpperAmountTextChange"
  | "upperAmountText"
> & { readonly lowerReference: RefObject<HTMLInputElement | null> }) {
  const sourceAmountId = useId();
  const upperAmountId = useId();
  const sourceErrorId = useId();
  const isRange = upperAmountText !== undefined;
  const lowerAmountIsInvalid = parseConversionSourceAmount(amountText) === null;
  const upperAmountIsInvalid =
    isRange && parseConversionSourceAmount(upperAmountText) === null;
  const sourceAmountIsInvalid = lowerAmountIsInvalid || upperAmountIsInvalid;

  return (
    <>
      <Label className="sr-only" htmlFor={sourceAmountId}>
        {translate(locale, isRange ? "sourceLowerAmount" : "sourceAmount")}
      </Label>
      <Card className="overflow-hidden" spacing="field">
        <SourceAmountInput
          className={isRange ? "h-10" : "h-13"}
          errorId={lowerAmountIsInvalid ? sourceErrorId : undefined}
          id={sourceAmountId}
          onChange={onAmountTextChange}
          ref={lowerReference}
          value={amountText}
        />
        {isRange ? (
          // The upper end reads after the lower one, as "500 – 1500" does on the page.
          <div className="flex items-center border-t" data-slot="source-upper-amount">
            <span aria-hidden="true" className="pl-2 text-muted-foreground">
              {getRangeSeparator(locale)}
            </span>
            <Label className="sr-only" htmlFor={upperAmountId}>
              {translate(locale, "sourceUpperAmount")}
            </Label>
            <SourceAmountInput
              className="h-10"
              errorId={upperAmountIsInvalid ? sourceErrorId : undefined}
              id={upperAmountId}
              onChange={onUpperAmountTextChange}
              value={upperAmountText}
            />
          </div>
        ) : null}
      </Card>
      {sourceAmountIsInvalid ? (
        <p className="px-3 pb-2 text-xs text-destructive" id={sourceErrorId}>
          {translate(locale, "sourceAmountInvalid")}
        </p>
      ) : null}
    </>
  );
}

/** Edits one source amount as a borderless number field inside the amount card. */
function SourceAmountInput({
  className,
  errorId,
  id,
  onChange,
  ref,
  value,
}: {
  readonly className: string;
  /** The error that describes this field while its amount is invalid. */
  readonly errorId: string | undefined;
  readonly id: string;
  readonly onChange: ((amountText: string) => void) | undefined;
  readonly ref?: RefObject<HTMLInputElement | null> | undefined;
  readonly value: string;
}) {
  return (
    <Input
      aria-describedby={errorId}
      aria-invalid={errorId !== undefined}
      className={cn(
        "rounded-none border-0 px-2 bg-transparent text-right shadow-none [appearance:textfield] tabular-nums focus-visible:ring-0 dark:bg-transparent",
        "[&::-webkit-inner-spin-button]:m-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:m-0 [&::-webkit-outer-spin-button]:appearance-none",
        className,
      )}
      id={id}
      inputMode="decimal"
      min="0"
      onChange={(event) => onChange?.(event.target.value)}
      ref={ref}
      step="any"
      type="number"
      value={value}
    />
  );
}

/** Switches the target section between its normal and explicitly editable states. */
function TargetEditingAction({
  active,
  enabled,
  exiting,
  locale,
  onToggle,
  portalled,
}: {
  readonly active: boolean;
  readonly enabled: boolean;
  readonly exiting: boolean;
  readonly locale: UiLocale;
  readonly onToggle: () => void;
  readonly portalled: boolean;
}) {
  if (!enabled) {
    return null;
  }
  const messageKey = active ? "finishTargetEditing" : "editTargets";

  return (
    <HoverTooltip content={translate(locale, messageKey)} portalled={portalled}>
      <IconButton
        aria-disabled={exiting || undefined}
        aria-pressed={active}
        label={translate(locale, messageKey)}
        onClick={exiting ? undefined : onToggle}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        {active ? <X aria-hidden="true" /> : <Settings2 aria-hidden="true" />}
      </IconButton>
    </HoverTooltip>
  );
}

interface ConversionTargetAreaProps {
  readonly editing?: ConversionTargetEditing | undefined;
  readonly entering: boolean;
  readonly exiting: boolean;
  readonly fallback?: ReactNode | undefined;
  readonly locale: UiLocale;
  readonly onExitComplete: () => void;
  readonly onReorder?: ConversionEditorProps["onReorderTarget"];
  readonly portalled: boolean;
  readonly renderTrend: ConversionEditorProps["renderTargetTrend"];
  readonly targetAmounts: ReadonlyMap<CurrencyCode, ConversionTargetAmount>;
  readonly targetCurrencies: readonly CurrencyCode[];
}

/** Joins editable target rows and their add control inside one list frame. */
function ConversionTargetArea({
  editing,
  entering,
  exiting,
  fallback,
  locale,
  onExitComplete,
  onReorder,
  portalled,
  renderTrend,
  targetAmounts,
  targetCurrencies,
}: ConversionTargetAreaProps) {
  const isJoined = editing !== undefined && fallback === undefined;
  const shownTargetAmounts = useRef(new Set<CurrencyCode>());
  const content = fallback ?? (
    <ConversionTargetList
      locale={locale}
      onRemove={editing?.onRemove}
      onReorder={onReorder}
      portalled={portalled}
      renderTrend={renderTrend}
      targetCurrencies={targetCurrencies}
    />
  );

  return (
    <TargetAmountsContext.Provider value={targetAmounts}>
      <ShownTargetAmountsContext.Provider value={shownTargetAmounts.current}>
        {editing === undefined ? (
          fallback === undefined ? (
            <Card className="overflow-hidden" spacing="flush">
              {content}
            </Card>
          ) : (
            content
          )
        ) : (
          <EditableConversionTargets
            editing={editing}
            entering={entering}
            exiting={exiting}
            isJoined={isJoined}
            locale={locale}
            onExitComplete={onExitComplete}
            portalled={portalled}
            targetCurrencies={targetCurrencies}
          >
            {content}
          </EditableConversionTargets>
        )}
      </ShownTargetAmountsContext.Provider>
    </TargetAmountsContext.Provider>
  );
}

interface EditableConversionTargetsProps {
  readonly children: ReactNode;
  readonly editing: ConversionTargetEditing;
  readonly entering: boolean;
  readonly exiting: boolean;
  readonly isJoined: boolean;
  readonly locale: UiLocale;
  readonly onExitComplete: () => void;
  readonly portalled: boolean;
  readonly targetCurrencies: readonly CurrencyCode[];
}

/** Retains edit-only controls while their entrance or exit motion is visible. */
function EditableConversionTargets({
  children,
  editing,
  entering,
  exiting,
  isJoined,
  locale,
  onExitComplete,
  portalled,
  targetCurrencies,
}: EditableConversionTargetsProps) {
  const editingMotionRoot = useRef<HTMLDivElement>(null);
  useTargetEditingExitCompletion(editingMotionRoot, exiting, onExitComplete);
  const canAddTarget =
    targetCurrencies.length < (editing.maximum ?? MAX_FAVORITE_CURRENCIES);
  const content = (
    <>
      {children}
      {canAddTarget ? (
        <ConversionTargetAdder
          editing={editing}
          embedded={isJoined}
          locale={locale}
          portalled={portalled}
          targetCurrencies={targetCurrencies}
        />
      ) : null}
    </>
  );

  return (
    <div className="contents" ref={editingMotionRoot}>
      {isJoined ? (
        <Card
          className={cn("overflow-hidden", exiting && "pointer-events-none")}
          data-slot="target-editing-list"
          data-target-editing-motion={entering ? "entering" : undefined}
          data-target-editing-state={exiting ? "exiting" : "active"}
          spacing="flush"
        >
          {content}
        </Card>
      ) : (
        <Stack
          className={cn(exiting && "pointer-events-none")}
          data-target-editing-motion={entering ? "entering" : undefined}
          data-target-editing-state={exiting ? "exiting" : "active"}
          gap={2}
        >
          {content}
        </Stack>
      )}
    </div>
  );
}

/** Keeps edit-only DOM mounted until its actual CSS transitions have settled. */
function useTargetEditingExitCompletion(
  editingMotionRoot: RefObject<HTMLDivElement | null>,
  exiting: boolean,
  onExitComplete: () => void,
): void {
  useEffect(() => {
    if (!exiting) {
      return undefined;
    }
    const motionElements = editingMotionRoot.current!.querySelectorAll<HTMLElement>(
      TARGET_EDITING_MOTION_SELECTOR,
    );
    const transitions = [...motionElements].flatMap(readElementAnimations);
    let cancelled = false;
    void Promise.allSettled(transitions.map((transition) => transition.finished)).then(
      () => {
        if (!cancelled) {
          onExitComplete();
        }
        return undefined;
      },
    );
    return () => {
      cancelled = true;
    };
  }, [editingMotionRoot, exiting, onExitComplete]);
}

/** Reads only direct CSS transitions from known edit-motion elements. */
function readElementAnimations(element: HTMLElement): readonly Animation[] {
  return typeof element.getAnimations === "function" ? element.getAnimations() : [];
}

interface ConversionTargetListProps {
  readonly locale: UiLocale;
  readonly onRemove?: ((currencyCode: CurrencyCode) => void) | undefined;
  readonly onReorder?: ConversionEditorProps["onReorderTarget"];
  readonly portalled: boolean;
  readonly renderTrend: ConversionEditorProps["renderTargetTrend"];
  readonly targetCurrencies: readonly CurrencyCode[];
}

/** Keeps target identities stable while amount cells receive calculation updates. */
const ConversionTargetList = memo(function ConversionTargetList({
  locale,
  onRemove,
  onReorder,
  portalled,
  renderTrend,
  targetCurrencies,
}: ConversionTargetListProps) {
  return (
    <ReorderableCurrencyList
      ariaLabel={translate(locale, "targetsHeading")}
      deleteDisabled={(_currencyCode, _index, activeItemCount) => activeItemCount === 1}
      getCurrencyCode={(currencyCode) => currencyCode}
      isDeletable={onRemove !== undefined}
      isDraggable={onReorder !== undefined}
      items={targetCurrencies}
      locale={locale}
      onDelete={onRemove}
      onReorder={onReorder}
      portalled={portalled}
      renderItem={(currencyCode, _index, actions) =>
        renderConversionTargetValueRow({
          ...actions,
          currencyCode,
          freezeAmount: actions.isDeleting,
          locale,
          renderTrend,
          targetCurrencies,
        })
      }
    />
  );
});

interface ConversionTargetValueRowOptions {
  readonly currencyCode: CurrencyCode;
  readonly freezeAmount: boolean;
  readonly leadingAction?: ReactNode | undefined;
  readonly locale: UiLocale;
  readonly renderTrend: ConversionEditorProps["renderTargetTrend"];
  readonly targetCurrencies: readonly CurrencyCode[];
  readonly trailingAction?: ReactNode | undefined;
}

/** Builds one display-mode currency value with its optional management actions. */
function renderConversionTargetValueRow({
  currencyCode,
  freezeAmount,
  leadingAction,
  locale,
  renderTrend,
  targetCurrencies,
  trailingAction,
}: ConversionTargetValueRowOptions): ReactNode {
  const identity = (
    <CurrencyIdentity
      currencyCode={currencyCode}
      description={getCurrencyDisplayName(currencyCode, locale)}
    />
  );
  return (
    <CurrencyValueRow
      amount={
        <ConversionTargetAmountView
          currencyCode={currencyCode}
          freeze={freezeAmount}
          locale={locale}
        />
      }
      identity={
        renderTrend === undefined ? (
          identity
        ) : (
          <AlignedTargetIdentity
            currencyCode={currencyCode}
            identity={identity}
            locale={locale}
            targetCurrencies={targetCurrencies}
          />
        )
      }
      currencyCode={currencyCode}
      leadingAction={leadingAction}
      mode="display"
      trailingAction={trailingAction}
      trend={renderTrend?.(currencyCode)}
    />
  );
}

/**
 * Stacks invisible copies of every target's identity under the visible one, so each row's
 * name column is as wide as the widest name and the following cells line up across rows.
 */
function AlignedTargetIdentity({
  currencyCode,
  identity,
  locale,
  targetCurrencies,
}: {
  readonly currencyCode: CurrencyCode;
  readonly identity: ReactNode;
  readonly locale: UiLocale;
  readonly targetCurrencies: readonly CurrencyCode[];
}) {
  return (
    <span className="grid" data-slot="aligned-currency-identity">
      <span className="col-start-1 row-start-1 min-w-0">{identity}</span>
      {targetCurrencies
        .filter((otherCurrencyCode) => otherCurrencyCode !== currencyCode)
        .map((otherCurrencyCode) => (
          <span
            aria-hidden="true"
            className="invisible col-start-1 row-start-1 h-0 min-w-0 overflow-hidden"
            data-slot="currency-identity-sizer"
            key={otherCurrencyCode}
          >
            <CurrencyIdentity
              currencyCode={otherCurrencyCode}
              description={getCurrencyDisplayName(otherCurrencyCode, locale)}
            />
          </span>
        ))}
    </span>
  );
}

/** Renders only the amount cell when conversion state changes. */
function ConversionTargetAmountView({
  currencyCode,
  freeze,
  locale,
}: {
  readonly currencyCode: CurrencyCode;
  readonly freeze: boolean;
  readonly locale: UiLocale;
}) {
  const targetAmounts = useContext(TargetAmountsContext);
  const currentAmount = targetAmounts.get(currencyCode) ?? UNAVAILABLE_TARGET_AMOUNT;
  const frozenAmount = useRef(currentAmount);

  useEffect(() => {
    if (!freeze) {
      frozenAmount.current = currentAmount;
    }
  }, [currentAmount, freeze]);

  const amount = freeze ? frozenAmount.current : currentAmount;
  const convertedAmount = amount.status === "converted" ? amount : null;
  // The card keeps its last amount through placeholder and unavailable states, as before.
  const held = useHeldAmount(
    convertedAmount,
    amount.status === "loading" ? "pending" : "idle",
  );
  const rollIn = useFirstAppearance(currencyCode, held.amount !== null);

  if (held.amount !== null) {
    return (
      <ConvertedAmount
        amount={held.amount}
        busyLabel={held.held ? translate(locale, "loadingConversion") : undefined}
        rollIn={rollIn}
      />
    );
  }
  if (amount.status === "loading") {
    return (
      <>
        <span className="sr-only">{translate(locale, "loadingConversion")}</span>
        <Skeleton aria-hidden="true" className="h-5 w-16" />
      </>
    );
  }
  if (amount.status === "placeholder") {
    return <span className="text-muted-foreground">-</span>;
  }
  return (
    <span className="text-xs text-muted-foreground">
      {translate(locale, "conversionUnavailable")}
    </span>
  );
}

/** Rolls a target amount in only the first time it appears while the editor stays open. */
function useFirstAppearance(currencyCode: CurrencyCode, visible: boolean): boolean {
  const shownTargetAmounts = useContext(ShownTargetAmountsContext);
  const [firstAppearance] = useState(() => shownTargetAmounts?.has(currencyCode) !== true);

  useEffect(() => {
    if (visible) {
      shownTargetAmounts?.add(currencyCode);
    }
  }, [currencyCode, shownTargetAmounts, visible]);

  return firstAppearance;
}

/** Reveals the remaining currency choices while target editing is active. */
function ConversionTargetAdder({
  editing,
  embedded,
  locale,
  portalled,
  targetCurrencies,
}: {
  readonly editing: ConversionTargetEditing;
  readonly embedded: boolean;
  readonly locale: UiLocale;
  readonly portalled: boolean;
  readonly targetCurrencies: readonly CurrencyCode[];
}) {
  const selectId = useId();

  return (
    <div
      className="grid grid-rows-[1fr] overflow-hidden motion-safe:transition-[grid-template-rows] motion-safe:duration-300 motion-safe:ease-in-out"
      data-slot="target-add-reveal"
    >
      <div className="min-h-0 overflow-hidden" data-slot="target-add-clip">
        <TargetAdderSurface embedded={embedded}>
          <ListItem
            className="flex w-full items-center motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-in-out"
            data-slot="target-add-row"
            dividerVisibility={
              embedded && targetCurrencies.length > 0 ? "visible" : "hidden"
            }
          >
            <Label className="sr-only" htmlFor={selectId}>
              {translate(locale, "addTarget")}
            </Label>
            <CurrencyCombobox
              ariaLabel={translate(locale, "addTarget")}
              contentClassName={portalled ? undefined : "w-64"}
              currencyCodes={editing.availableCurrencyCodes}
              disabledCurrencyCodes={targetCurrencies}
              id={selectId}
              locale={locale}
              onValueChange={editing.onAdd}
              placeholder={translate(locale, "addTarget")}
              portalled={portalled}
              value={null}
              variant="row"
            />
          </ListItem>
        </TargetAdderSurface>
      </div>
    </div>
  );
}

/** Gives the add row its own card only when it is not joined to the target list. */
function TargetAdderSurface({
  children,
  embedded,
}: {
  readonly children: ReactNode;
  readonly embedded: boolean;
}) {
  return embedded ? (
    children
  ) : (
    <Card className="overflow-hidden" spacing="flush">
      {children}
    </Card>
  );
}

/** Parses an editable amount without accepting empty, non-finite, or zero values. */
export function parseConversionSourceAmount(amountText: string): number | null {
  const amount = Number(amountText);
  return amountText.trim().length > 0 && Number.isFinite(amount) && amount > 0
    ? amount
    : null;
}
