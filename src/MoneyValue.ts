/**
 * An exact, precision-safe monetary or numeric value.
 *
 * The amount is stored as a signed `bigint` count of {@link minorUnits} together
 * with a {@link scale} (the number of fraction digits). For example `1234.56` is
 * `minorUnits = 123456n`, `scale = 2`.
 *
 * Using `bigint` keeps the value exact regardless of magnitude, so amounts with
 * 16 or more digits never drift the way a JavaScript `number` (an IEEE-754
 * double) would. Never round-trip a money value through `number`.
 */
export class MoneyValue {
  /** Signed count of the smallest representable unit at this {@link scale}. */
  readonly minorUnits: bigint;

  /** Number of fraction digits encoded in {@link minorUnits}. */
  readonly scale: number;

  constructor(minorUnits: bigint, scale: number) {
    if (!Number.isInteger(scale) || scale < 0) {
      throw new RangeError('scale must be a non-negative integer');
    }
    this.minorUnits = minorUnits;
    this.scale = scale;
  }

  /** The value `0` with no fraction digits. */
  static readonly zero = new MoneyValue(0n, 0);

  /** Builds a value from a raw minor-unit count (e.g. cents) and a `scale`. */
  static fromMinorUnits(minorUnits: bigint, scale = 2): MoneyValue {
    return new MoneyValue(minorUnits, scale);
  }

  /**
   * Parses a canonical decimal string such as `"1234.56"`, `"-7"`, or `".5"`.
   *
   * Accepts an optional leading sign and a single `.` decimal point. Throws a
   * {@link RangeError} for anything else; use the locale-aware `parseMoney` for
   * user input.
   */
  static fromDecimalString(source: string): MoneyValue {
    let str = source.trim();
    if (str.length === 0) {
      throw new RangeError('Empty money string');
    }
    let negative = false;
    if (str.startsWith('-')) {
      negative = true;
      str = str.slice(1);
    } else if (str.startsWith('+')) {
      str = str.slice(1);
    }
    const dot = str.indexOf('.');
    let intPart = dot < 0 ? str : str.slice(0, dot);
    const fracPart = dot < 0 ? '' : str.slice(dot + 1);
    if (intPart.length === 0) intPart = '0';
    const digits = `${intPart}${fracPart}`;
    if (digits.length === 0 || !/^\d+$/.test(digits)) {
      throw new RangeError(`Invalid money string: ${source}`);
    }
    let minor = BigInt(digits);
    if (negative) minor = -minor;
    return new MoneyValue(minor, fracPart.length);
  }

  /** Whether the value is strictly less than zero. */
  get isNegative(): boolean {
    return this.minorUnits < 0n;
  }

  /**
   * The canonical, locale-independent decimal string (`.` decimal mark, no
   * grouping), e.g. `"1234.56"` or `"-0.05"`.
   */
  get decimalString(): string {
    const negative = this.minorUnits < 0n;
    let digits = (this.minorUnits < 0n ? -this.minorUnits : this.minorUnits).toString();
    if (this.scale === 0) return negative ? `-${digits}` : digits;
    if (digits.length <= this.scale) {
      digits = digits.padStart(this.scale + 1, '0');
    }
    const cut = digits.length - this.scale;
    const body = `${digits.slice(0, cut)}.${digits.slice(cut)}`;
    return negative ? `-${body}` : body;
  }

  /**
   * Returns this value re-expressed at `newScale`, padding with zeros or
   * rounding half-up when shrinking the scale.
   */
  rescale(newScale: number): MoneyValue {
    if (!Number.isInteger(newScale) || newScale < 0) {
      throw new RangeError('newScale must be a non-negative integer');
    }
    if (newScale === this.scale) return this;
    if (newScale > this.scale) {
      const factor = pow10(newScale - this.scale);
      return new MoneyValue(this.minorUnits * factor, newScale);
    }
    const factor = pow10(this.scale - newScale);
    const negative = this.minorUnits < 0n;
    const abs = negative ? -this.minorUnits : this.minorUnits;
    const quotient = abs / factor;
    const remainder = abs % factor;
    const rounded = remainder * 2n >= factor ? quotient + 1n : quotient;
    return new MoneyValue(negative ? -rounded : rounded, newScale);
  }

  /**
   * A lossy `number` view, provided only for interop. Do not use it for
   * arithmetic that must stay exact.
   */
  toNumber(): number {
    return Number(this.decimalString);
  }

  /** Three-way comparison: negative, zero, or positive. */
  compareTo(other: MoneyValue): number {
    if (this.scale === other.scale) {
      return cmp(this.minorUnits, other.minorUnits);
    }
    const common = this.scale > other.scale ? this.scale : other.scale;
    const a = this.minorUnits * pow10(common - this.scale);
    const b = other.minorUnits * pow10(common - other.scale);
    return cmp(a, b);
  }

  lt(other: MoneyValue): boolean {
    return this.compareTo(other) < 0;
  }
  lte(other: MoneyValue): boolean {
    return this.compareTo(other) <= 0;
  }
  gt(other: MoneyValue): boolean {
    return this.compareTo(other) > 0;
  }
  gte(other: MoneyValue): boolean {
    return this.compareTo(other) >= 0;
  }

  /** Value equality that ignores trailing-zero scale differences (1.5 == 1.50). */
  equals(other: MoneyValue): boolean {
    return this.compareTo(other) === 0;
  }

  toString(): string {
    return this.decimalString;
  }
}

function pow10(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

function cmp(a: bigint, b: bigint): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}
