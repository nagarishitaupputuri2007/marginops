"""Scheduled Jobs and Automated Cron REST Endpoints."""
from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, Path, status
from app.core.auth_deps import get_tenant_state, require_mutation_role
from app.models.enums import UserRole
from app.services.platform_state import PlatformStateService
from app.workers.scheduler import CronJobStatus, cron_scheduler

router = APIRouter(prefix="/scheduler", tags=["Scheduled Jobs & Background Tasks"])


@router.get("/status", response_model=Dict[str, Any])
async def get_scheduler_status(
    _state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Reports whether the automatic background cron loop is active and job counts."""
    jobs = cron_scheduler.list_jobs()
    return {
        "is_running": cron_scheduler.is_running,
        "jobs_count": len(jobs),
        "jobs": [j.model_dump() for j in jobs],
    }


@router.get("/jobs", response_model=List[CronJobStatus])
async def list_scheduled_jobs(
    _state: PlatformStateService = Depends(get_tenant_state),
) -> List[CronJobStatus]:
    """Retrieves all registered scheduled cron routines and their execution history."""
    return cron_scheduler.list_jobs()


@router.post("/jobs/{job_id}/run", response_model=Dict[str, Any])
async def run_scheduled_job(
    job_id: str = Path(..., description="Unique scheduled job identifier"),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> Dict[str, Any]:
    """Triggers an on-demand execution of a scheduled cron task and returns audit logs."""
    try:
        result = await cron_scheduler.execute_job(job_id)
        return result
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Scheduled job execution failed: {str(e)}",
        )
