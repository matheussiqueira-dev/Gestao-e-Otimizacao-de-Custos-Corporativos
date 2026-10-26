"""Goal seek: a plan of cuts that reaches a savings target with the least disruption.

Phase 1 removes excess growth (cost above the previous equivalent period) from
the cost center x category buckets, largest first. Phase 2 spreads whatever is
left as one uniform percent of baseline over the remaining capacity
("water-filling"). Every bucket is capped at `max_cut_percent` of its baseline
and protected categories are never cut.

Written with explicit loops and a fixed operation order: the demo engine
(frontend/lib/server/demo/engine.ts) mirrors it bit for bit.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

from app.repositories.cost_repository import CostRepository
from app.schemas.costs import CostFilters
from app.schemas.simulations import GoalSeekCenter, GoalSeekItem, GoalSeekRequest, GoalSeekResponse


@dataclass
class _Bucket:
    cost_center_id: int
    cost_center: str
    category_id: int
    category: str
    baseline: float
    growth: float
    cap: float
    protected: bool
    growth_cut: float = 0.0
    proportional_cut: float = 0.0


class GoalSeekService:
    def __init__(self, repository: CostRepository) -> None:
        self.repository = repository

    def plan(self, payload: GoalSeekRequest) -> GoalSeekResponse:
        days = max(30, (payload.end_date - payload.start_date).days + 1)
        previous_end = payload.start_date - timedelta(days=1)
        previous_start = previous_end - timedelta(days=days - 1)
        current = self.repository.get_simulation_matrix(
            CostFilters(start_date=payload.start_date, end_date=payload.end_date, cost_center_ids=payload.cost_center_ids)
        )
        previous = self.repository.get_simulation_matrix(
            CostFilters(start_date=previous_start, end_date=previous_end, cost_center_ids=payload.cost_center_ids)
        )
        previous_by_bucket = {(row["cost_center_id"], row["category_id"]): row["total_amount"] for row in previous}
        protected = set(payload.protected_category_ids)
        cap_ratio = payload.max_cut_percent / 100

        buckets = [
            _Bucket(
                cost_center_id=row["cost_center_id"],
                cost_center=row["cost_center_name"],
                category_id=row["category_id"],
                category=row["category_name"],
                baseline=row["total_amount"],
                growth=max(0.0, row["total_amount"] - previous_by_bucket.get((row["cost_center_id"], row["category_id"]), 0.0)),
                cap=row["total_amount"] * cap_ratio,
                protected=row["category_id"] in protected,
            )
            for row in current
        ]
        candidates = [bucket for bucket in buckets if not bucket.protected and bucket.baseline > 0]

        remaining = payload.target_savings
        # Phase 1: excess growth first, largest first (stable on ties).
        for bucket in sorted(candidates, key=lambda item: min(item.growth, item.cap), reverse=True):
            if remaining <= 0:
                break
            take = min(min(bucket.growth, bucket.cap), remaining)
            bucket.growth_cut = take
            remaining -= take

        # Phase 2: one uniform extra percent of baseline over the remaining capacity.
        if remaining > 0:
            pool_items = [bucket for bucket in candidates if bucket.cap - bucket.growth_cut > 0]
            pool_items.sort(key=lambda item: (item.cap - item.growth_cut) / item.baseline)
            pool = 0.0
            for bucket in pool_items:
                pool += bucket.baseline
            for index, bucket in enumerate(pool_items):
                capacity = bucket.cap - bucket.growth_cut
                share = remaining / pool
                if share * bucket.baseline <= capacity:
                    for other in pool_items[index:]:
                        other.proportional_cut = share * other.baseline
                    remaining = 0.0
                    break
                bucket.proportional_cut = capacity
                remaining -= capacity
                pool -= bucket.baseline

        return self._response(payload, buckets, candidates, remaining)

    @staticmethod
    def _response(payload: GoalSeekRequest, buckets: list[_Bucket], candidates: list[_Bucket], remaining: float) -> GoalSeekResponse:
        items: list[GoalSeekItem] = []
        cuts: list[float] = []
        center_names: dict[int, str] = {}
        center_baseline: dict[int, float] = {}
        center_cut: dict[int, float] = {}
        for bucket in buckets:
            cut = bucket.growth_cut + bucket.proportional_cut
            center_names.setdefault(bucket.cost_center_id, bucket.cost_center)
            center_baseline[bucket.cost_center_id] = center_baseline.get(bucket.cost_center_id, 0.0) + bucket.baseline
            center_cut[bucket.cost_center_id] = center_cut.get(bucket.cost_center_id, 0.0) + cut
            if cut <= 0:
                continue
            cuts.append(cut)
            items.append(
                GoalSeekItem(
                    cost_center_id=bucket.cost_center_id,
                    cost_center=bucket.cost_center,
                    category_id=bucket.category_id,
                    category=bucket.category,
                    baseline_amount=round(bucket.baseline, 2),
                    growth_vs_previous=round(bucket.growth, 2),
                    growth_cut=round(bucket.growth_cut, 2),
                    proportional_cut=round(bucket.proportional_cut, 2),
                    cut_amount=round(cut, 2),
                    cut_percent=round(cut / bucket.baseline * 100, 2),
                )
            )
        items.sort(key=lambda item: item.cut_amount, reverse=True)

        by_center = [
            GoalSeekCenter(
                cost_center_id=center_id,
                cost_center=name,
                baseline_amount=round(center_baseline[center_id], 2),
                cut_amount=round(center_cut[center_id], 2),
                cut_percent=round(center_cut[center_id] / center_baseline[center_id] * 100, 2) if center_baseline[center_id] else 0.0,
            )
            for center_id, name in center_names.items()
            if center_cut[center_id] > 0
        ]
        by_center.sort(key=lambda item: item.cut_amount, reverse=True)

        achieved = sum(cuts)
        baseline_total = sum(bucket.baseline for bucket in buckets)
        return GoalSeekResponse(
            period_start=payload.start_date,
            period_end=payload.end_date,
            target_savings=payload.target_savings,
            max_cut_percent=payload.max_cut_percent,
            achievable=remaining <= 0,
            achieved_savings=round(achieved, 2),
            shortfall=round(max(0.0, remaining), 2),
            max_achievable_savings=round(sum(bucket.cap for bucket in candidates), 2),
            baseline_total=round(baseline_total, 2),
            achieved_percent=round(achieved / baseline_total * 100, 2) if baseline_total else 0.0,
            items=items,
            by_center=by_center,
        )
