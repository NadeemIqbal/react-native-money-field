import TestRenderer, { act } from 'react-test-renderer';

import { MoneyInput } from '../MoneyInput';
import { MoneyValue } from '../MoneyValue';
import { useMoneyField, type MoneyFieldState } from '../useMoneyField';

const usd = { locale: 'en-US', currency: 'USD' } as const;

function hostInput(renderer: TestRenderer.ReactTestRenderer) {
  return renderer.root.find((node) => (node.type as unknown) === 'TextInput');
}

describe('MoneyInput', () => {
  test('formats typed text and reports the parsed value', () => {
    let last: MoneyValue | null = null;
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <MoneyInput config={usd} onChangeValue={(v) => (last = v)} />,
      );
    });
    expect(hostInput(renderer).props.value).toBe('');

    act(() => hostInput(renderer).props.onChangeText('12345'));

    expect(hostInput(renderer).props.value).toBe('$12,345');
    expect(last).not.toBeNull();
    expect(last!.decimalString).toBe('12345');
  });

  test('renders an initial value formatted', () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        <MoneyInput config={usd} initialValue={MoneyValue.fromDecimalString('1234.5')} />,
      );
    });
    expect(hostInput(renderer).props.value).toBe('$1,234.50');
  });
});

describe('useMoneyField', () => {
  function mount(config: typeof usd) {
    const ref: { current: MoneyFieldState | null } = { current: null };
    function Harness() {
      ref.current = useMoneyField({ config });
      return null;
    }
    act(() => {
      TestRenderer.create(<Harness />);
    });
    return ref;
  }

  test('backspacing a grouping separator removes the digit before it', () => {
    const field = mount(usd);
    act(() => field.current!.onChangeText('12345'));
    expect(field.current!.text).toBe('$12,345');

    // Simulate the user deleting the comma from "$12,345" -> "$12345".
    act(() => field.current!.onChangeText('$12345'));
    expect(field.current!.text).toBe('$1,345');
    expect(field.current!.value!.decimalString).toBe('1345');
  });

  test('setValue applies canonical formatting', () => {
    const field = mount(usd);
    act(() => field.current!.setValue(MoneyValue.fromDecimalString('99.5')));
    expect(field.current!.text).toBe('$99.50');
    expect(field.current!.value!.decimalString).toBe('99.50');
  });

  test('rejected edits keep the previous content', () => {
    const ref: { current: MoneyFieldState | null } = { current: null };
    function Harness() {
      ref.current = useMoneyField({ config: { ...usd, max: MoneyValue.fromDecimalString('100') } });
      return null;
    }
    act(() => {
      TestRenderer.create(<Harness />);
    });
    act(() => ref.current!.onChangeText('99'));
    expect(ref.current!.text).toBe('$99');
    act(() => ref.current!.onChangeText('9999'));
    // Over the max bound: content is unchanged.
    expect(ref.current!.text).toBe('$99');
  });
});
