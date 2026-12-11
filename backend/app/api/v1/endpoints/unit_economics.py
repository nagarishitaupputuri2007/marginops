"""Product Unit Economics & Telemetry Fusion REST endpoints."""
from fastapi import APIRouter, Depends
from app.core.auth_deps import get_tenant_state
from app.services.platform_state import PlatformStateService
from app.services.unit_economics import UnitEconomicsReport

router = APIRouter(prefix="/unit-economics", tags=["Product Unit Economics"])


@router.get("/report", response_model=UnitEconomicsReport)
async def get_unit_economics_report(
    state: PlatformStateService = Depends(get_tenant_state),
) -> UnitEconomicsReport:
    """Retrieves fused unit economics report reconciling cloud COGS with telemetry traffic.
    
    Includes Cost per 1,000 Requests, Cost per 1,000,000 Tokens, and Gross Margin scorecards
    with HEALTHY, WARNING, CRITICAL, and NEGATIVE status classifications.
    """
    return state.get_unit_economics_report()
