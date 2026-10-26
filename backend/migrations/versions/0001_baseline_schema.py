"""Baseline schema: cost/budget tables and BI views.

Reproduces the former db/schema.sql and db/bi_views.sql exactly, so databases
created by those scripts can be adopted with `alembic stamp 0001`.

Revision ID: 0001
Revises:
Create Date: 2026-10-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

VW_COSTS_MONTHLY = """
CREATE OR REPLACE VIEW vw_costs_monthly AS
SELECT
    date_trunc('month', ce.reference_date)::date AS month_ref,
    cc.name AS cost_center,
    p.name AS project,
    c.name AS category,
    SUM(ce.amount)::numeric(14, 2) AS total_amount
FROM cost_entries ce
JOIN cost_centers cc ON cc.id = ce.cost_center_id
JOIN projects p ON p.id = ce.project_id
JOIN categories c ON c.id = ce.category_id
GROUP BY 1, 2, 3, 4
"""

VW_WASTE_SIGNALS = """
CREATE OR REPLACE VIEW vw_waste_signals AS
WITH ranked AS (
    SELECT
        cc.name AS cost_center,
        c.name AS category,
        date_trunc('month', ce.reference_date)::date AS month_ref,
        SUM(ce.amount)::numeric(14, 2) AS total_amount
    FROM cost_entries ce
    JOIN cost_centers cc ON cc.id = ce.cost_center_id
    JOIN categories c ON c.id = ce.category_id
    GROUP BY 1, 2, 3
),
baseline AS (
    SELECT
        cost_center,
        category,
        AVG(total_amount) AS avg_amount
    FROM ranked
    GROUP BY 1, 2
)
SELECT
    r.month_ref,
    r.cost_center,
    r.category,
    r.total_amount,
    b.avg_amount::numeric(14, 2) AS baseline_avg,
    (r.total_amount - b.avg_amount)::numeric(14, 2) AS delta_from_baseline
FROM ranked r
JOIN baseline b ON b.cost_center = r.cost_center AND b.category = r.category
"""


def _created_at() -> sa.Column:
    return sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False)


def upgrade() -> None:
    op.create_table(
        "cost_centers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("area", sa.String(120), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        _created_at(),
        sa.UniqueConstraint("code", name="cost_centers_code_key"),
    )
    op.create_table(
        "projects",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("status", sa.String(24), server_default=sa.text("'active'"), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=True),
        sa.Column("end_date", sa.Date(), nullable=True),
        _created_at(),
        sa.UniqueConstraint("code", name="projects_code_key"),
    )
    op.create_table(
        "categories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(32), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column(
            "parent_category_id",
            sa.Integer(),
            sa.ForeignKey("categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        _created_at(),
        sa.UniqueConstraint("code", name="categories_code_key"),
    )
    op.create_table(
        "cost_entries",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("cost_center_id", sa.Integer(), sa.ForeignKey("cost_centers.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("category_id", sa.Integer(), sa.ForeignKey("categories.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("reference_date", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.CHAR(3), server_default=sa.text("'BRL'"), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        _created_at(),
        sa.CheckConstraint("amount >= 0", name="cost_entries_amount_check"),
    )
    op.create_table(
        "budget_entries",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("cost_center_id", sa.Integer(), sa.ForeignKey("cost_centers.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("project_id", sa.Integer(), sa.ForeignKey("projects.id", ondelete="RESTRICT"), nullable=True),
        sa.Column("month_date", sa.Date(), nullable=False),
        sa.Column("planned_amount", sa.Numeric(14, 2), nullable=False),
        _created_at(),
        sa.CheckConstraint("planned_amount >= 0", name="budget_entries_planned_amount_check"),
        sa.CheckConstraint("cost_center_id IS NOT NULL OR project_id IS NOT NULL", name="budget_scope_ck"),
    )

    op.create_index("idx_cost_entries_reference_date", "cost_entries", ["reference_date"])
    op.create_index("idx_cost_entries_cost_center", "cost_entries", ["cost_center_id"])
    op.create_index("idx_cost_entries_project", "cost_entries", ["project_id"])
    op.create_index("idx_cost_entries_category", "cost_entries", ["category_id"])
    op.create_index("idx_budget_entries_month_date", "budget_entries", ["month_date"])

    op.execute(VW_COSTS_MONTHLY)
    op.execute(VW_WASTE_SIGNALS)


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS vw_waste_signals")
    op.execute("DROP VIEW IF EXISTS vw_costs_monthly")
    op.drop_table("budget_entries")
    op.drop_table("cost_entries")
    op.drop_table("categories")
    op.drop_table("projects")
    op.drop_table("cost_centers")
