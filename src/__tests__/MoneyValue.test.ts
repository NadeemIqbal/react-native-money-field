import { MoneyValue } from '../MoneyValue';

describe('MoneyValue', () => {
  test('fromDecimalString captures minor units and scale', () => {
    const v = MoneyValue.fromDecimalString('19.99');
    expect(v.minorUnits).toBe(1999n);
    expect(v.scale).toBe(2);
    expect(v.decimalString).toBe('19.99');
  });

  test('fromMinorUnits and decimalString pad to scale', () => {
    expect(MoneyValue.fromMinorUnits(2500n, 2).decimalString).toBe('25.00');
    expect(MoneyValue.fromMinorUnits(5n, 2).decimalString).toBe('0.05');
  });

  test('zero is canonical', () => {
    expect(MoneyValue.zero.decimalString).toBe('0');
    expect(MoneyValue.zero.isNegative).toBe(false);
  });

  test('leading and bare-decimal forms normalise', () => {
    expect(MoneyValue.fromDecimalString('.5').decimalString).toBe('0.5');
    expect(MoneyValue.fromDecimalString('-0.05').decimalString).toBe('-0.05');
    expect(MoneyValue.fromDecimalString('-0.05').isNegative).toBe(true);
    expect(MoneyValue.fromDecimalString('+7').decimalString).toBe('7');
  });

  test('equality ignores trailing-zero scale differences', () => {
    expect(MoneyValue.fromDecimalString('1.5').equals(MoneyValue.fromDecimalString('1.50'))).toBe(
      true,
    );
    expect(MoneyValue.fromDecimalString('1.5').equals(MoneyValue.fromDecimalString('1.05'))).toBe(
      false,
    );
  });

  test('comparison operators are scale-aware', () => {
    const a = MoneyValue.fromDecimalString('19.99');
    const b = MoneyValue.fromDecimalString('25.00');
    expect(a.lt(b)).toBe(true);
    expect(b.gt(a)).toBe(true);
    expect(a.lte(MoneyValue.fromDecimalString('19.990'))).toBe(true);
    expect(a.gte(b)).toBe(false);
  });

  test('rescale rounds half-up when shrinking', () => {
    expect(MoneyValue.fromDecimalString('1.005').rescale(2).decimalString).toBe('1.01');
    expect(MoneyValue.fromDecimalString('1.004').rescale(2).decimalString).toBe('1.00');
    expect(MoneyValue.fromDecimalString('2').rescale(2).decimalString).toBe('2.00');
  });

  test('stays exact for values beyond double precision', () => {
    const big = '12345678901234567890.12';
    expect(MoneyValue.fromDecimalString(big).decimalString).toBe(big);
  });

  test('rejects malformed input', () => {
    expect(() => MoneyValue.fromDecimalString('abc')).toThrow();
    expect(() => MoneyValue.fromDecimalString('')).toThrow();
    expect(() => new MoneyValue(1n, -1)).toThrow();
  });
});
