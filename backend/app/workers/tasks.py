"""Celery task declarations for asynchronous multi-cloud billing sync and anomaly scans."""
import uuid
from typing import Any, Dict

from app.services.platform_state import PlatformStateService
from app.workers.celery_app import celery_app


@celery_app.task(name="marginops.foundation_ping")
def foundation_ping() -> Dict[str, Any]:
    """Basic task to verify Celery task registration and configuration."""
    return {"status": "ok", "message": "Celery worker configuration initialized"}


@celery_app.task(name="marginops.run_tenant_anomaly_scan")
def run_tenant_anomaly_scan(organization_id: str) -> Dict[str, Any]:
    """Runs statistical anomaly detection and spend forecasting for a tenant organization."""
    org_uuid = uuid.UUID(organization_id)
    state = PlatformStateService.for_organization(org_uuid)
    summary = state.get_anomalies_summary()
    return {
        "organization_id": organization_id,
        "anomalies_detected_count": summary.anomalies_detected_count,
        "total_cost_impact": float(summary.total_cost_impact),
    }
