import { useCallback, useMemo, useRef, useState } from 'react';
import type { TextInputProps } from 'react-native';

import { MoneyValue } from './MoneyValue';
import {
  applyMoneyEdit,
  formatMoney,
  isMoneySignificant,
  parseMoney,
  type MoneyConfig,
} from './engine';

export interface UseMoneyFieldOptions {
  /** Locale and behaviour configuration. */
  config: MoneyConfig;
  /** Initial amount shown when the field mounts. */
  initialValue?: MoneyValue | null;
  /** Called with the parsed amount (or null) on every edit. */
  onChangeValue?: (value: MoneyValue | null) => void;
}

export interface MoneyFieldState {
  /** The formatted text to feed a `TextInput`'s `value`. */
  text: string;
  /** The controlled selection to feed a `TextInput`'s `selection`. */
  selection: { start: number; end: number };
  /** The parsed amount, or null when the field is empty. */
  value: MoneyValue | null;
  /** Wire to `TextInput.onChangeText`. */
  onChangeText: (next: string) => void;
  /** Wire to `TextInput.onSelectionChange`. */
  onSelectionChange: NonNullable<TextInputProps['onSelectionChange']>;
  /** Imperatively set the field to the canonical formatting of `next`. */
  setValue: (next: MoneyValue | null) => void;
}

// Index just after the first differing character, scanning from the left.
function firstDifference(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return i + 1;
  }
  return n + 1;
}

// Best-effort caret derived from the diff between the old and new raw text.
function caretFromDiff(oldText: string, newText: string): number {
  let i = 0;
  const min = Math.min(oldText.length, newText.length);
  while (i < min && oldText[i] === newText[i]) i++;
  if (newText.length >= oldText.length) {
    return i + (newText.length - oldText.length);
  }
  return i;
}

/**
 * Headless controller for a locale-aware money input. Returns the formatted
 * `text`, controlled `selection`, parsed `value`, and the handlers to wire onto
 * any `TextInput`. {@link MoneyInput} is a thin wrapper around this hook.
 */
export function useMoneyField(options: UseMoneyFieldOptions): MoneyFieldState {
  const { config, initialValue, onChangeValue } = options;

  const initialText = useMemo(
    () => (initialValue == null ? '' : formatMoney(initialValue, config)),
    // Only seed once; later config changes are handled in onChangeText / setValue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [text, setText] = useState<string>(initialText);
  const [selection, setSelection] = useState<{ start: number; end: number }>({
    start: initialText.length,
    end: initialText.length,
  });
  const textRef = useRef<string>(initialText);
  textRef.current = text;

  const onSelectionChange = useCallback<NonNullable<TextInputProps['onSelectionChange']>>(
    (event) => {
      setSelection(event.nativeEvent.selection);
    },
    [],
  );

  const onChangeText = useCallback(
    (next: string) => {
      const old = textRef.current;
      let working = next;
      let caret = caretFromDiff(old, next);

      // When a single insignificant char (grouping separator, symbol, space)
      // was backspaced, also remove the significant char immediately before it.
      if (old.length === next.length + 1) {
        const removedAt = firstDifference(old, next);
        if (removedAt > 0 && removedAt <= old.length) {
          const removed = old[removedAt - 1]!;
          if (!isMoneySignificant(removed, config)) {
            const dropAt = removedAt - 2;
            if (dropAt >= 0 && dropAt < working.length) {
              working = working.slice(0, dropAt) + working.slice(dropAt + 1);
              caret = dropAt;
            }
          }
        }
      }

      const result = applyMoneyEdit(working, caret, config);
      if (result.rejected) {
        // Keep the previous content; re-assert the controlled selection.
        setSelection((s) => ({ ...s }));
        return;
      }
      setText(result.text);
      textRef.current = result.text;
      setSelection({ start: result.selection, end: result.selection });
      onChangeValue?.(result.value);
    },
    [config, onChangeValue],
  );

  const setValue = useCallback(
    (next: MoneyValue | null) => {
      const formatted = next == null ? '' : formatMoney(next, config);
      setText(formatted);
      textRef.current = formatted;
      setSelection({ start: formatted.length, end: formatted.length });
      onChangeValue?.(next == null ? null : parseMoney(formatted, config));
    },
    [config, onChangeValue],
  );

  const value = useMemo(() => parseMoney(text, config), [text, config]);

  return { text, selection, value, onChangeText, onSelectionChange, setValue };
}
