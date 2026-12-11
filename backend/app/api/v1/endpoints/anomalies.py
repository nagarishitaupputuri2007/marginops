"""Infrastructure Cost Anomaly Detection & Ground Truth Benchmark endpoints."""
from fastapi import APIRouter, Depends
from app.core.auth_deps import get_tenant_state
from app.services.anomaly_detection import AnomalyDetectionSummary, AnomalyEvaluationReport
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/anomalies", tags=["Anomaly Detection"])


@router.get("", response_model=AnomalyDetectionSummary)
async def get_active_anomalies(
    state: PlatformStateService = Depends(get_tenant_state),
) -> AnomalyDetectionSummary:
    """Scans multi-cloud expenditure and returns detected anomalies with statistical deviations.
    
    Identifies compute spikes, storage leaks, AI token surges, idle database replicas,
    and credit adjustments.
    """
    return state.get_anomalies_summary()


@router.get("/benchmark", response_model=AnomalyEvaluationReport)
async def get_benchmark_evaluation(
    state: PlatformStateService = Depends(get_tenant_state),
) -> AnomalyEvaluationReport:
    """Evaluates the anomaly detection engine against the canonical multi-cloud benchmark manifest.
    
    Reports precision, recall (80%+ target), F1-score, and scenario-by-scenario verification.
    """
    return state.get_ground_truth_benchmark_report()
