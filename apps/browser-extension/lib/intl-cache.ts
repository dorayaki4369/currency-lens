/**
 * Builds Intl formatters once per locale and option set. Constructing one loads locale data,
 * which costs far more than formatting, and the popup formats many amounts and dates per render.
 * A constructor that throws is not cached, so callers keep their fallback for invalid input.
 * Date-time formatters are left out on purpose: they fix the time zone when constructed, and a
 * page can outlive a change of the system time zone.
 */
export function getNumberFormat(
  locale: string,
  options?: Readonly<Intl.NumberFormatOptions>,
): Intl.NumberFormat {
  return getCached(
    numberFormats,
    locale,
    options,
    () => new Intl.NumberFormat(locale, options),
  );
}

/** Returns a cached Intl.DisplayNames for the locale and options. */
export function getDisplayNames(
  locale: string,
  options: Readonly<Intl.DisplayNamesOptions>,
): Intl.DisplayNames {
  return getCached(
    displayNames,
    locale,
    options,
    () => new Intl.DisplayNames([locale], options),
  );
}

/** Forgets every cached formatter, so a test that stubs Intl does not leak into the next. */
export function clearIntlCache(): void {
  numberFormats.clear();
  displayNames.clear();
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const displayNames = new Map<string, Intl.DisplayNames>();

/** Looks up a formatter by locale and options, creating it on first use. */
function getCached<T>(
  cache: Map<string, T>,
  locale: string,
  options: object | undefined,
  create: () => T,
): T {
  const key = `${locale}\u0000${options === undefined ? "" : JSON.stringify(options)}`;
  let formatter = cache.get(key);
  if (formatter === undefined) {
    formatter = create();
    cache.set(key, formatter);
  }
  return formatter;
}
