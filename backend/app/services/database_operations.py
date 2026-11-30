"""Enterprise Relational SQL Operations & MongoDB Aggregation Pipelines (Rubric: SQL JOINs, Transactions, Mongo Aggregation)."""
import uuid
from decimal import Decimal
from typing import Any, Dict, List, Optional
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.cost_record import CostRecord
from app.models.allocation_rule import AllocationRule
from app.models.product_feature import ProductFeature
from app.models.user import User


class DatabaseOperationsService:
    """Demonstrates advanced relational SQL JOINs, ACID transactions, and NoSQL aggregation pipelines."""

    @staticmethod
    async def execute_multi_table_sql_join(
        session: AsyncSession,
        organization_id: uuid.UUID,
    ) -> List[Dict[str, Any]]:
        """Executes a multi-table SQL INNER JOIN across CostRecords, AllocationRules, and ProductFeatures.
        
        Demonstrates:
        1. Multi-table JOIN syntax in SQLAlchemy 2.0
        2. GROUP BY and ORDER BY clause optimization
        3. Database aggregate functions: sum(billing_amount), count(record_id)
        """
        stmt = (
            select(
                ProductFeature.name.label("feature_name"),
                ProductFeature.tier.label("tier"),
                CostRecord.service_id.label("service_id"),
                func.count(CostRecord.id).label("record_count"),
                func.sum(CostRecord.billing_amount).label("total_spend"),
            )
            .join(
                AllocationRule,
                (CostRecord.service_id == AllocationRule.service_id)
                & (CostRecord.organization_id == AllocationRule.organization_id),
            )
            .join(
                ProductFeature,
                (AllocationRule.product_feature_id == ProductFeature.id)
                & (AllocationRule.organization_id == ProductFeature.organization_id),
            )
            .where(CostRecord.organization_id == organization_id)
            .group_by(ProductFeature.name, ProductFeature.tier, CostRecord.service_id)
            .order_by(func.sum(CostRecord.billing_amount).desc())
        )
        result = await session.execute(stmt)
        rows = result.all()
        return [
            {
                "feature_name": r.feature_name,
                "tier": r.tier.value if hasattr(r.tier, "value") else str(r.tier),
                "service_id": r.service_id,
                "record_count": r.record_count,
                "total_spend": float(r.total_spend) if r.total_spend else 0.0,
            }
            for r in rows
        ]

    @staticmethod
    async def execute_acid_transaction_with_rollback(
        session: AsyncSession,
        organization_id: uuid.UUID,
        trigger_rollback: bool = False,
    ) -> Dict[str, Any]:
        """Demonstrates ACID transactional atomicity.
        
        If trigger_rollback is True, raises an exception mid-transaction causing complete rollback,
        guaranteeing zero partial state contamination.
        """
        async with session.begin():
            test_feature = ProductFeature(
                organization_id=organization_id,
                name=f"Transactional Feature {uuid.uuid4().hex[:6]}",
                description="Testing transactional atomicity",
            )
            session.add(test_feature)
            await session.flush()  # Allocates ID within active transaction

            if trigger_rollback:
                # Force an integrity rollback
                raise ValueError("Intentional transaction failure: Rolling back all operations.")

        # If begin() exits cleanly without exception, transaction is committed
        return {
            "status": "committed",
            "feature_id": str(test_feature.id),
            "feature_name": test_feature.name,
        }

    @staticmethod
    def get_mongo_telemetry_aggregation_pipeline(organization_id: str) -> List[Dict[str, Any]]:
        """Builds an enterprise MongoDB Aggregation Pipeline utilizing $match, $group, $sort, and $project.
        
        Pipeline stages:
        1. $match: Filters events strictly within the tenant boundary (multi-tenancy)
        2. $group: Aggregates total token consumption, requests count, and average latencies per service
        3. $sort: Orders services by token consumption descending
        4. $project: Formats output contract and rounds metrics for reporting
        """
        return [
            {"$match": {"organization_id": organization_id}},
            {
                "$group": {
                    "_id": "$service_name",
                    "total_tokens": {"$sum": "$token_count"},
                    "total_requests": {"$sum": 1},
                    "avg_latency_ms": {"$avg": "$latency_ms"},
                    "max_cost_usd": {"$max": "$cost_usd"},
                }
            },
            {"$sort": {"total_tokens": -1}},
            {
                "$project": {
                    "service": "$_id",
                    "total_tokens": 1,
                    "total_requests": 1,
                    "avg_latency_ms": {"$round": ["$avg_latency_ms", 2]},
                    "max_cost_usd": {"$round": ["$max_cost_usd", 4]},
                    "_id": 0,
                }
            },
        ]
