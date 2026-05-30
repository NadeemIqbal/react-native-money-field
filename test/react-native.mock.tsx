/* Minimal runtime stand-in for `react-native` so the headless logic and the
 * thin `MoneyInput` wrapper can be unit-tested with react-test-renderer in a
 * plain Node environment, without pulling in the native jest preset. Real
 * `react-native` types are still used for type-checking. */
import React from 'react';

export const TextInput = React.forwardRef(function TextInput(
  props: Record<string, unknown>,
  ref: React.Ref<unknown>,
) {
  return React.createElement('TextInput', { ...props, ref });
});

export default { TextInput };
