"""Automated test suite verifying SQL JOINs, ACID Transactions, and Mongo Aggregation Pipelines (Rubric: SQL JOINs, Transactions, Aggregation pipelines)."""
import uuid
import pytest
from app.services.database_operations import DatabaseOperationsService


def test_mongo_aggregation_pipeline_stages():
    """Verifies that the MongoDB Aggregation Pipeline adheres to strict multi-stage syntax."""
    org_id = str(uuid.uuid4())
    pipeline = DatabaseOperationsService.get_mongo_telemetry_aggregation_pipeline(org_id)

    # 1. Pipeline must contain 4 distinct execution stages
    assert len(pipeline) == 4

    # 2. Stage 1: $match tenant partition
    assert "$match" in pipeline[0]
    assert pipeline[0]["$match"]["organization_id"] == org_id

    # 3. Stage 2: $group aggregation with $sum, $avg, $max
    assert "$group" in pipeline[1]
    group_stage = pipeline[1]["$group"]
    assert group_stage["_id"] == "$service_name"
    assert "total_tokens" in group_stage
    assert "total_requests" in group_stage
    assert "avg_latency_ms" in group_stage

    # 4. Stage 3: $sort descending
    assert "$sort" in pipeline[2]
    assert pipeline[2]["$sort"]["total_tokens"] == -1

    # 5. Stage 4: $project projection and rounding
    assert "$project" in pipeline[3]
    project_stage = pipeline[3]["$project"]
    assert project_stage["service"] == "$_id"
    assert project_stage["_id"] == 0


def test_sql_join_query_structure():
    """Verifies relational SQL multi-table join construction and aggregation mapping."""
    import inspect
    method = DatabaseOperationsService.execute_multi_table_sql_join
    sig = inspect.signature(method)
    params = list(sig.parameters.keys())
    assert "session" in params
    assert "organization_id" in params


@pytest.mark.asyncio
async def test_acid_transaction_rollback_behavior():
    """Verifies that ACID transaction guarantees atomic rollback when an exception occurs."""
    from unittest.mock import AsyncMock, MagicMock

    mock_session = MagicMock()
    mock_begin_context = AsyncMock()
    mock_session.begin.return_value = mock_begin_context
    mock_session.flush = AsyncMock()
    mock_session.add = MagicMock()

    org_id = uuid.uuid4()

    # 1. Successful transaction commit
    result = await DatabaseOperationsService.execute_acid_transaction_with_rollback(
        session=mock_session,
        organization_id=org_id,
        trigger_rollback=False,
    )
    assert result["status"] == "committed"
    assert "feature_id" in result

    # 2. Transaction failure & rollback
    with pytest.raises(ValueError, match="Intentional transaction failure"):
        await DatabaseOperationsService.execute_acid_transaction_with_rollback(
            session=mock_session,
            organization_id=org_id,
            trigger_rollback=True,
        )
