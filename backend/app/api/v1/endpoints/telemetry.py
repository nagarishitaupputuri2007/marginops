"""MongoDB Telemetry CRUD, Aggregation Pipelines, and 3rd-Party Slack Alert Endpoints."""
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from pydantic import BaseModel, Field

from app.core.auth_deps import get_tenant_state, require_mutation_role
from app.models.enums import UserRole
from app.services.integrations import SlackWebhookDispatcher
from app.services.mongo_crud import (
    MongoTelemetryAnnotationService,
    TelemetryAnnotationCreate,
    TelemetryAnnotationRecord,
    TelemetryAnnotationUpdate,
)
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/telemetry", tags=["NoSQL Telemetry & External Alerts"])


class SlackAlertRequest(BaseModel):
    """Payload to dispatch a 3rd-party Slack Block Kit anomaly alert."""
    title: str = Field(..., min_length=3, max_length=200)
    severity: str = Field(default="high", pattern="^(low|medium|high|critical)$")
    service_id: str = Field(..., min_length=2)
    cost_impact_usd: float = Field(..., ge=0.0)


@router.get("/annotations", response_model=List[TelemetryAnnotationRecord])
async def list_telemetry_annotations(
    service_name: Optional[str] = Query(default=None, description="Optional cloud service filter"),
    state: PlatformStateService = Depends(get_tenant_state),
) -> List[TelemetryAnnotationRecord]:
    """Lists telemetry incident annotations stored in MongoDB."""
    org_id = str(state.organization_id)
    return await MongoTelemetryAnnotationService.list_all(org_id, service_name=service_name)


@router.post(
    "/annotations",
    response_model=TelemetryAnnotationRecord,
    status_code=status.HTTP_201_CREATED,
)
async def create_telemetry_annotation(
    payload: TelemetryAnnotationCreate,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> TelemetryAnnotationRecord:
    """Creates a new telemetry annotation document in MongoDB."""
    org_id = str(state.organization_id)
    return await MongoTelemetryAnnotationService.create(org_id, payload)


@router.patch("/annotations/{annotation_id}", response_model=TelemetryAnnotationRecord)
async def update_telemetry_annotation(
    annotation_id: str = Path(..., description="Unique annotation ID"),
    payload: TelemetryAnnotationUpdate = ...,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> TelemetryAnnotationRecord:
    """Updates an existing MongoDB annotation document."""
    org_id = str(state.organization_id)
    updated = await MongoTelemetryAnnotationService.update(org_id, annotation_id, payload)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Annotation {annotation_id} not found",
        )
    return updated


@router.delete("/annotations/{annotation_id}", response_model=Dict[str, Any])
async def delete_telemetry_annotation(
    annotation_id: str = Path(..., description="Unique annotation ID"),
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Deletes a telemetry annotation document from MongoDB."""
    org_id = str(state.organization_id)
    deleted = await MongoTelemetryAnnotationService.delete(org_id, annotation_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Annotation {annotation_id} not found",
        )
    return {"deleted": True, "annotation_id": annotation_id}


@router.get("/aggregation", response_model=Dict[str, Any])
async def get_telemetry_aggregation(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Executes the MongoDB Aggregation Pipeline ($match, $group, $sort, $project) over telemetry."""
    org_id = str(state.organization_id)
    return await MongoTelemetryAnnotationService.run_telemetry_aggregation(org_id)


@router.post("/alerts/slack", response_model=Dict[str, Any])
async def dispatch_slack_anomaly_alert(
    req: SlackAlertRequest,
    _state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Formats and dispatches an anomaly notification via 3rd-party Slack webhook adapter."""
    return await SlackWebhookDispatcher.send_anomaly_alert(
        title=req.title,
        severity=req.severity,
        service_id=req.service_id,
        cost_impact_usd=req.cost_impact_usd,
    )
