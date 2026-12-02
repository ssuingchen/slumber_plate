// Port of slumber_plate src/scoring/engine.py + recommender/pairings.py
export type Food = {
  id: string; name: string; trp: number; val: number; leu: number; ile: number; tyr: number;
  phe: number; met: number | null; protein: number; carbs: number; fat: number; fiber: number;
  kcal: number; gi: number | null;
};
export type MealItem = { food: Food; grams: number };

export const CONFIG = {
  trpW: 0.6, giW: 0.3, balW: 0.1,
  ratioMin: 0.03, ratioMax: 0.12,
  giLowMax: 55, giMedMax: 69,
  giIdeal: 100, giHighFloor: 15, giUnknown: 50,
  minTrpMg: 100, minCarbG: 15,
  trpRichMin: 150, lowGiCarbMin: 10,
};

export function giCategory(gi: number | null): string {
  if (gi == null) return "Unknown";
  if (gi <= 55) return "Low";
  if (gi <= 69) return "Medium";
  return "High";
}

export function foodLnaa(f: Food) {
  return f.val + f.leu + f.ile + f.tyr + f.phe + (f.met ?? 0);
}
export function foodRatio(f: Food) {
  const l = foodLnaa(f);
  return l > 0 ? f.trp / l : null;
}

export function scoreTrp(ratio: number | null, trp: number, c = CONFIG) {
  if (ratio == null || trp <= 0 || ratio <= 0) return 0;
  if (ratio < c.ratioMin) return 25 * (ratio / c.ratioMin);
  if (ratio >= c.ratioMax) return 100;
  return 25 + 75 * ((ratio - c.ratioMin) / (c.ratioMax - c.ratioMin));
}
export function scoreGi(gi: number | null, c = CONFIG) {
  if (gi == null) return c.giUnknown;
  if (gi <= c.giLowMax) return c.giIdeal;
  if (gi <= c.giMedMax) {
    const frac = (gi - c.giLowMax) / Math.max(1, c.giMedMax - c.giLowMax);
    return 70 - 30 * frac;
  }
  const frac = Math.min(1, (gi - c.giMedMax) / 31);
  return Math.max(c.giHighFloor, 35 - (35 - c.giHighFloor) * frac);
}
export function scoreBalance(trp: number, carbs: number, c = CONFIG) {
  return 50 * Math.min(1, trp / Math.max(1, c.minTrpMg)) + 50 * Math.min(1, carbs / Math.max(1, c.minCarbG));
}

export type Breakdown = ReturnType<typeof evaluateMeal>;

export function evaluateMeal(items: MealItem[], c = CONFIG) {
  let trp = 0, lnaa = 0, carbs = 0, protein = 0, fat = 0, fiber = 0, kcal = 0;
  let giC = 0, giCw = 0, giG = 0, giGw = 0;
  const missingMet: string[] = [];
  for (const { food: f, grams } of items) {
    if (grams <= 0) continue;
    const k = grams / 100;
    trp += f.trp * k;
    lnaa += (f.val + f.leu + f.ile + f.tyr + f.phe) * k;
    if (f.met == null) missingMet.push(f.name); else lnaa += f.met * k;
    const ic = f.carbs * k;
    carbs += ic; protein += f.protein * k; fat += f.fat * k; fiber += f.fiber * k; kcal += f.kcal * k;
    if (f.gi != null) {
      if (ic > 0) { giC += f.gi * ic; giCw += ic; }
      giG += f.gi * grams; giGw += grams;
    }
  }
  const ratio = lnaa > 0 ? trp / lnaa : null;
  const gi = giCw > 0 ? giC / giCw : giGw > 0 ? giG / giGw : null;
  const trpSub = scoreTrp(ratio, trp, c);
  const giSub = scoreGi(gi, c);
  const balSub = scoreBalance(trp, carbs, c);
  const score = Math.max(0, Math.min(100, c.trpW * trpSub + c.giW * giSub + c.balW * balSub));
  const notes: string[] = [];
  notes.push(ratio == null
    ? "Competing amino acids total 0 mg, so the Trp:LNAA ratio can't be calculated."
    : `Trp:LNAA ratio ${ratio.toFixed(4)} (${trp.toFixed(1)} mg Trp / ${lnaa.toFixed(1)} mg LNAA) → ${trpSub.toFixed(1)}/100.`);
  notes.push(gi == null
    ? `No GI data for these foods → neutral GI score (${giSub.toFixed(0)}/100).`
    : `Carb-weighted GI ${gi.toFixed(1)} (${giCategory(gi)}) → ${giSub.toFixed(1)}/100.`);
  notes.push(carbs < c.minCarbG
    ? `Only ${carbs.toFixed(1)} g carbs — pairing with a low-GI carb helps clear competing amino acids.`
    : `${trp.toFixed(1)} mg Trp with ${carbs.toFixed(1)} g carbs supports insulin-assisted transport to the brain.`);
  if (missingMet.length) notes.push(`Methionine missing for: ${missingMet.slice(0, 3).join(", ")}${missingMet.length > 3 ? "…" : ""}`);
  return { trp, lnaa, ratio, carbs, protein, fat, fiber, kcal, gi, giCat: giCategory(gi), trpSub, giSub, balSub, score, notes };
}

export const isLowGiCarb = (f: Food, c = CONFIG) => f.gi != null && f.gi <= c.giLowMax && f.carbs >= c.lowGiCarbMin;
export const isTrpRich = (f: Food, c = CONFIG) => f.trp >= c.trpRichMin;

export type Pairing = { a: Food; b: Food; s: Breakdown };
const sortPairs = (r: Pairing[]) =>
  r.sort((x, y) => y.s.score - x.s.score || (y.s.ratio ?? 0) - (x.s.ratio ?? 0) || y.s.trp - x.s.trp);
const byRatio = (x: Food, y: Food) => (foodRatio(y) ?? 0) - (foodRatio(x) ?? 0) || y.trp - x.trp;

export function carbsForTrp(trpFood: Food, all: Food[], k = 10) {
  return sortPairs(all.filter((f) => f.id !== trpFood.id && isLowGiCarb(f))
    .map((b) => ({ a: trpFood, b, s: evaluateMeal([{ food: trpFood, grams: 100 }, { food: b, grams: 100 }]) }))).slice(0, k);
}
export function trpForCarb(carb: Food, all: Food[], k = 10) {
  const pool = all.filter((f) => f.id !== carb.id && f.trp > 0).sort(byRatio).slice(0, 250);
  return sortPairs(pool.map((b) => ({ a: carb, b, s: evaluateMeal([{ food: carb, grams: 100 }, { food: b, grams: 100 }]) }))).slice(0, k);
}
export function topPairings(all: Food[], k = 10) {
  let tp = all.filter((f) => isTrpRich(f));
  if (!tp.length) tp = all.filter((f) => f.trp > 0);
  tp = tp.sort(byRatio).slice(0, 50);
  const cp = all.filter((f) => isLowGiCarb(f)).sort((x, y) => (x.gi ?? 999) - (y.gi ?? 999) || y.carbs - x.carbs).slice(0, 30);
  const r: Pairing[] = [];
  for (const a of tp) for (const b of cp) if (a.id !== b.id)
    r.push({ a, b, s: evaluateMeal([{ food: a, grams: 100 }, { food: b, grams: 100 }]) });
  return sortPairs(r).slice(0, k);
}

type Row = [string, string, number, number, number, number, number, number, number | null, number, number, number, number, number, number | null];
export function parseFoods(rows: Row[]): Food[] {
  return rows.map((r) => ({ id: r[0], name: r[1], trp: r[2] ?? 0, val: r[3] ?? 0, leu: r[4] ?? 0, ile: r[5] ?? 0, tyr: r[6] ?? 0, phe: r[7] ?? 0, met: r[8], protein: r[9] ?? 0, carbs: r[10] ?? 0, fat: r[11] ?? 0, fiber: r[12] ?? 0, kcal: r[13] ?? 0, gi: r[14] }));
}
