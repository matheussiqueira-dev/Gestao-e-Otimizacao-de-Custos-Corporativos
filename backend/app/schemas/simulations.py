from datetime import date

from pydantic import BaseModel, Field, field_validator, model_validator

from app.schemas.limits import MAX_AMOUNT, MAX_LIST_ITEMS, CalendarDate, EntityId


class CutByCenter(BaseModel):
    cost_center_id: EntityId
    percent_cut: float = Field(default=0, ge=0, le=100)
    absolute_cut: float = Field(default=0, ge=0, le=MAX_AMOUNT)


class CutByCategory(BaseModel):
    category_id: EntityId
    percent_cut: float = Field(default=0, ge=0, le=100)
    absolute_cut: float = Field(default=0, ge=0, le=MAX_AMOUNT)


class SimulationRequest(BaseModel):
    start_date: CalendarDate
    end_date: CalendarDate
    center_cuts: list[CutByCenter] = Field(default_factory=list, max_length=MAX_LIST_ITEMS)
    category_cuts: list[CutByCategory] = Field(default_factory=list, max_length=MAX_LIST_ITEMS)

    @model_validator(mode="after")
    def validate_cuts(self) -> "SimulationRequest":
        if self.start_date > self.end_date:
            raise ValueError("start_date must be <= end_date")

        has_center_cut = any((cut.percent_cut > 0 or cut.absolute_cut > 0) for cut in self.center_cuts)
        has_category_cut = any((cut.percent_cut > 0 or cut.absolute_cut > 0) for cut in self.category_cuts)
        if not (has_center_cut or has_category_cut):
            raise ValueError("At least one cut (center or category) must be provided.")

        center_ids = [cut.cost_center_id for cut in self.center_cuts]
        if len(center_ids) != len(set(center_ids)):
            raise ValueError("center_cuts must not contain duplicate cost_center_id values.")

        category_ids = [cut.category_id for cut in self.category_cuts]
        if len(category_ids) != len(set(category_ids)):
            raise ValueError("category_cuts must not contain duplicate category_id values.")
        return self


class SimulationScenarioInput(BaseModel):
    scenario_name: str = Field(min_length=3, max_length=80)
    center_cuts: list[CutByCenter] = Field(default_factory=list, max_length=MAX_LIST_ITEMS)
    category_cuts: list[CutByCategory] = Field(default_factory=list, max_length=MAX_LIST_ITEMS)

    @field_validator("scenario_name", mode="before")
    @classmethod
    def reject_lone_surrogates(cls, value: object) -> object:
        # JSON escapes such as "\\ud800" decode to text that cannot be encoded back.
        if isinstance(value, str) and any("\ud800" <= char <= "\udfff" for char in value):
            raise ValueError("scenario_name must be valid Unicode text")
        return value

    @model_validator(mode="after")
    def validate_scenario(self) -> "SimulationScenarioInput":
        has_center_cut = any((cut.percent_cut > 0 or cut.absolute_cut > 0) for cut in self.center_cuts)
        has_category_cut = any((cut.percent_cut > 0 or cut.absolute_cut > 0) for cut in self.category_cuts)
        if not (has_center_cut or has_category_cut):
            raise ValueError("At least one cut (center or category) must be provided.")

        center_ids = [cut.cost_center_id for cut in self.center_cuts]
        if len(center_ids) != len(set(center_ids)):
            raise ValueError("center_cuts must not contain duplicate cost_center_id values.")

        category_ids = [cut.category_id for cut in self.category_cuts]
        if len(category_ids) != len(set(category_ids)):
            raise ValueError("category_cuts must not contain duplicate category_id values.")
        return self


class SimulationComparisonRequest(BaseModel):
    start_date: CalendarDate
    end_date: CalendarDate
    scenarios: list[SimulationScenarioInput] = Field(min_length=2, max_length=10)

    @model_validator(mode="after")
    def validate_request(self) -> "SimulationComparisonRequest":
        if self.start_date > self.end_date:
            raise ValueError("start_date must be <= end_date")
        names = [scenario.scenario_name.strip().lower() for scenario in self.scenarios]
        if len(names) != len(set(names)):
            raise ValueError("scenarios must not contain duplicate scenario_name values.")
        return self


class ImpactRankingItem(BaseModel):
    entity_id: int
    entity_name: str
    baseline_amount: float
    projected_amount: float
    estimated_savings: float
    impact_percent: float


class SimulationResponse(BaseModel):
    baseline_total: float
    projected_total: float
    estimated_savings: float
    impact_percent: float
    center_impact_ranking: list[ImpactRankingItem]
    category_impact_ranking: list[ImpactRankingItem]


class SimulationComparisonItem(BaseModel):
    scenario_name: str
    baseline_total: float
    projected_total: float
    estimated_savings: float
    impact_percent: float
    rank: int


class SimulationComparisonResponse(BaseModel):
    period_start: date
    period_end: date
    best_scenario: str | None = None
    items: list[SimulationComparisonItem]


class GoalSeekRequest(BaseModel):
    start_date: CalendarDate
    end_date: CalendarDate
    target_savings: float = Field(gt=0, le=MAX_AMOUNT)
    max_cut_percent: float = Field(default=20, ge=1, le=60)
    cost_center_ids: list[EntityId] = Field(default_factory=list, max_length=MAX_LIST_ITEMS)
    protected_category_ids: list[EntityId] = Field(default_factory=list, max_length=MAX_LIST_ITEMS)

    @model_validator(mode="after")
    def validate_request(self) -> "GoalSeekRequest":
        if self.start_date > self.end_date:
            raise ValueError("start_date must be <= end_date")
        return self


class GoalSeekItem(BaseModel):
    cost_center_id: int
    cost_center: str
    category_id: int
    category: str
    baseline_amount: float
    growth_vs_previous: float
    growth_cut: float
    proportional_cut: float
    cut_amount: float
    cut_percent: float


class GoalSeekCenter(BaseModel):
    cost_center_id: int
    cost_center: str
    baseline_amount: float
    cut_amount: float
    cut_percent: float


class GoalSeekResponse(BaseModel):
    period_start: date
    period_end: date
    target_savings: float
    max_cut_percent: float
    achievable: bool
    achieved_savings: float
    shortfall: float
    max_achievable_savings: float
    baseline_total: float
    achieved_percent: float
    items: list[GoalSeekItem]
    by_center: list[GoalSeekCenter]
