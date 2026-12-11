"""Multi-cloud billing connector endpoints with SaaS plan entitlement checks."""
from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Path, status

from app.core.auth_deps import get_tenant_state, require_mutation_role
from app.core.redis_cache import RedisCacheService
from app.models.enums import UserRole
from app.services.cloud_connectors import (
    CloudConnectorCreateRequest,
    CloudConnectorService,
    PlanQuotaExceededError,
)
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/connectors", tags=["Cloud Billing Connectors"])


@router.get("", response_model=Dict[str, Any])
async def list_cloud_connectors(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Lists configured AWS CUR, GCP BigQuery, and Azure Cost Export connectors and plan quota."""
    return await CloudConnectorService.list_connectors(state)


@router.post("", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED)
async def create_cloud_connector(
    req: CloudConnectorCreateRequest,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Connects a new cloud account/dataset after validating credentials and plan quota."""
    try:
        connector = await CloudConnectorService.create_connector(state, req)
        return connector
    except PlanQuotaExceededError as exc:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail=str(exc),
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )


@router.post("/{connector_id}/sync", response_model=Dict[str, Any])
async def sync_cloud_connector(
    connector_id: str = Path(..., description="Connector UUID"),
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Executes an on-demand billing export sync for the connected cloud account."""
    result = await CloudConnectorService.sync_connector(state, connector_id)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Cloud connector {connector_id} not found",
        )
    await RedisCacheService.invalidate_namespace("costs")
    return result


@router.delete("/{connector_id}", response_model=Dict[str, Any])
async def delete_cloud_connector(
    connector_id: str = Path(..., description="Connector UUID"),
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Disconnects a linked cloud billing source from the tenant workspace."""
    deleted = await CloudConnectorService.delete_connector(state, connector_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Cloud connector {connector_id} not found",
        )
    return {"deleted": True, "connector_id": connector_id}
