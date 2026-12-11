"""AI Investigator, Real-Time Streaming Copilot, and Human Approval Gate REST endpoints."""
import json
import uuid
import asyncio
from typing import AsyncGenerator, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Path, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.core.auth_deps import get_tenant_state, require_mutation_role
from app.models.enums import UserRole
from app.services.gitops_service import GitOpsRemediationService
from app.services.integrations import LLMGatewayClient
from app.services.investigator import (
    ApprovalActionCard,
    InvestigationReport,
)
from app.services.investigator.models import TokenUsageAudit, detect_prompt_injection
from app.services.investigator.rag_engine import finops_vector_store
from app.services.investigator.tools import BoundedInvestigationTools
from app.services.platform_state import PlatformStateService

router = APIRouter(prefix="/investigations", tags=["AI Investigator & Governance"])


def _assert_safe_prompt(query: str) -> None:
    """Rejects adversarial prompt injection attempts uniformly before LLM execution."""
    is_adversarial, reason = detect_prompt_injection(query)
    if is_adversarial:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Adversarial prompt injection rejected: {reason}",
        )


class InvestigationDecisionRequest(BaseModel):
    """Payload for human approval, rejection, or dismissal actions."""
    reviewer_email: str = Field(..., json_schema_extra={"example": "finops-lead@acme.com"}, description="Identity of reviewer")
    notes: Optional[str] = Field(default=None, json_schema_extra={"example": "Approved per FinOps policy"}, description="Reviewer notes")


class CopilotChatRequest(BaseModel):
    """Payload for natural language incident copilot querying."""
    query: str = Field(..., min_length=2, max_length=1000, description="Natural language FinOps investigation query")
    investigation_id: Optional[uuid.UUID] = Field(default=None, description="Optional target investigation context")


class CopilotStructuredResponse(BaseModel):
    """Deterministic structured output conforming to enterprise Pydantic schema."""
    query: str
    provider: str = "marginops-grounded-synthesizer"
    diagnosis: str
    confidence_score: float
    recommended_action: str
    citations: List[dict] = Field(default_factory=list)
    tools_invoked: List[str] = Field(default_factory=list)
    token_usage: TokenUsageAudit


@router.get("", response_model=List[InvestigationReport])
async def list_investigations(
    state: PlatformStateService = Depends(get_tenant_state),
) -> List[InvestigationReport]:
    """Retrieves all AI investigation reports with cited evidence and recommendations."""
    return state.get_investigations()


@router.get("/{investigation_id}", response_model=InvestigationReport)
async def get_investigation(
    investigation_id: uuid.UUID = Path(..., description="Unique investigation UUID"),
    state: PlatformStateService = Depends(get_tenant_state),
) -> InvestigationReport:
    """Retrieves a single investigation report by its UUID."""
    report = state.get_investigation_by_id(investigation_id)
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Investigation {investigation_id} not found",
        )
    return report


@router.post("/{investigation_id}/approve", response_model=ApprovalActionCard)
async def approve_investigation(
    investigation_id: uuid.UUID = Path(..., description="Unique investigation UUID"),
    decision: InvestigationDecisionRequest = ...,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> ApprovalActionCard:
    """Governed Human Approval Gate: Approves the investigator's recommended remediation.
    
    Verifies reviewer identity, seals cryptographic SHA-256 audit fingerprint, and commits decision.
    """
    card = await state.decide_investigation_persistent(
        action="approve",
        investigation_id=investigation_id,
        reviewer_email=decision.reviewer_email,
        notes=decision.notes,
    )
    if not card:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Investigation {investigation_id} not found",
        )
    return card


@router.post("/{investigation_id}/reject", response_model=ApprovalActionCard)
async def reject_investigation(
    investigation_id: uuid.UUID = Path(..., description="Unique investigation UUID"),
    decision: InvestigationDecisionRequest = ...,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> ApprovalActionCard:
    """Rejects the investigator's recommended remediation with mandatory review notes."""
    card = await state.decide_investigation_persistent(
        action="reject",
        investigation_id=investigation_id,
        reviewer_email=decision.reviewer_email,
        notes=decision.notes,
    )
    if not card:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Investigation {investigation_id} not found",
        )
    return card


@router.post("/{investigation_id}/dismiss", response_model=ApprovalActionCard)
async def dismiss_investigation(
    investigation_id: uuid.UUID = Path(..., description="Unique investigation UUID"),
    decision: InvestigationDecisionRequest = ...,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> ApprovalActionCard:
    """Dismisses the investigation as an expected anomaly or false positive."""
    card = await state.decide_investigation_persistent(
        action="dismiss",
        investigation_id=investigation_id,
        reviewer_email=decision.reviewer_email,
        notes=decision.notes,
    )
    if not card:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Investigation {investigation_id} not found",
        )
    return card


@router.post("/{investigation_id}/dispatch-pr")
async def dispatch_remediation_pr(
    investigation_id: uuid.UUID = Path(..., description="Unique investigation UUID"),
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
):
    """Generates and dispatches a Terraform/Policy GitHub Pull Request for an investigation."""
    report = state.get_investigation_by_id(investigation_id)
    if not report:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Investigation {investigation_id} not found",
        )
    return await GitOpsRemediationService.dispatch_pull_request(report)


@router.post("/chat", response_model=CopilotStructuredResponse)
async def query_copilot_structured(req: CopilotChatRequest) -> CopilotStructuredResponse:
    """Natural Language FinOps Copilot query returning validated Structured Outputs.
    
    Includes prompt injection defense, RAG grounding, function calling, and token telemetry.
    """
    _assert_safe_prompt(req.query)
    result = await LLMGatewayClient.diagnose(req.query)
    return CopilotStructuredResponse(
        query=req.query,
        provider=result["provider"],
        diagnosis=result["diagnosis"],
        confidence_score=result["confidence_score"],
        recommended_action=result["recommended_action"],
        citations=result["citations"],
        tools_invoked=result.get("tools_invoked", []),
        token_usage=result["token_usage"],
    )


@router.get("/tools/schemas")
async def list_function_calling_schemas():
    """Exposes OpenAI/Gemini compatible JSON schemas for allowlisted investigator tool use."""
    return {"tools": BoundedInvestigationTools.get_openai_tool_definitions()}


@router.post("/chat/stream")
async def stream_copilot_investigation(req: CopilotChatRequest, request: Request):
    """Server-Sent Events (SSE) streaming endpoint delivering real-time diagnostic tokens.

    Streams RAG retrieval, bounded tool execution, live provider SSE chunks (or grounded
    fallback), and final token telemetry while respecting client disconnect/abort signals.
    """
    _assert_safe_prompt(req.query)

    async def sse_event_stream() -> AsyncGenerator[str, None]:
        async for event in LLMGatewayClient.stream_diagnosis(req.query):
            if await request.is_disconnected():
                return
            yield f"data: {json.dumps(event)}\n\n"
            if event.get("phase") == "inspect":
                await asyncio.sleep(0.01)

        if not await request.is_disconnected():
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        sse_event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class RAGRetrievalRequest(BaseModel):
    """Payload for semantic vector search over FinOps knowledge corpus."""
    query: str = Field(
        ...,
        min_length=2,
        json_schema_extra={"example": "How to eliminate idle RDS database replicas?"},
    )
    top_k: int = Field(default=3, ge=1, le=10)


class RAGChunkResponse(BaseModel):
    """Dense vector search match result with cosine similarity score."""
    chunk_id: str
    category: str
    title: str
    source: str
    content: str
    similarity_score: float


class RAGRetrievalResponse(BaseModel):
    """Grounded semantic retrieval deliverable with ranked results."""
    query: str
    total_retrieved: int
    chunks: List[RAGChunkResponse]


@router.post("/rag/retrieve", response_model=RAGRetrievalResponse)
async def retrieve_rag_context(req: RAGRetrievalRequest) -> RAGRetrievalResponse:
    """RAG Vector Retrieval endpoint using Cosine Similarity over FinOps Standards.
    
    Grounds AI diagnostics against AWS Well-Architected Framework and FinOps Foundation principles.
    """
    matches = finops_vector_store.retrieve(req.query, top_k=req.top_k)
    response_chunks = [
        RAGChunkResponse(
            chunk_id=chunk.chunk_id,
            category=chunk.category,
            title=chunk.title,
            source=chunk.source,
            content=chunk.content,
            similarity_score=score,
        )
        for chunk, score in matches
    ]
    return RAGRetrievalResponse(
        query=req.query,
        total_retrieved=len(response_chunks),
        chunks=response_chunks,
    )

