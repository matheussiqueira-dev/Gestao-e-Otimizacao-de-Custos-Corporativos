/**
 * Bit-for-bit checks of the Python numerics port against reference values
 * produced by CPython (backend/scripts/pymath_golden.py, floats as float.hex()).
 */
import { describe, expect, it } from "vitest";

import { fitDampedHolt, forecast } from "@/lib/server/demo/forecasting";
import { fmean, fsum, pstdev, pyRound, pySum } from "@/lib/server/demo/pymath";

import reference from "./golden/pymath.json";

/** Parses Python's float.hex() output, e.g. "-0x1.8000000000000p+3". */
function fromHex(text: string): number {
  const match = /^(-?)0x([01])\.([0-9a-f]+)p([+-]\d+)$/.exec(text);
  if (!match) {
    throw new Error(`Unexpected float.hex value: ${text}`);
  }
  const [, sign, lead, fraction, exponent] = match;
  const mantissa = (BigInt(lead) << BigInt(fraction.length * 4)) | BigInt(`0x${fraction}`);
  const value = Number(mantissa) * 2 ** (Number(exponent) - fraction.length * 4);
  return sign ? -value : value;
}

const bits = (value: number) => (Object.is(value, -0) ? "-0" : value.toString());

describe("pymath matches CPython bit for bit", () => {
  it("sum() and math.fsum()", () => {
    for (const item of reference.sums) {
      const values = item.values.map(fromHex);
      expect(bits(pySum(values))).toBe(bits(fromHex(item.sum)));
      expect(bits(fsum(values))).toBe(bits(fromHex(item.fsum)));
    }
  });

  it("statistics.fmean() and statistics.pstdev()", () => {
    for (const item of reference.stats) {
      const values = item.values.map(fromHex);
      expect(bits(fmean(values))).toBe(bits(fromHex(item.fmean)));
      expect(bits(pstdev(values))).toBe(bits(fromHex(item.pstdev)));
    }
  });

  it("round(x, ndigits) including exact binary ties", () => {
    for (const item of reference.rounds) {
      expect(bits(pyRound(fromHex(item.value), item.ndigits))).toBe(bits(fromHex(item.result)));
    }
  });

  it("damped Holt: same parameters, sigma and forecasts as the backend", () => {
    for (const item of reference.holt) {
      const model = fitDampedHolt(item.values.map(fromHex));
      expect([model.method, model.alpha, model.beta, model.phi]).toEqual([item.method, item.alpha, item.beta, item.phi]);
      expect(bits(model.sigma)).toBe(bits(fromHex(item.sigma)));
      [1, 2, 6, 11].forEach((horizon, index) => {
        expect(forecast(model, horizon).map(bits)).toEqual(item.forecasts[index].map((value) => bits(fromHex(value))));
      });
    }
  });
});
