import { useEffect, useRef, useState } from 'react';
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import {
  MoneyInput,
  MoneyValue,
  applyMoneyEdit,
  type MoneyConfig,
} from 'react-native-money-field';

const PRIMARY = '#2E7D32';

/** A locale showcased by the auto-running demo. `sample` is the raw key
 * sequence (using that locale's own decimal mark) the demo "types". */
interface Demo {
  label: string;
  config: MoneyConfig;
  sample: string;
}

const DEMOS: Demo[] = [
  { label: 'en-US / USD', config: { locale: 'en-US', currency: 'USD' }, sample: '12345.67' },
  { label: 'de-DE / EUR', config: { locale: 'de-DE', currency: 'EUR' }, sample: '12345,67' },
  { label: 'hi-IN / INR', config: { locale: 'hi-IN', currency: 'INR' }, sample: '1234567.89' },
  { label: 'ar-EG / EGP', config: { locale: 'ar-EG', currency: 'EGP' }, sample: '12345.67' },
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function App() {
  const [index, setIndex] = useState(0);
  const [heroText, setHeroText] = useState('');
  const [heroValue, setHeroValue] = useState<MoneyValue | null>(null);
  const [interValue, setInterValue] = useState<MoneyValue | null>(null);
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    async function run() {
      await sleep(900);
      let i = 0;
      while (!cancelled.current) {
        const demo = DEMOS[i]!;
        setIndex(i);
        setHeroText('');
        setHeroValue(null);
        await sleep(450);
        let raw = '';
        for (const ch of demo.sample) {
          if (cancelled.current) return;
          raw += ch;
          const result = applyMoneyEdit(raw, raw.length, demo.config);
          if (!result.rejected) {
            setHeroText(result.text);
            setHeroValue(result.value);
          }
          await sleep(230);
        }
        await sleep(1500);
        i = (i + 1) % DEMOS.length;
      }
    }
    run();
    return () => {
      cancelled.current = true;
    };
  }, []);

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.appbar}>
        <Text style={styles.appbarTitle}>react-native-money-field</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.sectionTitle}>Live formatting across locales</Text>
        <Text style={styles.localeLabel}>{DEMOS[index]!.label}</Text>

        <View style={styles.heroBox}>
          <Text style={styles.heroText}>{heroText.length === 0 ? ' ' : heroText}</Text>
        </View>
        <Text style={styles.parsed}>
          Parsed value: {heroValue ? heroValue.decimalString : '(empty)'}
        </Text>

        <View style={styles.divider} />

        <Text style={styles.sectionTitle}>Try it yourself</Text>
        <MoneyInput
          config={{ locale: 'en-US', currency: 'USD' }}
          onChangeValue={setInterValue}
          placeholder="Amount (USD)"
          placeholderTextColor="#9E9E9E"
          style={styles.input}
        />
        <Text style={styles.parsed}>
          Parsed value: {interValue ? interValue.decimalString : '(empty)'}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  appbar: {
    backgroundColor: PRIMARY,
    paddingVertical: 16,
    alignItems: 'center',
  },
  appbarTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  body: {
    padding: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#212121',
  },
  localeLabel: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: '700',
    color: PRIMARY,
  },
  heroBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 8,
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroText: {
    fontSize: 34,
    fontWeight: '600',
    color: '#212121',
  },
  parsed: {
    marginTop: 8,
    fontSize: 12,
    color: '#616161',
  },
  divider: {
    height: 1,
    backgroundColor: '#E0E0E0',
    marginVertical: 32,
  },
  input: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 22,
    color: '#212121',
  },
});
