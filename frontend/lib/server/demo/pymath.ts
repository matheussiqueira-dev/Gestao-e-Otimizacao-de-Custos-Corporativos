/**
 * Bit-exact ports of the Python numerics used by the backend services, so the
 * demo engine returns the same floats as the API:
 *
 * - `pySum`: CPython >= 3.12 `sum()` over floats (Neumaier compensated summation).
 * - `fsum` / `fmean`: `math.fsum` (correctly rounded) and `statistics.fmean`.
 * - `pstdev`: `statistics.pstdev` (exact rational variance, correctly rounded sqrt).
 * - `pyRound`: `round(x, ndigits)` (correctly rounded, ties to even).
 *
 * Exact arithmetic relies on every finite double being m * 2^e with integer m.
 */

type Exact = { mantissa: bigint; exponent: number };

const view = new DataView(new ArrayBuffer(8));

function toExact(value: number): Exact {
  if (!Number.isFinite(value)) {
    throw new RangeError("Non-finite values are not supported");
  }
  if (value === 0) {
    return { mantissa: 0n, exponent: 0 };
  }
  view.setFloat64(0, value);
  const high = view.getUint32(0);
  const low = view.getUint32(4);
  const biasedExponent = (high >>> 20) & 0x7ff;
  let mantissa = (BigInt(high & 0xfffff) << 32n) | BigInt(low);
  let exponent = -1074;
  if (biasedExponent !== 0) {
    mantissa |= 1n << 52n;
    exponent = biasedExponent - 1075;
  }
  return { mantissa: high >>> 31 ? -mantissa : mantissa, exponent };
}

/** Integers a_i with a shared exponent E such that values[i] === a_i * 2^E. */
function alignExact(values: number[]): { integers: bigint[]; exponent: number } {
  const exacts = values.map(toExact);
  const exponent = Math.min(0, ...exacts.map((item) => item.exponent));
  return { integers: exacts.map((item) => item.mantissa << BigInt(item.exponent - exponent)), exponent };
}

/** Nearest double to integer * 2^exponent (Number(bigint) rounds ties to even; power-of-two scaling is exact). */
function scaledToNumber(integer: bigint, exponent: number): number {
  return Number(integer) * 2 ** exponent;
}

function bitLength(value: bigint): number {
  return value === 0n ? 0 : (value < 0n ? -value : value).toString(2).length;
}

function isqrt(value: bigint): bigint {
  if (value < 2n) {
    return value;
  }
  // Newton iteration from an initial guess above the root.
  let x = 1n << BigInt(Math.ceil(bitLength(value) / 2));
  for (;;) {
    const y = (x + value / x) >> 1n;
    if (y >= x) {
      return x;
    }
    x = y;
  }
}

function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    [x, y] = [y, x % y];
  }
  return x;
}

/** CPython 3.12+ `sum(floats)`: Neumaier summation with the compensation added at the end. */
export function pySum(values: Iterable<number>): number {
  let total = 0;
  let compensation = 0;
  for (const value of values) {
    const next = total + value;
    if (Math.abs(total) >= Math.abs(value)) {
      compensation += total - next + value;
    } else {
      compensation += value - next + total;
    }
    total = next;
  }
  return compensation !== 0 && Number.isFinite(compensation) ? total + compensation : total;
}

/** `math.fsum`: the exact sum, rounded once. */
export function fsum(values: number[]): number {
  const { integers, exponent } = alignExact(values);
  return scaledToNumber(
    integers.reduce((sum, item) => sum + item, 0n),
    exponent
  );
}

/** `statistics.fmean` (unweighted). */
export function fmean(values: number[]): number {
  if (values.length === 0) {
    throw new RangeError("fmean requires at least one data point");
  }
  return fsum(values) / values.length;
}

/** `statistics._float_sqrt_of_frac`: sqrt(n / m) correctly rounded (round-to-odd intermediate). */
function floatSqrtOfFraction(n: bigint, m: bigint): number {
  const SQRT_BIT_WIDTH = 109; // 2 * 53 + 3
  const integerSqrtRto = (num: bigint, den: bigint) => {
    const root = isqrt(num / den);
    return root * root * den !== num ? root | 1n : root;
  };
  const q = Math.floor((bitLength(n) - bitLength(m) - SQRT_BIT_WIDTH) / 2);
  if (q >= 0) {
    return Number(integerSqrtRto(n, m << BigInt(2 * q)) << BigInt(q));
  }
  return scaledToNumber(integerSqrtRto(n << BigInt(-2 * q), m), q);
}

/** `statistics.pstdev`: population standard deviation. */
export function pstdev(values: number[]): number {
  const count = BigInt(values.length);
  if (count === 0n) {
    throw new RangeError("pstdev requires at least one data point");
  }
  const { integers, exponent } = alignExact(values);
  const sum = integers.reduce((total, item) => total + item, 0n);
  const sumOfSquares = integers.reduce((total, item) => total + item * item, 0n);
  // Variance = (n * Σa² - (Σa)²) / n² * 2^(2E), as an exact reduced fraction.
  let numerator = count * sumOfSquares - sum * sum;
  let denominator = count * count;
  if (exponent >= 0) {
    numerator <<= BigInt(2 * exponent);
  } else {
    denominator <<= BigInt(-2 * exponent);
  }
  if (numerator === 0n) {
    return 0;
  }
  const divisor = gcd(numerator, denominator);
  return floatSqrtOfFraction(numerator / divisor, denominator / divisor);
}

/** Python `round(x, ndigits)` for ndigits >= 0: correctly rounded decimal, ties to even. */
export function pyRound(value: number, ndigits = 0): number {
  if (value === 0 || !Number.isFinite(value)) {
    return value;
  }
  const { mantissa, exponent } = toExact(value);
  const scale = 10n ** BigInt(ndigits);
  if (exponent >= 0) {
    return value; // already an integer
  }
  const negative = mantissa < 0n;
  const scaled = (negative ? -mantissa : mantissa) * scale;
  const denominator = 1n << BigInt(-exponent);
  let quotient = scaled / denominator;
  const twiceRemainder = (scaled % denominator) * 2n;
  if (twiceRemainder > denominator || (twiceRemainder === denominator && quotient % 2n === 1n)) {
    quotient += 1n;
  }
  const rounded = Number(quotient) / Number(scale);
  return negative ? -rounded : rounded;
}
