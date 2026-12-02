import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { carbsForTrp, evaluateMeal, foodRatio, parseFoods, topPairings, trpForCarb, type Food, type MealItem, type Pairing } from "@/lib/slumber/engine";
import { hoursBetween, loadState, saveState, uid, type MealLog, type SleepLog } from "@/lib/slumber/store";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Slumber Plate — Evening meals scored for sleep" },
      { name: "description", content: "Build evening meals, see a Sleep Score from the Trp:LNAA ratio and glycemic index, and track how you sleep." },
      { property: "og:title", content: "Slumber Plate — Evening meals scored for sleep" },
      { property: "og:description", content: "Pair tryptophan-rich foods with low-GI carbs and track your sleep quality." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const TABS = ["Build a meal", "Pairings", "Sleep log", "Insights"] as const;
type Tab = (typeof TABS)[number];
const n = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toFixed(d));
const today = () => new Date().toISOString().slice(0, 10);

function Index() {
  const [foods, setFoods] = useState<Food[] | null>(null);
  const [tab, setTab] = useState<Tab>("Build a meal");
  const [meal, setMeal] = useState<MealItem[]>([]);
  const [state, setState] = useState<{ meals: MealLog[]; sleeps: SleepLog[] }>({ meals: [], sleeps: [] });

  useEffect(() => {
    setState(loadState() ?? { meals: [], sleeps: [] });
    fetch("/data/foods.json").then((r) => r.json()).then((rows) => setFoods(parseFoods(rows)));
  }, []);
  const update = (s: typeof state) => { setState(s); saveState(s); };


  return (
    <div className="min-h-screen">
      <header className="mx-auto max-w-6xl px-5 pb-6 pt-12">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-primary">☾ Slumber Plate</p>
        <h1 className="mt-3 max-w-3xl text-4xl font-bold leading-tight md:text-5xl">Eat for the night ahead.</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Pair tryptophan-rich foods with low-GI carbs, see a Sleep Score built on the Trp:LNAA ratio, then log how you slept.
          Based on St-Onge et al. (2016), <em>Effects of Diet on Sleep Quality</em>.
        </p>
        <nav className="mt-8 flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button key={t} onClick={() => setTab(t)} className={t === tab ? "btn" : "btn-ghost"}>{t}{t === "Build a meal" && meal.length ? ` (${meal.length})` : ""}</button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16">
        {!foods ? <div className="panel text-muted-foreground">Loading 8,789 foods…</div> :
          tab === "Build a meal" ? <Builder foods={foods} meal={meal} setMeal={setMeal} onLog={(m) => { update({ ...state, meals: [m, ...state.meals] }); setMeal([]); setTab("Sleep log"); }} /> :
          tab === "Pairings" ? <Pairings foods={foods} onAdd={(p) => { setMeal([{ food: p.a, grams: 100 }, { food: p.b, grams: 100 }]); setTab("Build a meal"); }} /> :
          tab === "Sleep log" ? <SleepLogView state={state} update={update} /> :
          <Insights state={state} />}
        <p className="mt-10 text-center text-xs text-muted-foreground">
          Educational &amp; personal tracking only — not medical advice. Consult a qualified healthcare professional before making significant dietary or sleep-related changes.
        </p>
      </main>
    </div>
  );
}

function FoodSearch({ foods, onPick, placeholder = "Search foods, e.g. turkey, oats, milk" }: { foods: Food[]; onPick: (f: Food) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    return foods.filter((f) => f.name.toLowerCase().includes(s))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(s)) - Number(a.name.toLowerCase().startsWith(s)) || Number(b.gi != null) - Number(a.gi != null) || b.trp - a.trp)
      .slice(0, 25);
  }, [q, foods]);
  return (
    <div>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {results.length > 0 && (
        <ul className="mt-2 max-h-80 divide-y divide-border overflow-auto rounded-lg border border-border">
          {results.map((f) => (
            <li key={f.id}>
              <button onClick={() => { onPick(f); setQ(""); }} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-secondary">
                <span>{f.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">Trp {n(f.trp, 0)} mg · ratio {n(foodRatio(f), 3)}{f.gi != null ? ` · GI ${f.gi}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto h-36 w-36">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--muted)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--primary)" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} style={{ transition: "stroke-dashoffset .5s" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-4xl font-bold">{Math.round(score)}</span>
        <span className="text-xs text-muted-foreground">Sleep Score</span>
      </div>
    </div>
  );
}

function Builder({ foods, meal, setMeal, onLog }: { foods: Food[]; meal: MealItem[]; setMeal: (m: MealItem[]) => void; onLog: (m: MealLog) => void }) {
  const s = evaluateMeal(meal);
  const [date, setDate] = useState(today());
  const [time, setTime] = useState("19:00");
  const [bed, setBed] = useState("23:00");
  const [notes, setNotes] = useState("");
  const hours = hoursBetween(time, bed);
  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <section className="panel space-y-4">
        <h2 className="text-xl font-semibold">Your evening meal</h2>
        <FoodSearch foods={foods} onPick={(f) => setMeal([...meal, { food: f, grams: 100 }])} />
        {meal.length === 0 ? <p className="text-sm text-muted-foreground">Add foods above, or pick a ready-made pairing from the Pairings tab.</p> : (
          <ul className="space-y-2">
            {meal.map((m, i) => (
              <li key={i} className="flex items-center gap-3 rounded-lg bg-secondary/60 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.food.name}</p>
                  <p className="text-xs text-muted-foreground">Trp {n(m.food.trp * m.grams / 100, 0)} mg · {n(m.food.carbs * m.grams / 100)} g carbs{m.food.gi != null ? ` · GI ${m.food.gi}` : ""}</p>
                </div>
                <input type="number" min={0} className="field w-20" value={m.grams} onChange={(e) => setMeal(meal.map((x, j) => j === i ? { ...x, grams: Number(e.target.value) } : x))} />
                <span className="text-xs text-muted-foreground">g</span>
                <button className="btn-ghost" aria-label="Remove" onClick={() => setMeal(meal.filter((_, j) => j !== i))}>✕</button>
              </li>
            ))}
          </ul>
        )}
        {meal.length > 0 && (
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="font-semibold">Log this meal</h3>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="label">Date</label><input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div><label className="label">Meal time</label><input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} /></div>
              <div><label className="label">Bedtime</label><input type="time" className="field" value={bed} onChange={(e) => setBed(e.target.value)} /></div>
            </div>
            <p className="text-xs text-muted-foreground">{hours != null ? `${hours} hours before bed` : ""}</p>
            <input className="field" placeholder="Notes (caffeine, stress, exercise…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button className="btn" onClick={() => onLog({ id: uid(), date, time, bedtime: bed, hoursBeforeBed: hours, foods: meal.map((m) => ({ name: m.food.name, grams: m.grams })), trp: s.trp, lnaa: s.lnaa, ratio: s.ratio, gi: s.gi, giCat: s.giCat, score: s.score, notes })}>Save meal</button>
          </div>
        )}
      </section>
      <section className="panel glow space-y-4">
        <ScoreRing score={meal.length ? s.score : 0} />
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Trp" value={`${n(s.trp, 0)} mg`} />
          <Stat label="Competing LNAAs" value={`${n(s.lnaa, 0)} mg`} />
          <Stat label="Trp:LNAA" value={n(s.ratio, 4)} />
          <Stat label="Effective GI" value={`${n(s.gi, 0)} · ${s.giCat}`} />
          <Stat label="Carbs" value={`${n(s.carbs)} g`} />
          <Stat label="Calories" value={`${n(s.kcal, 0)}`} />
        </div>
        <div className="space-y-2">
          <Bar label="Trp:LNAA (60%)" v={s.trpSub} />
          <Bar label="GI suitability (30%)" v={s.giSub} />
          <Bar label="Meal balance (10%)" v={s.balSub} />
        </div>
        {meal.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{s.notes.map((t) => <li key={t}>{t}</li>)}</ul>}
      </section>
    </div>
  );
}

const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="stat"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 text-sm font-semibold">{value}</p></div>
);
const Bar = ({ label, v }: { label: string; v: number }) => (
  <div>
    <div className="flex justify-between text-xs"><span>{label}</span><span className="text-muted-foreground">{v.toFixed(0)}/100</span></div>
    <div className="mt-1 h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${v}%` }} /></div>
  </div>
);

function Pairings({ foods, onAdd }: { foods: Food[]; onAdd: (p: Pairing) => void }) {
  const [mode, setMode] = useState<"top" | "carb" | "trp">("top");
  const [pick, setPick] = useState<Food | null>(null);
  const results = useMemo(() => mode === "top" ? topPairings(foods) : pick ? (mode === "carb" ? carbsForTrp(pick, foods) : trpForCarb(pick, foods)) : [], [mode, pick, foods]);
  return (
    <section className="panel space-y-4">
      <h2 className="text-xl font-semibold">Smart pairings</h2>
      <div className="flex flex-wrap gap-2">
        <button className={mode === "top" ? "btn" : "btn-ghost"} onClick={() => setMode("top")}>Best overall</button>
        <button className={mode === "carb" ? "btn" : "btn-ghost"} onClick={() => { setMode("carb"); setPick(null); }}>Find a carb for my protein</button>
        <button className={mode === "trp" ? "btn" : "btn-ghost"} onClick={() => { setMode("trp"); setPick(null); }}>Find a protein for my carb</button>
      </div>
      {mode !== "top" && (pick
        ? <p className="text-sm">Pairing with <strong>{pick.name}</strong> <button className="btn-ghost ml-2" onClick={() => setPick(null)}>Change</button></p>
        : <FoodSearch foods={foods} onPick={setPick} placeholder={mode === "carb" ? "Pick a tryptophan-rich food…" : "Pick a carbohydrate…"} />)}
      {results.length === 0 && (mode === "top" || pick) && <p className="text-sm text-muted-foreground">No low-GI matches found in the dataset for this food.</p>}
      <ol className="space-y-2">
        {results.map((p, i) => (
          <li key={p.a.id + p.b.id} className="flex items-center gap-4 rounded-lg bg-secondary/60 px-4 py-3">
            <span className="font-display text-2xl font-bold text-primary">{Math.round(p.s.score)}</span>
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium">{i + 1}. {p.a.name}</p>
              <p className="truncate text-muted-foreground">+ {p.b.name}{p.b.gi != null ? ` (GI ${p.b.gi})` : ""}</p>
              <p className="text-xs text-muted-foreground">Ratio {n(p.s.ratio, 4)} · Trp {n(p.s.trp, 0)} mg · GI {n(p.s.gi, 0)} · 100 g each</p>
            </div>
            <button className="btn-ghost" onClick={() => onAdd(p)}>Use</button>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SleepLogView({ state, update }: { state: { meals: MealLog[]; sleeps: SleepLog[] }; update: (s: { meals: MealLog[]; sleeps: SleepLog[] }) => void }) {
  const [f, setF] = useState({ date: today(), mealId: state.meals[0]?.id ?? "", quality: 3, latency: "", awakenings: "", alertness: 3, notes: "" });
  const save = () => {
    update({ ...state, sleeps: [{ id: uid(), mealId: f.mealId || null, date: f.date, quality: f.quality, latency: f.latency === "" ? null : Number(f.latency), awakenings: f.awakenings === "" ? null : Number(f.awakenings), alertness: f.alertness, notes: f.notes }, ...state.sleeps] });
    setF({ ...f, notes: "", latency: "", awakenings: "" });
  };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">How did you sleep?</h2>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Sleep date</label><input type="date" className="field" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div><label className="label">Linked meal</label>
            <select className="field" value={f.mealId} onChange={(e) => setF({ ...f, mealId: e.target.value })}>
              <option value="">None</option>
              {state.meals.map((m) => <option key={m.id} value={m.id}>{m.date} · score {Math.round(m.score)}</option>)}
            </select></div>
        </div>
        <Rating label="Overall sleep quality" v={f.quality} set={(v) => setF({ ...f, quality: v })} />
        <Rating label="Morning alertness" v={f.alertness} set={(v) => setF({ ...f, alertness: v })} />
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">Minutes to fall asleep</label><input type="number" min={0} className="field" value={f.latency} onChange={(e) => setF({ ...f, latency: e.target.value })} /></div>
          <div><label className="label">Night awakenings</label><input type="number" min={0} className="field" value={f.awakenings} onChange={(e) => setF({ ...f, awakenings: e.target.value })} /></div>
        </div>
        <input className="field" placeholder="Notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <button className="btn" onClick={save}>Save sleep feedback</button>
      </section>
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">Recent logs</h2>
        {state.meals.length === 0 && state.sleeps.length === 0 && <p className="text-sm text-muted-foreground">Nothing logged yet. Logs are saved in this browser.</p>}
        {state.meals.map((m) => {
          const sl = state.sleeps.find((s) => s.mealId === m.id);
          return (
            <div key={m.id} className="rounded-lg bg-secondary/60 p-3 text-sm">
              <div className="flex justify-between"><strong>{m.date} · {m.time}</strong><span className="text-primary">Score {Math.round(m.score)}</span></div>
              <p className="text-muted-foreground">{m.foods.map((x) => `${x.name} (${x.grams} g)`).join(", ")}</p>
              <p className="text-xs text-muted-foreground">Ratio {n(m.ratio, 4)} · GI {n(m.gi, 0)} · {m.hoursBeforeBed ?? "—"} h before bed</p>
              {sl && <p className="mt-1 text-xs text-success">Slept {sl.quality}/5 · alertness {sl.alertness ?? "—"}/5</p>}
              <button className="mt-2 text-xs text-muted-foreground underline" onClick={() => update({ meals: state.meals.filter((x) => x.id !== m.id), sleeps: state.sleeps.map((s) => s.mealId === m.id ? { ...s, mealId: null } : s) })}>Delete</button>
            </div>
          );
        })}
      </section>
    </div>
  );
}

const Rating = ({ label, v, set }: { label: string; v: number; set: (v: number) => void }) => (
  <div><span className="label">{label} (1–5)</span>
    <div className="flex gap-2">{[1, 2, 3, 4, 5].map((i) => <button key={i} onClick={() => set(i)} className={i === v ? "btn" : "btn-ghost"}>{i}</button>)}</div>
  </div>
);

function Insights({ state }: { state: { meals: MealLog[]; sleeps: SleepLog[] } }) {
  const pairs = state.sleeps.filter((s) => s.mealId).map((s) => ({ s, m: state.meals.find((m) => m.id === s.mealId)! })).filter((p) => p.m).sort((a, b) => a.m.date.localeCompare(b.m.date));
  const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  const good = pairs.filter((p) => p.m.giCat === "Low" && (p.m.ratio ?? 0) >= 0.06);
  const other = pairs.filter((p) => !good.includes(p));
  const best = [...pairs].sort((a, b) => b.s.quality - a.s.quality || b.m.score - a.m.score).slice(0, 5);
  if (!pairs.length) return <div className="panel text-muted-foreground">Log a meal, then link next-morning sleep feedback to it to see trends here.</div>;
  const W = 600, H = 180, x = (i: number) => pairs.length === 1 ? W / 2 : 20 + (i * (W - 40)) / (pairs.length - 1);
  const line = (f: (p: (typeof pairs)[number]) => number) => pairs.map((p, i) => `${i ? "L" : "M"}${x(i)},${H - 15 - f(p) * (H - 30)}`).join(" ");
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <section className="panel">
        <h2 className="text-xl font-semibold">Sleep Score vs. how you slept</h2>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full">
          <path d={line((p) => p.m.score / 100)} fill="none" stroke="var(--primary)" strokeWidth="2.5" />
          <path d={line((p) => (p.s.quality - 1) / 4)} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeDasharray="6 4" />
        </svg>
        <p className="mt-2 text-xs text-muted-foreground"><span className="text-primary">━ Sleep Score</span> · <span className="text-accent">╌ Sleep quality</span></p>
      </section>
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">Summary</h2>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Low-GI + high ratio nights" value={`${n(avg(good.map((p) => p.s.quality)))} / 5 (${good.length})`} />
          <Stat label="Other nights" value={`${n(avg(other.map((p) => p.s.quality)))} / 5 (${other.length})`} />
        </div>
        <h3 className="pt-2 font-semibold">Best combinations</h3>
        <ul className="space-y-1 text-sm">{best.map((p) => <li key={p.s.id} className="text-muted-foreground"><span className="text-foreground">{p.s.quality}/5</span> — {p.m.foods.map((f) => f.name).join(" + ")}</li>)}</ul>
      </section>
    </div>
  );
}

