import { MoneyValue } from '../MoneyValue';
import {
  applyMoneyEdit,
  formatMoney,
  isMoneySignificant,
  parseMoney,
  type MoneyConfig,
} from '../engine';

const usd: MoneyConfig = { locale: 'en-US', currency: 'USD' };
const eur: MoneyConfig = { locale: 'de-DE', currency: 'EUR' };
const inr: MoneyConfig = { locale: 'hi-IN', currency: 'INR' };
const egp: MoneyConfig = { locale: 'ar-EG', currency: 'EGP' };

// Normalise the various non-breaking spaces intl emits to a plain space so
// assertions stay readable.
const norm = (s: string) => s.replace(/[  ]/g, ' ');

const dec = (s: string) => MoneyValue.fromDecimalString(s);

describe('formatMoney', () => {
  test('groups and pads per locale', () => {
    expect(formatMoney(dec('12345.67'), usd)).toBe('$12,345.67');
    expect(formatMoney(dec('1000'), usd)).toBe('$1,000.00');
    expect(formatMoney(dec('1234567.89'), inr)).toBe('₹12,34,567.89');
    expect(norm(formatMoney(dec('12345.67'), eur))).toBe('12.345,67 €');
  });

  test('plain number mode keeps the typed scale without a symbol', () => {
    expect(formatMoney(dec('1234.5'), { locale: 'en-US' })).toBe('1,234.5');
    expect(formatMoney(dec('1000'), { locale: 'en-US' })).toBe('1,000');
  });

  test('null formats to the empty string', () => {
    expect(formatMoney(null, usd)).toBe('');
  });

  test('respects a currencySymbol override', () => {
    expect(formatMoney(dec('5'), { locale: 'en-US', currency: 'USD', currencySymbol: 'US$' })).toBe(
      'US$5.00',
    );
  });
});

describe('parseMoney', () => {
  test('round-trips locale text back to canonical decimals', () => {
    expect(parseMoney('$12,345.67', usd)?.decimalString).toBe('12345.67');
    expect(parseMoney('12.345,67 €', eur)?.decimalString).toBe('12345.67');
    expect(parseMoney('₹12,34,567.89', inr)?.decimalString).toBe('1234567.89');
  });

  test('treats the locale group separator as noise, not a decimal', () => {
    // In de-DE '.' groups and ',' is the decimal mark.
    expect(parseMoney('1.234', eur)?.decimalString).toBe('1234');
    expect(parseMoney('1,5', eur)?.decimalString).toBe('1.5');
  });

  test('round-trips a non-Latin numbering system', () => {
    const text = formatMoney(dec('12345.67'), egp);
    expect(parseMoney(text, egp)?.decimalString).toBe('12345.67');
  });

  test('returns null when there are no digits', () => {
    expect(parseMoney('', usd)).toBeNull();
    expect(parseMoney('$', usd)).toBeNull();
    expect(parseMoney('abc', usd)).toBeNull();
  });
});

describe('applyMoneyEdit', () => {
  test('groups while typing and keeps the caret at the end', () => {
    const r = applyMoneyEdit('1234', 4, usd);
    expect(r.text).toBe('$1,234');
    expect(r.selection).toBe(6);
    expect(r.value?.decimalString).toBe('1234');
    expect(r.rejected).toBe(false);
  });

  test('keeps the caret on the significant character for a mid-string edit', () => {
    const r = applyMoneyEdit('12345', 3, usd);
    expect(r.text).toBe('$12,345');
    // Caret should sit just after the third significant digit ('3').
    expect(r.selection).toBe(5);
  });

  test('preserves an in-progress decimal point', () => {
    const r = applyMoneyEdit('12.', 3, usd);
    expect(r.text).toBe('$12.');
    expect(r.selection).toBe(4);
    expect(r.value?.decimalString).toBe('12');
  });

  test('rejects more fraction digits than the currency allows', () => {
    expect(applyMoneyEdit('1.234', 5, usd).rejected).toBe(true);
  });

  test('rejects an edit that exceeds the max bound', () => {
    const bounded: MoneyConfig = { ...usd, max: dec('100') };
    expect(applyMoneyEdit('1000', 4, bounded).rejected).toBe(true);
    expect(applyMoneyEdit('99', 2, bounded).rejected).toBe(false);
  });

  test('clearing to nothing yields empty, non-rejected result', () => {
    const r = applyMoneyEdit('', 0, usd);
    expect(r.text).toBe('');
    expect(r.value).toBeNull();
    expect(r.rejected).toBe(false);
  });
});

describe('isMoneySignificant', () => {
  test('digits and the decimal mark are significant; separators and symbols are not', () => {
    expect(isMoneySignificant('5', usd)).toBe(true);
    expect(isMoneySignificant('.', usd)).toBe(true);
    expect(isMoneySignificant(',', usd)).toBe(false);
    expect(isMoneySignificant('$', usd)).toBe(false);
    // In de-DE the roles of '.' and ',' swap.
    expect(isMoneySignificant(',', eur)).toBe(true);
    expect(isMoneySignificant('.', eur)).toBe(false);
  });
});

// React Native's Hermes engine implements Intl.NumberFormat.format but not
// formatToParts. This block deletes formatToParts to prove the engine derives
// every locale fact from format() alone, so it never crashes on device. The
// locales here are unique to this block so the engine's resolution cache is
// forced to (re)build while formatToParts is unavailable.
describe('Hermes compatibility: no Intl.NumberFormat.prototype.formatToParts', () => {
  const proto = Intl.NumberFormat.prototype as unknown as { formatToParts?: unknown };
  const original = proto.formatToParts;

  beforeAll(() => {
    delete proto.formatToParts;
  });
  afterAll(() => {
    proto.formatToParts = original;
  });

  test('formatToParts really is gone for this block', () => {
    expect(() => new Intl.NumberFormat('en-GB').formatToParts!(1)).toThrow();
  });

  test('formats, parses, and edits a Western locale using format() only', () => {
    const gbp: MoneyConfig = { locale: 'en-GB', currency: 'GBP' };
    expect(formatMoney(dec('1234.56'), gbp)).toBe('£1,234.56');
    expect(parseMoney('£1,234.56', gbp)?.decimalString).toBe('1234.56');
    const edit = applyMoneyEdit('1234567', 7, gbp);
    expect(edit.text).toBe('£1,234,567');
    expect(edit.rejected).toBe(false);
  });

  test('keeps Indian lakh grouping without formatToParts', () => {
    const inrFresh: MoneyConfig = { locale: 'en-IN', currency: 'INR' };
    expect(formatMoney(dec('1234567.89'), inrFresh)).toBe('₹12,34,567.89');
  });
});
