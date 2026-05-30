# Changelog

## 0.1.0

Initial release.

- `MoneyValue`: exact, precision-safe value model backed by `bigint` minor units
  and a scale, with comparison, half-up `rescale`, and trailing-zero-insensitive
  equality.
- `MoneyConfig`: immutable locale and behaviour configuration (locale, currency,
  fraction digits, sign, bounds, symbol position, grouping, symbol override).
- `formatMoney` / `parseMoney` / `applyMoneyEdit` / `isMoneySignificant`: pure
  engine functions driven by the runtime's built-in `Intl` data.
- `useMoneyField`: headless controller hook returning the formatted text,
  controlled selection, parsed value, and `TextInput` handlers, with a
  significant-character caret and separator-aware backspace.
- `MoneyInput`: batteries-included, locale-aware money / number text field that
  forwards every other `TextInput` prop.
- Pure TypeScript with no native modules; locale data comes from the JavaScript
  engine's `Intl`.
