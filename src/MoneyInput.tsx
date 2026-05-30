import { forwardRef } from 'react';
import { TextInput, type TextInputProps } from 'react-native';

import type { MoneyValue } from './MoneyValue';
import type { MoneyConfig } from './engine';
import { useMoneyField } from './useMoneyField';

export interface MoneyInputProps
  extends Omit<TextInputProps, 'value' | 'onChangeText' | 'onChange' | 'defaultValue'> {
  /** Locale and behaviour configuration. */
  config?: MoneyConfig;
  /** Initial amount shown when the field mounts. */
  initialValue?: MoneyValue | null;
  /** Called with the parsed amount (or null) on every edit. */
  onChangeValue?: (value: MoneyValue | null) => void;
}

const DEFAULT_CONFIG: MoneyConfig = {};

/**
 * A batteries-included, locale-aware money / number text field for React Native.
 *
 * For the common case just give it a `config` and listen with `onChangeValue`:
 *
 * ```tsx
 * <MoneyInput
 *   config={{ locale: 'de-DE', currency: 'EUR' }}
 *   onChangeValue={(v) => console.log(v?.decimalString)}
 * />
 * ```
 *
 * For more control, drop down to the {@link useMoneyField} hook on your own
 * `TextInput`.
 */
export const MoneyInput = forwardRef<TextInput, MoneyInputProps>(function MoneyInput(
  { config = DEFAULT_CONFIG, initialValue, onChangeValue, keyboardType, ...rest },
  ref,
) {
  const field = useMoneyField({ config, initialValue, onChangeValue });
  return (
    <TextInput
      ref={ref}
      {...rest}
      value={field.text}
      selection={field.selection}
      onChangeText={field.onChangeText}
      onSelectionChange={field.onSelectionChange}
      keyboardType={
        keyboardType ?? (config.allowNegative === false ? 'decimal-pad' : 'numbers-and-punctuation')
      }
    />
  );
});
