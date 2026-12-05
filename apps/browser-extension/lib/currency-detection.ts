import {
  currencyMinorUnits,
  type CurrencyCode,
  type CurrencyMinorUnit,
} from "@cl/currency";
import {
  getCurrencyCodes,
  getCurrencyMetadata,
  getCurrencySymbolDefinition,
  getCurrencySymbolDefinitions,
} from "@/lib/currency";
import {
  getCurrencyLocalNameDefinition,
  getCurrencyLocalNameDefinitions,
} from "@/lib/currency-local-names";
import {
  getMagnitudeTokens,
  resolveMagnitude,
  type Magnitude,
} from "@/lib/amount-magnitudes";

export const MAX_DETECTED_AMOUNTS = 3;

const MAX_SELECTION_LENGTH = 1_000;
// Separators include Swiss apostrophes ("1'099") and fullwidth punctuation ("\uFF11\uFF0C\uFF10\uFF10\uFF10").
const NUMBER_SOURCE = String.raw`\p{Nd}+(?:[.,\u00A0\u202F\u2009 '\u2019\u02BC\uFF0C\uFF0E]\p{Nd}+)*`;
// Scripts that join words without spaces, so a neighboring letter does not extend a token.
const UNSPACED_SCRIPT_SOURCE = String.raw`[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]`;
// Enough for Korean amounts that combine six magnitudes, such as "1조 2천억 3천만 4천".
const MAX_ADDITIONAL_MAGNITUDES = 8;
const MAGNITUDE_SOURCE = buildMagnitudeSource();
// A number optionally followed by magnitudes, such as "5", "1.5 million", or "3億5000万".
// The bounded repetition keeps backtracking linear for long selections that repeat a magnitude.
// A spaced remainder is joined only after a magnitude such as "万", so "1万 5000" stays one amount
// while the number in "$5 million 2024" stays separate.
const AMOUNT_SOURCE = String.raw`${NUMBER_SOURCE}(?:\s?${MAGNITUDE_SOURCE}(?:\s?(?:${NUMBER_SOURCE}\s?)?${MAGNITUDE_SOURCE}){0,${MAX_ADDITIONAL_MAGNITUDES}}(?:(?:(?<=${UNSPACED_SCRIPT_SOURCE})\s)?${NUMBER_SOURCE})?)?`;
const AMOUNT_PART_PATTERN = new RegExp(`(${NUMBER_SOURCE})|(${MAGNITUDE_SOURCE})`, "gu");
// The main part of "£3 20p" or "1,234 dollars and 5 cents" allows only three-digit groups,
// so a space before the minor amount is not read as grouping. The lookahead keeps "$50 cents"
// from being split into a main 5 and a minor 0.
const INTEGER_SOURCE = String.raw`\p{Nd}+(?:[.,\u00A0\u202F\u2009 '\u2019\u02BC\uFF0C\uFF0E]\p{Nd}{3})*(?!\p{Nd})`;
const COMPOUND_SEPARATOR_SOURCE = String.raw`(?:\s*[,&]\s*|\s+and\s+|\s*)`;
const minorUnitByName = new Map(currencyMinorUnits.map((unit) => [unit.name, unit]));
const MINOR_UNIT_SOURCE = buildMinorUnitSource(currencyMinorUnits);
const STANDALONE_MINOR_UNIT_SOURCE = buildMinorUnitSource(
  currencyMinorUnits.filter((unit) => !unit.compoundOnly),
);
// Compound patterns are large, so they run only when a selection contains a number before a minor unit.
const MINOR_UNIT_PRESENCE_PATTERN = new RegExp(
  String.raw`\p{Nd}\s*(?:${MINOR_UNIT_SOURCE})`,
  "u",
);
const GROUPING_SEPARATOR_PATTERN = /^[.,\u00A0\u202F\u2009 ]$/u;
const GROUPING_SPACE_PATTERN = /[\u00A0\u202F\u2009 ]/gu;
const APOSTROPHE_PATTERN = /['\u2019\u02BC]/gu;
// An apostrophe only groups thousands, and the decimal mark may be either "." or ",".
const APOSTROPHE_GROUPED_PATTERN = /^\d{1,3}(?:'\d{3})+(?:[.,]\d+)?$/u;
// Indian grouping, as in "12,34,567", puts two-digit groups above the last three digits.
const LAKH_GROUPED_PATTERN = /^\d{1,2}(?:,\d{2})+,\d{3}$/u;
// South Asian currencies whose prices use lakh grouping.
const LAKH_GROUPING_CURRENCIES: ReadonlySet<CurrencyCode> = new Set([
  "BDT",
  "INR",
  "LKR",
  "NPR",
  "PKR",
]);
const WORD_CHARACTER_PATTERN = /[\p{L}\p{N}_]/u;
const WHITESPACE_PATTERN = /\s/u;
const FOLLOWING_WORD_PATTERN = /^\s*\p{L}/u;
const PERCENT_FOLLOWING_PATTERN = /^\s*[%％]/u;
// A price never starts with a zero before another digit, but a model number such as "AUD008" does.
const ZERO_PADDED_PATTERN = /^0\d/u;
const YEAR_PATTERN = /^(?:19|20)\d{2}$/u;
// Minus signs, including ▲ and △ that Japanese accounting writes before a negative amount.
const MINUS_SIGN_PATTERN = /[-\u2212\uFF0D\u25B2\u25B3]/u;
const HYPHEN_PATTERN = /[-\uFF0D]/u;
// A single capital attached to a number, as in "25K", abbreviates a magnitude rather than a currency.
const SINGLE_LETTER_SYMBOL_PATTERN = /^[A-Z]$/u;
// Symbols that are also common abbreviations, as in "5 QR codes", only end a phrase after a space.
const PHRASE_END_SYMBOLS: ReadonlySet<string> = new Set(["KD", "QR", "SR"]);
const DIGIT_PATTERN = /\p{N}/u;
const KATAKANA_PATTERN = /\p{Script_Extensions=Katakana}/u;
const UNSPACED_SCRIPT_PATTERN = new RegExp(UNSPACED_SCRIPT_SOURCE, "u");
const COUNTRY_CODE_DOMAIN_PATTERN = /^[a-z]{2}$/u;
// Country-code domains that the ISO region code does not spell, such as ".uk" for GB.
const DOMAIN_REGION_ALIASES: Readonly<Record<string, string>> = { uk: "GB" };
// Country-code domains that sites outside the country use as generic ones, as in "github.io",
// so they hint at the country only under a second-level domain such as ".com.co".
const GENERIC_COUNTRY_CODE_DOMAINS: ReadonlySet<string> = new Set([
  "ac",
  "ai",
  "cc",
  "co",
  "fm",
  "gg",
  "io",
  "la",
  "ly",
  "me",
  "ms",
  "nu",
  "sh",
  "so",
  "tk",
  "to",
  "tv",
  "vc",
  "ws",
]);
const COUNTRY_SECOND_LEVEL_DOMAINS: ReadonlySet<string> = new Set([
  "ac",
  "co",
  "com",
  "edu",
  "gov",
  "net",
  "org",
]);
const DECIMAL_DIGIT_SETS = [
  "0123456789",
  "٠١٢٣٤٥٦٧٨٩",
  "۰۱۲۳۴۵۶۷۸۹",
  "०१२३४५६७८९",
  "০১২৩৪৫৬৭৮৯",
  "༠༡༢༣༤༥༦༧༨༩",
  "၀၁၂၃၄၅၆၇၈၉",
  "０１２３４５６７８９",
] as const;

export interface DetectedCurrency {
  readonly amount: number;
  readonly currencyCode: CurrencyCode;
  readonly originalText: string;
  readonly index: number;
}

export interface CurrencyDetectionOptions {
  readonly symbolOverrides?: Readonly<Record<string, CurrencyCode>> | undefined;
  readonly pageLocale?: string | undefined;
  readonly browserLocale?: string | undefined;
  /** Host name of the page, whose country-code domain hints at the region after the page language. */
  readonly pageHostname?: string | undefined;
}

interface NumberSeparators {
  readonly decimal: string;
  readonly group: string;
}

/** Grouping conventions that depend on the detected currency rather than the locale. */
interface NumberStyle {
  /** Accepts Indian grouping such as "1,24,990". */
  readonly lakhGrouping: boolean;
  /** Reads one separator before three digits as grouping, since the currency has no decimals. */
  readonly wholeUnits: boolean;
}

const DEFAULT_NUMBER_STYLE: NumberStyle = { lakhGrouping: false, wholeUnits: false };

type Placement = "currency-before" | "currency-after";
type MainTokenKind = "code" | "local-name" | "symbol";
type TokenKind = MainTokenKind | "minor-unit";

interface DetectionPattern {
  readonly regex: RegExp;
  readonly placement: Placement;
  readonly tokenKind: TokenKind;
  /** Whether a minor unit follows the amount, as in "CAD 50 cents", so the main token qualifies it. */
  readonly qualifiesMinorUnit?: boolean;
}

interface ScaledTerm {
  readonly value: string;
  readonly exponent: number;
}

interface ScaledAmountState {
  readonly completedTerms: ScaledTerm[];
  groupTerms: ScaledTerm[];
  pendingNumber: string | null;
  lastGroupExponent: number;
  lastWithinGroupExponent: number;
  /** Whether the last within-group magnitude was a spaced word such as "thousand". */
  lastWithinGroupSpaced: boolean;
}

interface CandidateDetection extends DetectedCurrency {
  readonly amountStart: number;
  readonly amountEnd: number;
  /**
   * Whether a minus sign precedes the amount. Negative amounts cannot be converted, and dropping
   * the sign would show a loss as a gain, so the span is accepted only to hide its fragments,
   * such as "50 cents" in "-$5 and 50 cents", and is then left out.
   */
  readonly negated: boolean;
}

const detectionPatterns = buildDetectionPatterns();
const compoundPatterns = buildCompoundPatterns();

/**
 * Detects at most three monetary amounts in source order for pure parsing callers.
 * Locale hints only influence ambiguous separators, symbols, and local names.
 * The function has no browser-state dependency.
 */
export function detectCurrencies(
  text: string,
  options: CurrencyDetectionOptions = {},
): DetectedCurrency[] {
  const source = text.slice(0, MAX_SELECTION_LENGTH);
  const activeCompoundPatterns = MINOR_UNIT_PRESENCE_PATTERN.test(source)
    ? compoundPatterns
    : [];
  const detections = [
    ...activeCompoundPatterns.flatMap((pattern) =>
      collectCompoundMatches(source, pattern, options),
    ),
    ...detectionPatterns.flatMap((pattern) =>
      collectPatternMatches(source, pattern, options),
    ),
  ];
  const orderedDetections = detections.toSorted(
    (left, right) =>
      left.amountStart - right.amountStart || right.amountEnd - left.amountEnd,
  );
  const acceptedDetections: CandidateDetection[] = [];

  // Pattern priority breaks ties, and the longest amount wins over overlapping fragments such as "5" in "$5K".
  for (const detection of orderedDetections) {
    const previous = acceptedDetections.at(-1);
    if (previous === undefined || detection.amountStart >= previous.amountEnd) {
      acceptedDetections.push(detection);
    }
  }

  return acceptedDetections
    .filter((detection) => !detection.negated)
    .slice(0, MAX_DETECTED_AMOUNTS)
    .map(toDetectedCurrency);
}

/** Parses US, European, and space-grouped amount text using optional locale hints. */
export function parseMoneyAmount(
  amountText: string,
  options: Pick<CurrencyDetectionOptions, "pageLocale" | "browserLocale"> = {},
): number | null {
  const normalizedNumber = normalizeMoneyNumber(amountText, options);
  if (normalizedNumber === null) {
    return null;
  }

  const amount = Number(normalizedNumber);
  return Number.isFinite(amount) ? amount : null;
}

/**
 * Builds the magnitude alternation, requiring a word boundary after spaced words.
 * The boundary appears once per group because each Unicode property class enlarges the
 * compiled pattern, and repeating it per token made the first detection take about a second.
 */
function buildMagnitudeSource(): string {
  const tokens = getMagnitudeTokens().toSorted(
    (left, right) => right.token.length - left.token.length,
  );
  const spacedSource = tokens
    .filter(({ spaced }) => spaced)
    .map(({ token, attachedToNumber }) =>
      attachedToNumber
        ? String.raw`(?<=\p{Nd})${escapeRegularExpression(token)}`
        : escapeRegularExpression(token),
    )
    .join("|");
  const attachedSource = tokens
    .filter(({ spaced }) => !spaced)
    .map(({ token }) => escapeRegularExpression(token))
    .join("|");
  // A spaced word may still touch an unspaced script, as in "5k円".
  return String.raw`(?:(?:${spacedSource})(?!(?!${UNSPACED_SCRIPT_SOURCE})[\p{L}\p{M}\p{N}_])|${attachedSource})`;
}

/** Converts separator-grouped amount text into a dot-decimal string without rounding. */
function normalizeMoneyNumber(
  amountText: string,
  options: Pick<CurrencyDetectionOptions, "pageLocale" | "browserLocale">,
  style: NumberStyle = DEFAULT_NUMBER_STYLE,
): string | null {
  const normalized = normalizeNumberCharacters(amountText);
  if (normalized.includes("'")) {
    return normalizeApostropheGroupedNumber(normalized);
  }
  if (!/^\d+(?:[., ]\d+)*$/u.test(normalized)) {
    return null;
  }

  const separators = getPreferredNumberSeparators(options);
  const decimalSeparator = determineDecimalSeparator(normalized, separators, style);
  if (decimalSeparator === undefined) {
    return null;
  }

  return normalizeGroupedNumber(normalized, decimalSeparator, style);
}

/** Converts digits and separators to ASCII, so "１，０００" and "1’099" use "," and "'". */
function normalizeNumberCharacters(amountText: string): string {
  return normalizeDecimalDigits(amountText)
    .replace(GROUPING_SPACE_PATTERN, " ")
    .replace(APOSTROPHE_PATTERN, "'")
    .replaceAll("，", ",")
    .replaceAll("．", ".");
}

/** Reads Swiss grouping such as "1'099.50", where an apostrophe only separates thousands. */
function normalizeApostropheGroupedNumber(amountText: string): string | null {
  return APOSTROPHE_GROUPED_PATTERN.test(amountText)
    ? amountText.replaceAll("'", "").replace(",", ".")
    : null;
}

/**
 * Parses an amount that may contain magnitudes, such as "1.5 million" or "3億5千万".
 * Group magnitudes must descend, and within-group magnitudes must descend inside a group.
 */
function parseScaledAmount(
  amountText: string,
  options: CurrencyDetectionOptions,
  currencyCode: CurrencyCode,
  isMinorAmount: boolean,
): number | null {
  const language = getPrimaryLanguage(options);
  const parts = [...amountText.matchAll(AMOUNT_PART_PATTERN)];
  // A magnitude keeps a decimal meaningful, as in "1.234億", and so does a minor unit, as in
  // "1.500銭", so only a bare main-unit number is regrouped.
  const style = getNumberStyle(currencyCode, !isMinorAmount && parts.length === 1);
  const state: ScaledAmountState = {
    completedTerms: [],
    groupTerms: [],
    pendingNumber: null,
    lastGroupExponent: Number.POSITIVE_INFINITY,
    lastWithinGroupExponent: Number.POSITIVE_INFINITY,
    lastWithinGroupSpaced: false,
  };

  for (const [, numberText, magnitudeText] of parts) {
    if (numberText !== undefined) {
      state.pendingNumber = normalizeMoneyNumber(numberText, options, style);
      if (state.pendingNumber === null) {
        return null;
      }
    } else if (!applyMagnitude(state, resolveMagnitude(magnitudeText!, language))) {
      return null;
    }
  }

  if (state.pendingNumber !== null) {
    if (!isBelowSmallestTerm(state, state.pendingNumber)) {
      return null;
    }
    state.groupTerms.push({ value: state.pendingNumber, exponent: 0 });
  }

  // Exponent notation shifts the decimal point exactly, so "1.1" and 8 become 110000000.
  const amount = [...state.completedTerms, ...state.groupTerms].reduce(
    (sum, term) => sum + Number(`${term.value}e${term.exponent}`),
    0,
  );
  return Number.isFinite(amount) ? amount : null;
}

/** Checks that a trailing remainder fits below the last magnitude, so "1万20000" is rejected. */
function isBelowSmallestTerm(state: ScaledAmountState, remainder: string): boolean {
  const terms = [...state.completedTerms, ...state.groupTerms];
  if (terms.length === 0) {
    return true;
  }
  const smallestExponent = Math.min(...terms.map((term) => term.exponent));
  return Number(remainder) < Number(`1e${smallestExponent}`);
}

/** Applies one magnitude to the pending number, returning false for an out-of-order amount. */
function applyMagnitude(state: ScaledAmountState, magnitude: Magnitude): boolean {
  if (magnitude.rank === "within-group") {
    if (
      state.pendingNumber === null ||
      magnitude.exponent >= state.lastWithinGroupExponent ||
      magnitude.exponent >= state.lastGroupExponent
    ) {
      return false;
    }
    state.groupTerms.push({ value: state.pendingNumber, exponent: magnitude.exponent });
    state.lastWithinGroupExponent = magnitude.exponent;
    state.lastWithinGroupSpaced = magnitude.spaced;
    state.pendingNumber = null;
    return true;
  }

  if (state.pendingNumber !== null) {
    if (state.groupTerms.length > 0 && !isGroupRemainder(state, state.pendingNumber)) {
      return false;
    }
    state.groupTerms.push({ value: state.pendingNumber, exponent: 0 });
  }
  if (state.groupTerms.length === 0 || magnitude.exponent >= state.lastGroupExponent) {
    return false;
  }
  state.completedTerms.push(
    ...state.groupTerms.map((term) => ({
      value: term.value,
      exponent: term.exponent + magnitude.exponent,
    })),
  );
  state.groupTerms = [];
  state.pendingNumber = null;
  state.lastGroupExponent = magnitude.exponent;
  state.lastWithinGroupExponent = Number.POSITIVE_INFINITY;
  return true;
}

/**
 * Checks whether a number fills the digits below an unspaced within-group unit, as 800 does in
 * "2千800万", so the group magnitude scales both. A spaced word, as in "5 thousand 3 million",
 * would scale the number twice, and a shorter number, as in "1千5万", may omit a unit such as 百.
 */
function isGroupRemainder(state: ScaledAmountState, numberText: string): boolean {
  return (
    !state.lastWithinGroupSpaced &&
    /^\d+$/u.test(numberText) &&
    numberText.length === state.lastWithinGroupExponent
  );
}

/** Chooses grouping rules for a currency, regrouping decimals only for a bare number. */
function getNumberStyle(currencyCode: CurrencyCode, isBareNumber: boolean): NumberStyle {
  return {
    lakhGrouping: LAKH_GROUPING_CURRENCIES.has(currencyCode),
    wholeUnits: isBareNumber && getCurrencyMetadata(currencyCode).minorUnit === 0,
  };
}

/** Returns the language of the first valid locale hint for long-scale magnitudes. */
function getPrimaryLanguage(options: CurrencyDetectionOptions): string | undefined {
  for (const locale of [options.pageLocale, options.browserLocale]) {
    if (locale === undefined || locale.length === 0) {
      continue;
    }

    try {
      return new Intl.Locale(locale).language;
    } catch {
      // An invalid page locale is only a hint, so the browser locale may still be used.
    }
  }

  return undefined;
}

/** Creates code, symbol, local-name, and minor-unit patterns with longest tokens first. */
function buildDetectionPatterns(): DetectionPattern[] {
  const sources = buildMainTokenSources();

  return [
    // An explicit currency before a minor amount, as in "CAD 50 cents", wins over the minor unit alone.
    ...(["code", "local-name", "symbol"] as const).map((tokenKind) => ({
      regex: new RegExp(
        `(${sources[tokenKind]})\\s*(${AMOUNT_SOURCE})\\s*(${STANDALONE_MINOR_UNIT_SOURCE})`,
        "gu",
      ),
      placement: "currency-before" as const,
      tokenKind,
      qualifiesMinorUnit: true,
    })),
    // A minor unit may start with a local name, so "20 euro cents" must win over "20 euro".
    createDetectionPattern(STANDALONE_MINOR_UNIT_SOURCE, "currency-after", "minor-unit"),
    createDetectionPattern(sources.code, "currency-before", "code"),
    createDetectionPattern(sources.code, "currency-after", "code"),
    createDetectionPattern(sources["local-name"], "currency-before", "local-name"),
    createDetectionPattern(sources["local-name"], "currency-after", "local-name"),
    createDetectionPattern(sources.symbol, "currency-before", "symbol"),
    createDetectionPattern(sources.symbol, "currency-after", "symbol"),
  ];
}

/**
 * Creates patterns for a main amount followed by one or two minor amounts, as in
 * "$5 and 50 cents" or "3元5角2分". The groups are the main token and amount in written order,
 * then each minor amount and unit.
 */
function buildCompoundPatterns(): DetectionPattern[] {
  const sources = buildMainTokenSources();
  const minorPartSource = `${COMPOUND_SEPARATOR_SOURCE}(\\p{Nd}+)\\s*(${MINOR_UNIT_SOURCE})`;
  const minorSource = `${minorPartSource}(?:${minorPartSource})?`;

  return (["code", "local-name", "symbol"] as const).flatMap((tokenKind) => [
    {
      regex: new RegExp(
        `(${sources[tokenKind]})\\s*(${INTEGER_SOURCE})${minorSource}`,
        "dgu",
      ),
      placement: "currency-before" as const,
      tokenKind,
    },
    {
      regex: new RegExp(
        `(${INTEGER_SOURCE})\\s*(${sources[tokenKind]})${minorSource}`,
        "dgu",
      ),
      placement: "currency-after" as const,
      tokenKind,
    },
  ]);
}

/** Builds the main-unit token alternations, with longer tokens first. */
function buildMainTokenSources(): Record<MainTokenKind, string> {
  return {
    code: getCurrencyCodes()
      .map(escapeRegularExpression)
      .toSorted((left, right) => right.length - left.length)
      .join("|"),
    // Symbol definitions are already sorted by length.
    symbol: getCurrencySymbolDefinitions()
      .map((definition) => escapeRegularExpression(definition.token))
      .join("|"),
    "local-name": getCurrencyLocalNameDefinitions()
      .map((definition) => escapeRegularExpression(definition.token))
      .toSorted((left, right) => right.length - left.length)
      .join("|"),
  };
}

/** Builds a minor-unit alternation with longer names first, so "cents" wins over "cent". */
function buildMinorUnitSource(units: readonly CurrencyMinorUnit[]): string {
  return units
    .map((unit) => escapeRegularExpression(unit.name))
    .toSorted((left, right) => right.length - left.length)
    .join("|");
}

/** Creates one reusable global pattern for a token kind and placement. */
function createDetectionPattern(
  tokenSource: string,
  placement: Placement,
  tokenKind: TokenKind,
): DetectionPattern {
  const source =
    placement === "currency-before"
      ? `(${tokenSource})\\s*(${AMOUNT_SOURCE})`
      : `(${AMOUNT_SOURCE})\\s*(${tokenSource})`;

  return { regex: new RegExp(source, "gu"), placement, tokenKind };
}

/** Collects and validates all matches produced by a single detection pattern. */
function collectPatternMatches(
  text: string,
  pattern: DetectionPattern,
  options: CurrencyDetectionOptions,
): CandidateDetection[] {
  const detections: CandidateDetection[] = [];
  pattern.regex.lastIndex = 0;

  for (let match = pattern.regex.exec(text); match; match = pattern.regex.exec(text)) {
    const detection = createDetection(text, match, pattern, options);
    if (detection) {
      detections.push(detection);
    }
  }

  return detections;
}

/** Converts a regex match into a validated detection or rejects a partial match. */
function createDetection(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
  options: CurrencyDetectionOptions,
): CandidateDetection | null {
  const first = match[1];
  const second = match[2];
  if (
    first === undefined ||
    second === undefined ||
    !isMatchBoundaryValid(text, match, pattern)
  ) {
    return null;
  }

  const token = pattern.placement === "currency-before" ? first : second;
  const amountText = pattern.placement === "currency-before" ? second : first;
  if (!isMatchContextValid(text, match, pattern, token, amountText)) {
    return null;
  }
  const currencyCode = resolveCurrencyToken(token, pattern.tokenKind, options);
  const minorUnit = getMatchedMinorUnit(match, pattern, token);
  const amount = toMainUnitAmount(
    parseScaledAmount(amountText, options, currencyCode, minorUnit !== undefined),
    minorUnit,
  );

  if (amount === null || amount <= 0 || minorUnit?.codes.includes(currencyCode) === false) {
    return null;
  }

  // The amount directly follows the token, so the first occurrence after it is the amount.
  const amountStart =
    pattern.placement === "currency-before"
      ? match.index + match[0].indexOf(amountText, token.length)
      : match.index;

  return {
    amount,
    amountStart,
    amountEnd: amountStart + amountText.length,
    currencyCode,
    originalText: match[0],
    index: match.index,
    negated: isNegated(text, match.index),
  };
}

/**
 * Rejects matches whose surroundings show they are not a price: a percentage, a zero-padded
 * number such as a model number, or a year in a table header.
 */
function isMatchContextValid(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
  token: string,
  amountText: string,
): boolean {
  const end = match.index + match[0].length;
  return (
    isSymbolPlacementValid(text, match, pattern, token) &&
    !PERCENT_FOLLOWING_PATTERN.test(text.slice(end)) &&
    !ZERO_PADDED_PATTERN.test(normalizeDecimalDigits(amountText)) &&
    !isParenthesizedYear(text, match, pattern, amountText)
  );
}

/**
 * Checks for a minus sign before an amount, as in "-$517.86M". A hyphen after a digit or a
 * letter joins a range or a word instead, as in "$10-$20".
 */
function isNegated(text: string, start: number): boolean {
  const sign = text[start - 1];
  if (sign === undefined || !MINUS_SIGN_PATTERN.test(sign)) {
    return false;
  }
  return !HYPHEN_PATTERN.test(sign) || isStrictWordBoundary(text[start - 2]);
}

/** Checks for a year written as a unit label, as "(2025 $)" in an inflation-adjusted table. */
function isParenthesizedYear(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
  amountText: string,
): boolean {
  return (
    pattern.placement === "currency-after" &&
    YEAR_PATTERN.test(amountText) &&
    text[match.index - 1] === "(" &&
    text[match.index + match[0].length] === ")"
  );
}

/**
 * Rejects symbols that read as other abbreviations where they are written: a single letter
 * attached to a number, as K in "25K", and a phrase-end symbol such as QR anywhere except
 * after a spaced amount at the end of a phrase, as in "239.00 QR".
 */
function isSymbolPlacementValid(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
  token: string,
): boolean {
  if (pattern.tokenKind !== "symbol") {
    return true;
  }
  const isAfter = pattern.placement === "currency-after";
  // A symbol after the amount ends the match, and a symbol before it starts the match.
  const tokenStart = isAfter ? match.index + match[0].length - token.length : match.index;
  const isSpaced = WHITESPACE_PATTERN.test(text[tokenStart - 1] ?? "");
  if (PHRASE_END_SYMBOLS.has(token)) {
    return (
      isAfter &&
      isSpaced &&
      !FOLLOWING_WORD_PATTERN.test(text.slice(tokenStart + token.length))
    );
  }

  return !(isAfter && SINGLE_LETTER_SYMBOL_PATTERN.test(token) && !isSpaced);
}

/** Returns the minor unit written in a match, as "cents" in "50 cents" or "CAD 50 cents". */
function getMatchedMinorUnit(
  match: RegExpExecArray,
  pattern: DetectionPattern,
  token: string,
): CurrencyMinorUnit | undefined {
  const name =
    pattern.qualifiesMinorUnit === true
      ? match[3]
      : pattern.tokenKind === "minor-unit"
        ? token
        : undefined;
  // Minor-unit groups only match names from this table.
  return name === undefined ? undefined : minorUnitByName.get(name)!;
}

/** Divides a minor amount such as "50 cents" into the main unit. */
function toMainUnitAmount(
  amount: number | null,
  minorUnit: CurrencyMinorUnit | undefined,
): number | null {
  return amount !== null && minorUnit !== undefined
    ? amount / 10 ** minorUnit.exponent
    : amount;
}

/**
 * Collects compound matches such as "$5 and 50 cents" from one pattern.
 * A match may extend past the accepted span, as "£3 20p, 5 pounds" does into "5 p", so the
 * search resumes after the accepted span, or right after the start of a rejected match.
 */
function collectCompoundMatches(
  text: string,
  pattern: DetectionPattern,
  options: CurrencyDetectionOptions,
): CandidateDetection[] {
  const detections: CandidateDetection[] = [];
  pattern.regex.lastIndex = 0;

  for (let match = pattern.regex.exec(text); match; match = pattern.regex.exec(text)) {
    const detection = createCompoundDetection(text, match, pattern, options);
    if (detection) {
      detections.push(detection);
      pattern.regex.lastIndex = detection.index + detection.originalText.length;
    } else {
      pattern.regex.lastIndex = match.index + 1;
    }
  }

  return detections;
}

/**
 * Joins an integer main amount and its minor amounts into one main-unit amount.
 * Every minor unit must belong to the main currency, so "USD 5 and 50 pence" is not joined.
 * When a second minor part cannot be joined, as in "£3 20p 5p", the first part still is.
 * A three-digit minor amount after a grouping separator, as in "$5,000 cents", is one grouped number.
 */
function createCompoundDetection(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
  options: CurrencyDetectionOptions,
): CandidateDetection | null {
  const [mainGroup, tokenGroup] = pattern.placement === "currency-before" ? [2, 1] : [1, 2];
  // The main token, main amount, and first minor part are required, so they always match.
  const currencyCode = resolveCurrencyToken(match[tokenGroup]!, pattern.tokenKind, options);
  const mainNumber = normalizeMoneyNumber(match[mainGroup]!, options);
  if (
    mainNumber === null ||
    mainNumber.includes(".") ||
    isGroupedMinorAmount(text, match, pattern)
  ) {
    return null;
  }

  const parts: [string, string][] = [[match[3]!, match[4]!]];
  if (match[5] !== undefined) {
    parts.push([match[5], match[6]!]);
  }

  for (let count = parts.length; count > 0; count -= 1) {
    const end = match.indices![2 + count * 2]![1];
    const fraction = joinMinorParts(parts.slice(0, count), currencyCode);
    if (
      fraction === null ||
      !isSpanBoundaryValid(text, match.index, end, pattern) ||
      continuesAsOtherWord(text, end, parts[count - 1]![1])
    ) {
      continue;
    }

    // Joining decimal strings keeps "5 and 5 cents" exact as 5.05.
    const amount = Number(`${mainNumber}.${fraction}`);
    // Unsupported digits, such as Thai ones, and oversized amounts are not finite.
    if (!Number.isFinite(amount)) {
      continue;
    }
    if (amount <= 0) {
      return null;
    }

    return {
      amount,
      amountStart: match.indices![mainGroup]![0],
      amountEnd: match.indices![1 + count * 2]![1],
      currencyCode,
      originalText: text.slice(match.index, end),
      index: match.index,
      negated: isNegated(text, match.index),
    };
  }

  return null;
}

/** Checks whether a minor-unit name is the start of another word, as 分 is in 分钟 (minute). */
function continuesAsOtherWord(text: string, end: number, name: string): boolean {
  const next = text[end];
  return (
    next !== undefined &&
    minorUnitByName.get(name)!.wordContinuations?.includes(next) === true
  );
}

/**
 * Writes minor amounts as the fractional digits of the main unit, so 5角2分 becomes "52".
 * Each unit must be smaller than the previous one, and each amount must fit below it.
 */
function joinMinorParts(
  parts: readonly (readonly [string, string])[],
  currencyCode: CurrencyCode,
): string | null {
  let fraction = "";

  for (const [digitsText, name] of parts) {
    // Minor-unit groups only match names from this table.
    const minorUnit = minorUnitByName.get(name)!;
    const width = minorUnit.exponent - fraction.length;
    const digits = normalizeDecimalDigits(digitsText);
    if (
      !minorUnit.codes.includes(currencyCode) ||
      width <= 0 ||
      Number(digits) >= 10 ** width
    ) {
      return null;
    }
    fraction += String(Number(digits)).padStart(width, "0");
  }

  return fraction;
}

/** Checks whether the main and minor digits form one grouped number, as in "$5,000 cents". */
function isGroupedMinorAmount(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
): boolean {
  // Before a main token, the amount is group 2 and directly precedes the separator.
  const separator = text.slice(match.indices![2]![1], match.indices![3]![0]);
  return (
    pattern.placement === "currency-before" &&
    GROUPING_SEPARATOR_PATTERN.test(separator) &&
    match[3]!.length === 3
  );
}

/** Removes private match-span metadata before returning the public detection contract. */
function toDetectedCurrency(candidate: CandidateDetection): DetectedCurrency {
  return {
    amount: candidate.amount,
    currencyCode: candidate.currencyCode,
    originalText: candidate.originalText,
    index: candidate.index,
  };
}

/** Ensures neither the currency token nor amount is a fragment of a longer token. */
function isMatchBoundaryValid(
  text: string,
  match: RegExpExecArray,
  pattern: DetectionPattern,
): boolean {
  return isSpanBoundaryValid(text, match.index, match.index + match[0].length, pattern);
}

/** Checks the word boundaries around one matched span of the text. */
function isSpanBoundaryValid(
  text: string,
  start: number,
  end: number,
  pattern: DetectionPattern,
): boolean {
  const previous = text[start - 1];
  const isEndValid = isWordBoundary(text[end], text[end - 1]!);

  // A local name such as 元 before an amount may be the end of a word, as in 紀元2000年.
  if (pattern.placement === "currency-before" && pattern.tokenKind === "local-name") {
    return isStrictWordBoundary(previous) && isEndValid;
  }

  return isWordBoundary(previous, text[start]!) && isEndValid;
}

/**
 * Accepts a neighbor that separates words. Scripts written without spaces, such as
 * Japanese, Chinese, and Thai, may touch a match, as in 価格は500円です, except where
 * Katakana continues a Katakana token, as in 100ドルショップ.
 */
function isWordBoundary(neighbor: string | undefined, edge: string): boolean {
  if (isStrictWordBoundary(neighbor)) {
    return true;
  }
  if (DIGIT_PATTERN.test(neighbor!)) {
    return false;
  }
  if (KATAKANA_PATTERN.test(neighbor!) && KATAKANA_PATTERN.test(edge)) {
    return false;
  }

  return UNSPACED_SCRIPT_PATTERN.test(neighbor!) || UNSPACED_SCRIPT_PATTERN.test(edge);
}

/** Accepts only the start or end of text, whitespace, and punctuation as a boundary. */
function isStrictWordBoundary(neighbor: string | undefined): boolean {
  return neighbor === undefined || !WORD_CHARACTER_PATTERN.test(neighbor);
}

/** Resolves an explicit code or a locale-sensitive symbol to a supported currency. */
function resolveCurrencyToken(
  token: string,
  tokenKind: TokenKind,
  options: CurrencyDetectionOptions,
): CurrencyCode {
  if (tokenKind === "code") {
    // Code patterns are built exclusively from this list, so every match is a supported code.
    return getCurrencyCodes().find((currencyCode) => currencyCode === token)!;
  }

  if (tokenKind === "local-name") {
    // Local-name patterns are built exclusively from this table, so every match has a definition.
    const definition = getCurrencyLocalNameDefinition(token)!;

    for (const region of getLocaleRegions(options)) {
      const localeCurrency = definition.currencies.find((currency) =>
        currency.regions.includes(region),
      );
      if (localeCurrency !== undefined) {
        return localeCurrency.code;
      }
    }

    return definition.defaultCurrency;
  }

  if (tokenKind === "minor-unit") {
    // Minor-unit patterns are built exclusively from this table, so every match has a definition.
    const minorUnit = minorUnitByName.get(token)!;
    // "¢" follows the user's "$" interpretation, so both read as the same currency.
    const override =
      minorUnit.symbol === undefined
        ? undefined
        : options.symbolOverrides?.[minorUnit.symbol];
    return resolveAmbiguousCurrency(
      override,
      minorUnit.codes,
      minorUnit.codes[0]!,
      options,
    );
  }

  // Symbol patterns are built exclusively from this table, so every match has a definition.
  const definition = getCurrencySymbolDefinition(token)!;
  return resolveAmbiguousCurrency(
    options.symbolOverrides?.[token],
    definition.currencyCodes,
    definition.defaultCurrency,
    options,
  );
}

/** Chooses a candidate by the user's override, then page and browser regions, then the default. */
function resolveAmbiguousCurrency(
  override: CurrencyCode | undefined,
  candidates: readonly CurrencyCode[],
  defaultCurrency: CurrencyCode,
  options: CurrencyDetectionOptions,
): CurrencyCode {
  if (override !== undefined && candidates.includes(override)) {
    return override;
  }

  for (const region of getLocaleRegions(options)) {
    const localeCurrency = candidates.find((currencyCode) =>
      getCurrencyMetadata(currencyCode).countries.includes(region),
    );
    if (localeCurrency !== undefined) {
      return localeCurrency;
    }
  }

  return defaultCurrency;
}

/**
 * Returns the page language's region, the domain's country, and the browser's region in that
 * order, then the regions likely for language-only tags as a fallback.
 */
function getLocaleRegions(options: CurrencyDetectionOptions): string[] {
  const locales = [options.pageLocale, options.browserLocale];
  return [
    ...new Set([
      ...getLocaleRegion(options.pageLocale, false),
      ...getDomainRegion(options.pageHostname),
      ...getLocaleRegion(options.browserLocale, false),
      ...locales.flatMap((locale) => getLocaleRegion(locale, true)),
    ]),
  ];
}

/** Reads a country from a country-code top-level domain, such as AU from "www.jbhifi.com.au". */
function getDomainRegion(hostname: string | undefined): string[] {
  const labels = (hostname ?? "").toLowerCase().split(".");
  const topLevel = labels.at(-1)!;
  if (!COUNTRY_CODE_DOMAIN_PATTERN.test(topLevel)) {
    return [];
  }
  if (
    GENERIC_COUNTRY_CODE_DOMAINS.has(topLevel) &&
    !(labels.length > 2 && COUNTRY_SECOND_LEVEL_DOMAINS.has(labels.at(-2)!))
  ) {
    return [];
  }
  return [DOMAIN_REGION_ALIASES[topLevel] ?? topLevel.toUpperCase()];
}

/** Reads a region from a locale, optionally maximizing language-only tags. */
function getLocaleRegion(locale: string | undefined, maximize: boolean): string[] {
  if (locale === undefined || locale.length === 0) {
    return [];
  }
  try {
    const parsedLocale = new Intl.Locale(locale);
    const region = maximize ? parsedLocale.maximize().region : parsedLocale.region;
    return region === undefined ? [] : [region];
  } catch {
    return [];
  }
}

/** Determines the preferred decimal and grouping separators from the first valid locale hint. */
function getPreferredNumberSeparators(
  options: Pick<CurrencyDetectionOptions, "pageLocale" | "browserLocale">,
): NumberSeparators | undefined {
  for (const locale of [options.pageLocale, options.browserLocale]) {
    if (locale === undefined || locale.length === 0) {
      continue;
    }

    try {
      const parts = new Intl.NumberFormat(locale).formatToParts(12_345.6);
      const decimal = parts.find((part) => part.type === "decimal")?.value;
      const group = parts.find((part) => part.type === "group")?.value;
      if (decimal !== undefined && group !== undefined) {
        return { decimal, group: group.replace(GROUPING_SPACE_PATTERN, " ") };
      }
    } catch {
      // An invalid page locale is only a hint, so the browser locale may still be used.
    }
  }

  return undefined;
}

/** Infers which punctuation character is decimal, preserving ambiguous locale behavior. */
function determineDecimalSeparator(
  amountText: string,
  preferred: NumberSeparators | undefined,
  style: NumberStyle,
): "." | "," | null | undefined {
  const dotCount = countCharacter(amountText, ".");
  const commaCount = countCharacter(amountText, ",");

  if (dotCount > 0 && commaCount > 0) {
    return amountText.lastIndexOf(".") > amountText.lastIndexOf(",") ? "." : ",";
  }
  if (dotCount === 0 && commaCount === 0) {
    return null;
  }

  const separator = dotCount > 0 ? "." : ",";
  const count = separator === "." ? dotCount : commaCount;
  if (count > 1) {
    return normalizeGroupedInteger(amountText, style) === null ? undefined : null;
  }

  return determineSingleDecimalSeparator(amountText, separator, preferred, style);
}

/** Resolves one punctuation mark using locale hints and common grouping conventions. */
function determineSingleDecimalSeparator(
  amountText: string,
  separator: "." | ",",
  preferred: NumberSeparators | undefined,
  style: NumberStyle,
): "." | "," | null {
  const isThousandsGroup = hasThousandsGroupShape(amountText, separator);
  if (amountText.includes(" ")) {
    return separator;
  }
  // A currency without decimals, as in "990.000₫", is grouped even where "." is decimal.
  if (style.wholeUnits && isThousandsGroup) {
    return null;
  }
  if (preferred?.decimal === separator) {
    return separator;
  }
  if (
    preferred?.group === separator &&
    normalizeGroupedInteger(amountText, style) !== null
  ) {
    return null;
  }
  if (isThousandsGroup) {
    return null;
  }

  return separator;
}

/** Checks whether one separator splits off three digits after a short nonzero integer, as in "1.500". */
function hasThousandsGroupShape(amountText: string, separator: "." | ","): boolean {
  const [integerPart = "", fractionPart = ""] = amountText.split(separator);
  return integerPart !== "0" && fractionPart.length === 3 && integerPart.length <= 3;
}

/** Normalizes a validated grouped amount into JavaScript's dot-decimal representation. */
function normalizeGroupedNumber(
  amountText: string,
  decimalSeparator: "." | "," | null,
  style: NumberStyle,
): string | null {
  const decimalIndex =
    decimalSeparator === null ? -1 : amountText.lastIndexOf(decimalSeparator);
  const integerPart = decimalIndex >= 0 ? amountText.slice(0, decimalIndex) : amountText;
  const fractionPart = decimalIndex >= 0 ? amountText.slice(decimalIndex + 1) : undefined;

  const normalizedInteger = normalizeGroupedInteger(integerPart, style);
  if (normalizedInteger === null) {
    return null;
  }

  return fractionPart === undefined
    ? normalizedInteger
    : `${normalizedInteger}.${fractionPart}`;
}

/** Validates one consistent thousands separator and removes it from an integer. */
function normalizeGroupedInteger(integerPart: string, style: NumberStyle): string | null {
  if (/^\d+$/u.test(integerPart)) {
    return integerPart;
  }

  const separators = [...new Set(integerPart.replace(/\d/gu, "").split(""))];
  if (separators.length !== 1) {
    return null;
  }

  const separator = separators[0]!;

  const groupedPattern = new RegExp(
    `^\\d{1,3}(?:${escapeRegularExpression(separator)}\\d{3})+$`,
    "u",
  );
  const isGrouped =
    groupedPattern.test(integerPart) ||
    (style.lakhGrouping && LAKH_GROUPED_PATTERN.test(integerPart));
  return isGrouped ? integerPart.split(separator).join("") : null;
}

/** Counts exact occurrences of one separator character. */
function countCharacter(value: string, character: string): number {
  return value.split(character).length - 1;
}

/** Converts decimal digits used by sandbox locales to their ASCII equivalents. */
function normalizeDecimalDigits(value: string): string {
  return Array.from(value)
    .map((character) => {
      for (const digits of DECIMAL_DIGIT_SETS) {
        const digit = digits.indexOf(character);
        if (digit >= 0) {
          return String(digit);
        }
      }
      return character;
    })
    .join("");
}

/** Escapes arbitrary currency tokens for use inside a regular-expression alternation. */
function escapeRegularExpression(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}
