import { MoneyValue } from './MoneyValue';

/** Where the currency symbol sits relative to the number. */
export type SymbolPosition = 'prefix' | 'suffix';

/**
 * Locale and behaviour configuration for formatting and parsing.
 *
 * Every field is optional and the object is treated as immutable, so new
 * capabilities can be added later without breaking callers. Pass {@link currency}
 * for currency mode; leave it undefined for plain number mode.
 */
export interface MoneyConfig {
  /** BCP-47 locale id (e.g. `en-US`, `de-DE`, `ar-EG`). Defaults to the runtime locale. */
  locale?: string;
  /** ISO 4217 code (e.g. `USD`). When undefined the field is a plain number input. */
  currency?: string;
  /** Forces a fixed number of fraction digits, overriding the currency default. */
  fractionDigits?: number;
  /** Whether a leading sign / negative values are accepted. Defaults to true. */
  allowNegative?: boolean;
  /** Inclusive lower bound. Edits that would go below it are rejected. */
  min?: MoneyValue;
  /** Inclusive upper bound. Edits that would exceed it are rejected. */
  max?: MoneyValue;
  /** Overrides the locale's symbol placement. */
  symbolPosition?: SymbolPosition;
  /** Whether grouping separators are inserted. Defaults to true. */
  groupingEnabled?: boolean;
  /** Overrides the glyph used for the currency symbol. */
  currencySymbol?: string;
}

/**
 * The outcome of applying a single user edit: the reformatted {@link text}, the
 * new caret offset {@link selection}, and the parsed {@link value}. When
 * {@link rejected} is true the edit violates a bound and the caller should keep
 * the previous content.
 */
export interface MoneyEditResult {
  text: string;
  selection: number;
  value: MoneyValue | null;
  rejected: boolean;
}

interface Resolved {
  groupSep: string;
  decimalSep: string;
  minFraction: number;
  maxFraction: number;
  grouping: boolean;
  primaryGroup: number;
  secondaryGroup: number;
  localeToAscii: Map<string, string>;
  asciiToLocale: string[];
  symbol: string;
  spacing: string;
  symbolIsPrefix: boolean;
  minusSign: string;
  allowNegative: boolean;
}

const _cache = new Map<string, Resolved>();

function cacheKey(config: MoneyConfig): string {
  return [
    config.locale ?? '',
    config.currency ?? '',
    config.fractionDigits ?? '',
    config.symbolPosition ?? '',
    config.groupingEnabled === false ? '0' : '1',
    config.currencySymbol ?? '',
    config.allowNegative === false ? '0' : '1',
  ].join('|');
}

function resolve(config: MoneyConfig): Resolved {
  const key = cacheKey(config);
  const hit = _cache.get(key);
  if (hit) return hit;
  const built = build(config);
  _cache.set(key, built);
  return built;
}

// Locale facts are derived only from `Intl.NumberFormat.format`, never
// `formatToParts`: React Native's Hermes engine ships `format` but not
// `formatToParts`, so leaning on parts would crash on device. We format known
// probe numbers and read the separators, grouping sizes, currency symbol, and
// minus sign back out of the resulting strings.
function build(config: MoneyConfig): Resolved {
  const locale = config.locale;
  const currency = config.currency;
  const grouping = config.groupingEnabled !== false;

  // Localized digit glyphs 0-9.
  const digitNf = new Intl.NumberFormat(locale, { useGrouping: false });
  const asciiToLocale: string[] = [];
  const localeToAscii = new Map<string, string>();
  for (let d = 0; d <= 9; d++) {
    const glyph = digitNf.format(d);
    asciiToLocale[d] = glyph;
    localeToAscii.set(glyph, String(d));
  }
  const isDigitGlyph = (ch: string): boolean => localeToAscii.has(ch);

  // Decimal separator from a single-fraction-digit probe (e.g. "1.5" / "1,5").
  let decimalSep = '.';
  {
    let sep = '';
    for (const ch of new Intl.NumberFormat(locale, {
      useGrouping: false,
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(1.5)) {
      if (!isDigitGlyph(ch)) sep += ch;
    }
    if (sep) decimalSep = sep;
  }

  // Group separator and grouping sizes from a long integer probe. The primary
  // (rightmost) and secondary group sizes capture patterns like the Indian
  // lakh grouping (3 then 2) as well as the Western 3-3-3.
  let groupSep = ',';
  let primaryGroup = 3;
  let secondaryGroup = 3;
  {
    const chars = Array.from(
      new Intl.NumberFormat(locale, {
        useGrouping: true,
        maximumFractionDigits: 0,
      }).format(123456789012345),
    );
    const sep = chars.find((ch) => !isDigitGlyph(ch));
    if (sep) groupSep = sep;
    const sizes: number[] = [];
    let run = 0;
    for (let i = chars.length - 1; i >= 0; i--) {
      if (isDigitGlyph(chars[i]!)) {
        run++;
      } else {
        sizes.push(run);
        run = 0;
      }
    }
    sizes.push(run);
    if (sizes[0] && sizes[0] > 0) primaryGroup = sizes[0];
    secondaryGroup = sizes[1] && sizes[1] > 0 ? sizes[1] : primaryGroup;
  }

  // Fraction digits: explicit override, then the currency default, then a plain
  // number's free range. resolvedOptions covers every engine; a format-based
  // fallback guards against partial Intl implementations.
  let minFraction: number;
  let maxFraction: number;
  if (config.fractionDigits != null) {
    minFraction = config.fractionDigits;
    maxFraction = config.fractionDigits;
  } else if (currency) {
    let lo = 2;
    let hi = 2;
    try {
      const ro = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions();
      lo = ro.minimumFractionDigits ?? 2;
      hi = ro.maximumFractionDigits ?? 2;
    } catch {
      const probe = new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        currencyDisplay: 'code',
      }).format(1);
      const at = probe.lastIndexOf(decimalSep);
      let n = 0;
      if (at >= 0) {
        for (const ch of probe.slice(at + decimalSep.length)) {
          if (isDigitGlyph(ch)) n++;
        }
      }
      lo = n;
      hi = n;
    }
    minFraction = lo;
    maxFraction = hi;
  } else {
    minFraction = 0;
    maxFraction = 20;
  }

  // Currency symbol, its placement, and the spacing between it and the number.
  // Everything around the lone "1" digit in the probe is symbol plus spacing;
  // `trim` and the `\s` class both already cover the non-breaking spaces Intl
  // emits, so the symbol stays clean and the spacing is captured verbatim.
  let symbol = config.currencySymbol ?? '';
  let spacing = '';
  let symbolIsPrefix = true;
  if (currency) {
    const text = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'symbol',
      useGrouping: false,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(1);
    const one = asciiToLocale[1]!;
    const idx = text.indexOf(one);
    if (idx >= 0) {
      const before = text.slice(0, idx);
      const after = text.slice(idx + one.length);
      if (before.trim().length > 0) {
        symbolIsPrefix = true;
        if (!config.currencySymbol) symbol = before.trim();
        spacing = before.match(/\s*$/)?.[0] ?? '';
      } else if (after.trim().length > 0) {
        symbolIsPrefix = false;
        if (!config.currencySymbol) symbol = after.trim();
        spacing = after.match(/^\s*/)?.[0] ?? '';
      }
    }
  }
  if (config.symbolPosition) symbolIsPrefix = config.symbolPosition === 'prefix';

  // Minus sign: the glyph that precedes the digit in a plain "-1".
  let minusSign = '-';
  {
    const text = new Intl.NumberFormat(locale, {
      useGrouping: false,
      maximumFractionDigits: 0,
    }).format(-1);
    const one = asciiToLocale[1]!;
    const idx = text.indexOf(one);
    const lead = Array.from((idx >= 0 ? text.slice(0, idx) : text).trim());
    if (lead.length) minusSign = lead[lead.length - 1]!;
  }

  return {
    groupSep,
    decimalSep,
    minFraction,
    maxFraction,
    grouping,
    primaryGroup,
    secondaryGroup,
    localeToAscii,
    asciiToLocale,
    symbol,
    spacing,
    symbolIsPrefix,
    minusSign,
    allowNegative: config.allowNegative !== false,
  };
}

function isLatinDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function toAscii(ch: string, r: Resolved): string | null {
  const mapped = r.localeToAscii.get(ch);
  if (mapped != null) return mapped;
  if (isLatinDigit(ch)) return ch;
  return null;
}

function isDecimalMark(ch: string, r: Resolved): boolean {
  if (ch === r.decimalSep) return true;
  if (ch === '.') return r.groupSep !== '.';
  return false;
}

function isSignChar(ch: string, r: Resolved): boolean {
  return ch === r.minusSign || ch === '-';
}

/**
 * Whether `ch` participates in the value (a digit, sign, or decimal mark) as
 * opposed to a grouping separator, currency symbol, or whitespace. Used by the
 * caret algorithm so the cursor tracks the character you were editing.
 */
export function isMoneySignificant(ch: string, config: MoneyConfig): boolean {
  const r = resolve(config);
  return toAscii(ch, r) != null || isSignChar(ch, r) || isDecimalMark(ch, r);
}

interface Cleaned {
  negative: boolean;
  intDigits: string;
  fracDigits: string;
  hasDecimal: boolean;
}

function clean(text: string, r: Resolved): Cleaned {
  let negative = false;
  let intDigits = '';
  let fracDigits = '';
  let hasDecimal = false;
  for (const ch of text) {
    if (isSignChar(ch, r)) {
      if (r.allowNegative) negative = !negative;
      continue;
    }
    const ascii = toAscii(ch, r);
    if (ascii != null) {
      if (hasDecimal) fracDigits += ascii;
      else intDigits += ascii;
      continue;
    }
    if (!hasDecimal && isDecimalMark(ch, r)) {
      hasDecimal = true;
      continue;
    }
    // Anything else (group separator, symbol, space, marks) is ignored.
  }
  return { negative, intDigits, fracDigits, hasDecimal };
}

function localizeDigits(asciiDigits: string, r: Resolved): string {
  let out = '';
  for (const ch of asciiDigits) {
    out += isLatinDigit(ch) ? r.asciiToLocale[ch.charCodeAt(0) - 48] : ch;
  }
  return out;
}

// Groups a string of ASCII integer digits using the locale's separator and its
// primary / secondary group sizes, then localizes the glyphs. Done by hand so we
// never pass a `bigint` to `Intl.format`, which Hermes does not accept.
function groupInteger(intAscii: string, r: Resolved): string {
  if (!r.grouping || intAscii.length <= r.primaryGroup) {
    return localizeDigits(intAscii, r);
  }
  const groups: string[] = [];
  let i = intAscii.length;
  groups.unshift(intAscii.slice(i - r.primaryGroup, i));
  i -= r.primaryGroup;
  while (i > 0) {
    const start = Math.max(0, i - r.secondaryGroup);
    groups.unshift(intAscii.slice(start, i));
    i = start;
  }
  return groups.map((g) => localizeDigits(g, r)).join(r.groupSep);
}

function assemble(c: Cleaned, r: Resolved): string {
  const intAscii = c.intDigits.length === 0 ? '0' : c.intDigits;
  const groupedInt = groupInteger(intAscii, r);
  let body = groupedInt;
  if (c.hasDecimal) {
    body += r.decimalSep + localizeDigits(c.fracDigits, r);
  }
  const negative = c.negative && r.allowNegative && (c.intDigits !== '' || c.fracDigits !== '');
  let out: string;
  if (r.symbol && r.symbolIsPrefix) {
    out = `${negative ? r.minusSign : ''}${r.symbol}${r.spacing}${body}`;
  } else if (r.symbol && !r.symbolIsPrefix) {
    out = `${negative ? r.minusSign : ''}${body}${r.spacing}${r.symbol}`;
  } else {
    out = `${negative ? r.minusSign : ''}${body}`;
  }
  return out;
}

function valueOf(c: Cleaned): MoneyValue | null {
  if (c.intDigits === '' && c.fracDigits === '') return null;
  const intAscii = c.intDigits === '' ? '0' : c.intDigits;
  let minor = BigInt(`${intAscii}${c.fracDigits}`);
  if (c.negative) minor = -minor;
  return new MoneyValue(minor, c.fracDigits.length);
}

/**
 * Formats `value` into canonical, fully padded locale text. Returns the empty
 * string for a null value.
 */
export function formatMoney(value: MoneyValue | null | undefined, config: MoneyConfig): string {
  if (value == null) return '';
  const r = resolve(config);
  const target =
    value.scale > r.maxFraction
      ? r.maxFraction
      : value.scale < r.minFraction
        ? r.minFraction
        : value.scale;
  const scaled = value.rescale(target);
  const decimal = scaled.decimalString;
  const negative = decimal.startsWith('-') && r.allowNegative;
  const unsigned = negative ? decimal.slice(1) : decimal;
  const dot = unsigned.indexOf('.');
  const intDigits = dot < 0 ? unsigned : unsigned.slice(0, dot);
  const fracDigits = dot < 0 ? '' : unsigned.slice(dot + 1);
  return assemble(
    {
      negative,
      intDigits,
      fracDigits,
      hasDecimal: target > 0,
    },
    r,
  );
}

/**
 * Tolerantly parses user `text` into a {@link MoneyValue}, or null when it
 * carries no digits.
 */
export function parseMoney(text: string, config: MoneyConfig): MoneyValue | null {
  return valueOf(clean(text, resolve(config)));
}

/**
 * Applies a single user edit at caret offset `caret`, returning the reformatted
 * text, the repositioned caret, and the parsed value. The caret tracks the
 * significant character it was on, so it never jumps on mid-string edits. Edits
 * that break a bound or exceed the fraction limit are {@link MoneyEditResult.rejected}.
 */
export function applyMoneyEdit(
  rawText: string,
  caret: number,
  config: MoneyConfig,
): MoneyEditResult {
  const r = resolve(config);
  const safeCaret = Math.max(0, Math.min(caret, rawText.length));
  let sig = 0;
  for (let i = 0; i < safeCaret; i++) {
    if (isSignificant(rawText[i]!, r)) sig++;
  }

  const cleaned = clean(rawText, r);
  if (cleaned.fracDigits.length > r.maxFraction) {
    return { text: '', selection: 0, value: null, rejected: true };
  }

  const value = valueOf(cleaned);
  if (value != null) {
    if (config.min && value.lt(config.min)) {
      return { text: '', selection: 0, value: null, rejected: true };
    }
    if (config.max && value.gt(config.max)) {
      return { text: '', selection: 0, value: null, rejected: true };
    }
  }

  if (cleaned.intDigits === '' && cleaned.fracDigits === '' && !cleaned.hasDecimal) {
    return { text: '', selection: 0, value: null, rejected: false };
  }

  const text = assemble(cleaned, r);
  const selection = caretForSignificant(text, sig, r);
  return { text, selection, value, rejected: false };
}

function isSignificant(ch: string, r: Resolved): boolean {
  return toAscii(ch, r) != null || isSignChar(ch, r) || isDecimalMark(ch, r);
}

function caretForSignificant(text: string, sig: number, r: Resolved): number {
  if (sig <= 0) return 0;
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (isSignificant(text[i]!, r)) {
      count++;
      if (count === sig) return i + 1;
    }
  }
  return text.length;
}
