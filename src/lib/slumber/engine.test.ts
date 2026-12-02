import { describe, expect, it } from "vitest";
import { evaluateMeal, scoreGi, scoreTrp, type Food } from "./engine";
import { hoursBetween } from "./store";
const f = (o: Partial<Food>): Food => ({ id: "x", name: "x", trp: 0, val: 0, leu: 0, ile: 0, tyr: 0, phe: 0, met: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, kcal: 0, gi: null, ...o });
describe("sleep score", () => {
  it("ratio at or above 0.12 gives full Trp component", () => expect(scoreTrp(0.12, 10)).toBe(100));
  it("ratio of 0.03 gives 25", () => expect(scoreTrp(0.03, 10)).toBe(25));
  it("low GI (<=55) scores 100, GI 69 scores 40", () => { expect(scoreGi(55)).toBe(100); expect(scoreGi(69)).toBeCloseTo(40); });
  it("zero LNAA yields no ratio", () => expect(evaluateMeal([{ food: f({ carbs: 100 }), grams: 100 }]).ratio).toBeNull());
  it("weights 60/30/10", () => {
    const r = evaluateMeal([{ food: f({ trp: 120, val: 1000, carbs: 20, gi: 40 }), grams: 100 }]);
    expect(r.score).toBeCloseTo(0.6 * 100 + 0.3 * 100 + 0.1 * 100);
  });
  it("hours before bed wraps past midnight", () => expect(hoursBetween("22:00", "01:00")).toBe(3));
});
