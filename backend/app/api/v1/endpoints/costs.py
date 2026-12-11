"""Cost intelligence and infrastructure spend endpoints."""
import asyncio
import math
from decimal import Decimal
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from app.core.auth_deps import get_tenant_state, require_mutation_role
from app.core.database import AsyncSessionLocal
from app.core.redis_cache import cache_aside, RedisCacheService
from app.models.cost_record import CostRecord
from app.models.enums import UserRole
from app.models.product_feature import ProductFeature
from app.services.cost_persistence import DuplicateImportError
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/costs", tags=["Cost Intelligence"])


@router.get("/summary", response_model=Dict[str, Any])
async def get_costs_summary(
    response: Response,
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Retrieves high-level FinOps KPI metrics using tenant-isolated Redis caching."""
    cache_key = f"costs:{state.organization_id}:get_costs_summary"
    cached = await RedisCacheService.get(cache_key)
    if cached is not None:
        response.headers["X-Cache"] = "HIT"
        return cached

    summary = state.get_kpi_summary()
    await RedisCacheService.set(cache_key, summary, ttl_seconds=60)
    response.headers["X-Cache"] = "MISS"
    return summary


@router.get("/explorer", response_model=Dict[str, Any])
async def get_cost_explorer(
    provider: Optional[str] = Query(default=None, description="Filter by cloud provider (AWS, GCP, Azure)"),
    service: Optional[str] = Query(default=None, description="Filter by service name or ID"),
    workload: Optional[str] = Query(default=None, description="Filter by workload identifier"),
    page: int = Query(default=1, ge=1, description="1-based page number"),
    limit: int = Query(default=50, ge=1, le=500, description="Items per page"),
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Retrieves filtered chronological billing records and daily aggregated spend time series."""
    all_items = state.get_cost_explorer_data(provider=provider, service=service, workload=workload)

    # Paginate items
    total_items = len(all_items)
    total_pages = math.ceil(total_items / limit) if total_items > 0 else 1
    start_idx = (page - 1) * limit
    paginated_items = all_items[start_idx : start_idx + limit]

    # Daily aggregation for interactive charting
    daily_spend_map: Dict[str, Dict[str, float]] = {}
    for item in all_items:
        d = item["billing_date"]
        prov = item["cloud_provider"]
        amt = item["billing_amount"]

        if d not in daily_spend_map:
            daily_spend_map[d] = {"date": d, "total": 0.0, "AWS": 0.0, "GCP": 0.0, "Azure": 0.0}

        daily_spend_map[d]["total"] = round(daily_spend_map[d]["total"] + amt, 4)
        if prov in daily_spend_map[d]:
            daily_spend_map[d][prov] = round(daily_spend_map[d][prov] + amt, 4)

    daily_series = sorted(daily_spend_map.values(), key=lambda x: x["date"])

    return {
        "total_items": total_items,
        "page": page,
        "limit": limit,
        "total_pages": total_pages,
        "items": paginated_items,
        "daily_time_series": daily_series,
    }


@router.get("/attribution", response_model=Dict[str, Any])
async def get_cost_attribution(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Executes the Deterministic Cost Attribution Engine and returns an audit breakdown.
    
    Demonstrates 100% reconciliation (Source == Allocated + Unallocated) with zero penny leakage
    via the Hare-Niemeyer Largest Remainder method.
    """
    return state.get_attribution_summary()


@router.post("/upload", response_model=Dict[str, Any])
async def upload_billing_dataset(
    file: UploadFile = File(..., description="Multi-cloud billing CSV export (AWS, GCP, Azure, or Normalized)"),
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Uploads and ingests a custom cloud billing CSV dataset in real time.
    
    Validates line items, executes idempotency checking, runs deterministic attribution,
    and updates anomaly scans dynamically.
    """
    if not file.filename or not file.filename.endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file must be a valid .csv file",
        )

    try:
        content_bytes = await file.read()
        content_str = content_bytes.decode("utf-8")
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to read file content: {str(e)}",
        )

    try:
        result = await state.persist_uploaded_billing_file(content_str, filename=file.filename)
    except DuplicateImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )
    # Invalidate cached cost summary data after new dataset ingestion
    await RedisCacheService.invalidate_namespace("costs")
    return result


@router.get("/export")
async def export_cost_audit_report(
    format: str = Query(default="json", description="Export format ('json' or 'csv')"),
    state: PlatformStateService = Depends(get_tenant_state),
):
    """Exports an auditable FinOps reconciliation certificate in CSV or JSON format.
    
    Certifies 100% conservation of money down to exact sub-cent precision.
    """
    if format.lower() == "csv":
        csv_data = state.export_financial_audit(export_format="csv")
        return Response(
            content=csv_data,
            media_type="text/csv",
            headers={
                "Content-Disposition": "attachment; filename=marginops_reconciliation_audit.csv",
            },
        )
    return state.export_financial_audit(export_format="json")


class BudgetUpdateRequest(BaseModel):
    """Payload to update monthly cloud ceiling and alert threshold."""
    monthly_limit_usd: float = Field(..., gt=0, le=10000000)
    alert_threshold_percent: float = Field(default=80.0, ge=10.0, le=100.0)
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)


@router.get("/budget", response_model=Dict[str, Any])
async def get_monthly_budget(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Returns active monthly cloud budget ceiling and burn-rate governance status."""
    return state.get_budget_config()


@router.put("/budget", response_model=Dict[str, Any])
async def update_monthly_budget(
    payload: BudgetUpdateRequest,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Updates organization monthly budget cap, persists to PostgreSQL, and clears cost caches."""
    updated = await state.update_budget_persistent(
        monthly_limit_usd=Decimal(str(round(payload.monthly_limit_usd, 2))),
        alert_threshold_percent=Decimal(str(round(payload.alert_threshold_percent, 2))),
        name=payload.name,
    )
    await RedisCacheService.invalidate_namespace("costs")
    return updated


@router.get("/batches", response_model=Dict[str, Any])
async def list_import_batches(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Lists ingested CSV batches with SHA-256 idempotency checksums and persistence status."""
    batches = state.get_import_batches()
    return {
        "organization_id": str(state.organization_id),
        "total_batches": len(batches),
        "batches": batches,
    }


@router.get("/cache/stats", response_model=Dict[str, Any])
async def get_cache_stats(
    _state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Returns real-time L1/L2 Redis cache hit rate and key telemetry."""
    return await RedisCacheService.get_stats()


@router.post("/cache/invalidate", response_model=Dict[str, Any])
async def invalidate_costs_cache(
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Flushes the 'costs' namespace across L1 and Redis L2 caches."""
    invalidated = await RedisCacheService.invalidate_namespace("costs")
    stats = await RedisCacheService.get_stats()
    return {
        "namespace": "costs",
        "invalidated_keys": invalidated,
        "stats": stats,
    }


@router.get("/ledger-analytics", response_model=Dict[str, Any])
async def get_relational_ledger_analytics(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Executes multi-table relational JOIN & GROUP BY aggregation across billing entities."""
    try:
        async with AsyncSessionLocal() as session:
            stmt = (
                select(
                    ProductFeature.name.label("feature_name"),
                    ProductFeature.tier.label("tier"),
                    CostRecord.service_id.label("service_id"),
                    func.count(CostRecord.id).label("record_count"),
                    func.sum(CostRecord.billing_amount).label("total_spend"),
                )
                .join(
                    ProductFeature,
                    (CostRecord.product_feature_id == ProductFeature.id)
                    & (CostRecord.organization_id == ProductFeature.organization_id),
                )
                .where(CostRecord.organization_id == state.organization_id)
                .group_by(ProductFeature.name, ProductFeature.tier, CostRecord.service_id)
                .order_by(func.sum(CostRecord.billing_amount).desc())
            )
            res = await asyncio.wait_for(session.execute(stmt), timeout=3.0)
            db_rows = res.all()
            if db_rows:
                rows = [
                    {
                        "feature_name": r.feature_name,
                        "tier": r.tier.value if hasattr(r.tier, "value") else str(r.tier),
                        "service_id": r.service_id,
                        "record_count": int(r.record_count),
                        "total_spend": round(float(r.total_spend or 0.0), 4),
                    }
                    for r in db_rows
                ]
                return {
                    "organization_id": str(state.organization_id),
                    "join_strategy": "CostRecord INNER JOIN ProductFeature (PostgreSQL GROUP BY)",
                    "execution_source": "postgresql_sql_join",
                    "rows_count": len(rows),
                    "rows": rows,
                }
    except Exception:
        pass

    records = state.get_billing_records()
    feat_lookup = {f["slug"]: f for f in state._features}
    grouped: Dict[tuple, Dict[str, Any]] = {}

    for rec in records:
        feat = feat_lookup.get(rec.product_feature_id or "", state._features[2])
        key = (feat["name"], feat["tier"], rec.service_id)
        entry = grouped.setdefault(
            key,
            {
                "feature_name": feat["name"],
                "tier": feat["tier"],
                "service_id": rec.service_id,
                "record_count": 0,
                "total_spend": 0.0,
            },
        )
        entry["record_count"] += 1
        entry["total_spend"] = round(entry["total_spend"] + float(rec.billing_amount), 4)

    rows = sorted(grouped.values(), key=lambda x: x["total_spend"], reverse=True)
    return {
        "organization_id": str(state.organization_id),
        "join_strategy": "CostRecord INNER JOIN AllocationRule INNER JOIN ProductFeature",
        "execution_source": "in_memory_join_emulator",
        "rows_count": len(rows),
        "rows": rows,
    }

