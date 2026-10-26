"""Reference outputs of the Python numerics ported in frontend/lib/server/demo/pymath.ts.

Floats are stored as float.hex() strings so the TypeScript tests can compare
bit for bit. Usage (from backend/): python -m scripts.pymath_golden
"""

import json
import math
import random
import statistics
from pathlib import Path

from app.services.forecasting import fit_damped_holt, forecast

OUTPUT = Path(__file__).resolve().parents[2] / "frontend" / "tests" / "golden" / "pymath.json"


def sample_vector(rng: random.Random) -> list[float]:
    kind = rng.choice(["money", "wide", "tiny", "cancel"])
    size = rng.randint(1, 30)
    if kind == "money":
        return [round(rng.uniform(0, 500_000), 2) for _ in range(size)]
    if kind == "wide":
        return [rng.uniform(-1, 1) * 10 ** rng.randint(-8, 12) for _ in range(size)]
    if kind == "tiny":
        return [rng.uniform(0, 1e-6) for _ in range(size)]
    big = rng.uniform(1e15, 1e16)
    return [big, rng.uniform(0, 10), -big, rng.uniform(0, 10)][: max(2, size % 5)]


def main() -> None:
    rng = random.Random(42)
    vectors = [sample_vector(rng) for _ in range(400)]
    sums = [{"values": [v.hex() for v in vec], "sum": sum(vec).hex(), "fsum": math.fsum(vec).hex()} for vec in vectors]
    stats = [
        {"values": [v.hex() for v in vec], "fmean": statistics.fmean(vec).hex(), "pstdev": statistics.pstdev(vec).hex()}
        for vec in vectors
        if all(abs(v) < 1e300 for v in vec)
    ]
    round_inputs = [rng.uniform(-1e7, 1e7) for _ in range(500)]
    round_inputs += [n / 8 for n in range(-80, 80)]  # exact binary ties (x.125, x.375, ...)
    round_inputs += [n + 0.5 for n in range(-20, 20)] + [0.005, 1.005, 2.675, 1e-9, -1e-9, 123456.785]
    rounds = [{"value": x.hex(), "ndigits": nd, "result": round(x, nd).hex()} for x in round_inputs for nd in (0, 1, 2)]

    holt = []
    for _ in range(250):
        size = rng.randint(0, 24)
        shape = rng.choice(["trend", "noise", "spike", "decline"])
        base, slope = rng.uniform(1e3, 1e6), rng.uniform(-0.05, 0.08)
        noise = 0.25 if shape == "noise" else 0.04
        series = [max(0.0, base * (1 + slope * t) * (1 + rng.gauss(0, noise))) for t in range(size)]
        if shape == "spike" and series:
            series[rng.randrange(len(series))] *= 3
        if shape == "decline":
            series = [value * (0.85**t) for t, value in enumerate(series)]
        series = [round(value, 2) for value in series]
        model = fit_damped_holt(series)
        holt.append(
            {
                "values": [v.hex() for v in series],
                "method": model.method,
                "alpha": model.alpha,
                "beta": model.beta,
                "phi": model.phi,
                "sigma": model.sigma.hex(),
                "forecasts": [[component.hex() for component in forecast(model, h)] for h in (1, 2, 6, 11)],
            }
        )

    payload = {"sums": sums, "stats": stats, "rounds": rounds, "holt": holt}
    OUTPUT.write_text(json.dumps(payload) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(sums)} sum, {len(stats)} stats, {len(rounds)} round and {len(holt)} Holt cases -> {OUTPUT}")


if __name__ == "__main__":
    main()
