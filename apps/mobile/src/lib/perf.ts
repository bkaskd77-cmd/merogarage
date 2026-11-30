import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Start-time number (Step 6D): from the moment the app's code starts to the first Today screen with data.
 * Shown in Settings so a real phone (installed app) can be measured without tools. Not personal data.
 */
const started = Date.now(); // this module is imported first by the root layout
const KEY = "perf.lastStartMs";
let recorded = false;

export function markFirstScreen() {
  if (recorded) return;
  recorded = true;
  void AsyncStorage.setItem(KEY, String(Date.now() - started)).catch(() => undefined);
}

export async function lastStartMs(): Promise<number | null> {
  const v = await AsyncStorage.getItem(KEY).catch(() => null);
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}
