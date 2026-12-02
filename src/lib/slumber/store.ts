export type MealLog = {
  id: string; date: string; time: string; bedtime: string; hoursBeforeBed: number | null;
  foods: { name: string; grams: number }[]; trp: number; lnaa: number; ratio: number | null;
  gi: number | null; giCat: string; score: number; notes: string;
};
export type SleepLog = {
  id: string; mealId: string | null; date: string; quality: number; latency: number | null;
  awakenings: number | null; alertness: number | null; notes: string;
};
const KEY = "slumber_plate_v1";
type State = { meals: MealLog[]; sleeps: SleepLog[] };
export function loadState(): State {
  try { return JSON.parse(localStorage.getItem(KEY) || "") as State; } catch { return { meals: [], sleeps: [] }; }
}
export function saveState(s: State) { localStorage.setItem(KEY, JSON.stringify(s)); }
export const uid = () => Math.random().toString(36).slice(2, 10);

export function hoursBetween(meal: string, bed: string): number | null {
  if (!meal || !bed) return null;
  const [mh, mm] = meal.split(":").map(Number); const [bh, bm] = bed.split(":").map(Number);
  let d = (bh ?? 0) * 60 + (bm ?? 0) - ((mh ?? 0) * 60 + (mm ?? 0)); if (d < 0) d += 1440;
  return Math.round((d / 60) * 10) / 10;
}
