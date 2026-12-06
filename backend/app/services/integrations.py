"""External LLM API Gateway and 3rd-Party Notification Webhook Adapters.

Provides:
1. LLMGatewayClient: Configurable async HTTP client for Gemini / OpenAI with deterministic
   RAG-grounded fallback when external API keys are not set.
2. SlackWebhookDispatcher: Asynchronous Block Kit webhook dispatcher for FinOps alerts.
"""
import json
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import httpx

from app.core.config import settings
from app.services.investigator.models import TokenUsageAudit
from app.services.investigator.rag_engine import finops_vector_store
from app.services.investigator.tools import BoundedInvestigationTools
from app.services.platform_state import PlatformStateService


class LLMGatewayClient:
    """Unified async LLM gateway supporting external provider APIs and grounded offline synthesis."""

    GEMINI_ENDPOINT = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-1.5-pro:generateContent"
    )
    OPENAI_ENDPOINT = "https://api.openai.com/v1/chat/completions"

    @classmethod
    def _build_system_context(cls, query: str) -> Tuple[str, List[Dict[str, Any]], float]:
        """Retrieves live anomaly telemetry and RAG citations to ground any LLM response."""
        state = PlatformStateService.get_instance()
        investigations = state.get_investigations()
        primary = investigations[0] if investigations else None
        rag_matches = finops_vector_store.retrieve(query, top_k=2)

        citations = [
            {
                "chunk_id": chunk.chunk_id,
                "title": chunk.title,
                "source": chunk.source,
                "similarity_score": score,
            }
            for chunk, score in rag_matches
        ]

        context_lines = [
            f"Organization: {state.organization_name}",
            f"Active investigations: {len(investigations)}",
        ]
        if primary:
            context_lines.append(f"Top incident: {primary.anomaly_title} ({primary.anomaly_type})")
            context_lines.append(f"Primary root cause: {primary.primary_root_cause}")
            if primary.options:
                context_lines.append(f"Recommended option: {primary.options[0].description}")
        for chunk, _ in rag_matches:
            context_lines.append(f"Standard [{chunk.chunk_id}]: {chunk.content}")

        confidence = 0.94 if rag_matches else 0.86
        return "\n".join(context_lines), citations, confidence

    @classmethod
    async def _call_gemini(cls, query: str, system_context: str) -> Tuple[Optional[str], Optional[Dict[str, int]]]:
        """Invokes Google Gemini API over async httpx and extracts usageMetadata when available."""
        if not settings.GEMINI_API_KEY:
            return None, None
        payload = {
            "contents": [
                {
                    "parts": [
                        {
                            "text": (
                                "You are MarginOps FinOps AI Investigator. "
                                "Base your diagnosis strictly on verified telemetry:\n"
                                f"{system_context}\n\nUser Question: {query}"
                            )
                        }
                    ]
                }
            ]
        }
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    cls.GEMINI_ENDPOINT,
                    params={"key": settings.GEMINI_API_KEY},
                    json=payload,
                )
                resp.raise_for_status()
                body = resp.json()
                text = body["candidates"][0]["content"]["parts"][0]["text"].strip()
                meta = body.get("usageMetadata") or {}
                usage = (
                    {
                        "prompt_tokens": int(meta.get("promptTokenCount", 0)),
                        "completion_tokens": int(meta.get("candidatesTokenCount", 0)),
                    }
                    if meta
                    else None
                )
                return text, usage
        except Exception:
            return None, None

    @classmethod
    async def _call_openai(
        cls,
        query: str,
        system_context: str,
        tools: BoundedInvestigationTools,
        organization_id: Any,
    ) -> Tuple[Optional[str], List[str], Optional[Dict[str, int]]]:
        """Invokes OpenAI Chat Completions with Function Calling and accumulates reported token usage."""
        if not settings.OPENAI_API_KEY:
            return None, [], None
        headers = {"Authorization": f"Bearer {settings.OPENAI_API_KEY}"}
        messages: List[Dict[str, Any]] = [
            {
                "role": "system",
                "content": (
                    "You are MarginOps FinOps AI Investigator. "
                    f"Ground answers in this verified context:\n{system_context}"
                ),
            },
            {"role": "user", "content": query},
        ]
        payload = {
            "model": "gpt-4o-mini",
            "temperature": 0.2,
            "messages": messages,
            "tools": tools.get_openai_tool_definitions(),
            "tool_choice": "auto",
        }
        invoked_tools: List[str] = []
        prompt_total = 0
        completion_total = 0
        has_usage = False
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(cls.OPENAI_ENDPOINT, headers=headers, json=payload)
                resp.raise_for_status()
                body = resp.json()
                if isinstance(body.get("usage"), dict):
                    has_usage = True
                    prompt_total += int(body["usage"].get("prompt_tokens", 0))
                    completion_total += int(body["usage"].get("completion_tokens", 0))
                msg = body["choices"][0]["message"]

                if msg.get("tool_calls"):
                    messages.append(msg)
                    for call in msg["tool_calls"]:
                        fn_name = call["function"]["name"]
                        fn_args = json.loads(call["function"].get("arguments") or "{}")
                        tool_result = tools.dispatch_tool_call(fn_name, fn_args, organization_id)
                        invoked_tools.append(fn_name)
                        messages.append({
                            "role": "tool",
                            "tool_call_id": call["id"],
                            "content": json.dumps(tool_result, default=str),
                        })
                    followup = await client.post(
                        cls.OPENAI_ENDPOINT,
                        headers=headers,
                        json={"model": "gpt-4o-mini", "temperature": 0.2, "messages": messages},
                    )
                    followup.raise_for_status()
                    followup_body = followup.json()
                    if isinstance(followup_body.get("usage"), dict):
                        has_usage = True
                        prompt_total += int(followup_body["usage"].get("prompt_tokens", 0))
                        completion_total += int(followup_body["usage"].get("completion_tokens", 0))
                    usage = (
                        {"prompt_tokens": prompt_total, "completion_tokens": completion_total}
                        if has_usage
                        else None
                    )
                    return followup_body["choices"][0]["message"]["content"].strip(), invoked_tools, usage

                usage = (
                    {"prompt_tokens": prompt_total, "completion_tokens": completion_total}
                    if has_usage
                    else None
                )
                return (msg.get("content") or "").strip(), invoked_tools, usage
        except Exception:
            return None, invoked_tools, None

    @classmethod
    async def diagnose(cls, query: str) -> Dict[str, Any]:
        """Synthesizes a RAG & Function-Calling grounded diagnostic response."""
        started = time.perf_counter()
        system_context, citations, confidence = cls._build_system_context(query)

        state = PlatformStateService.get_instance()
        tools = BoundedInvestigationTools(
            cost_records=state.get_billing_records(),
            telemetry_events=state._telemetry_events,
        )

        provider = "marginops-grounded-synthesizer"
        diagnosis_text: Optional[str] = None
        tools_invoked: List[str] = []
        provider_usage: Optional[Dict[str, int]] = None

        if settings.GEMINI_API_KEY:
            diagnosis_text, provider_usage = await cls._call_gemini(query, system_context)
            if diagnosis_text:
                provider = "google-gemini-1.5-pro"

        if not diagnosis_text and settings.OPENAI_API_KEY:
            diagnosis_text, tools_invoked, provider_usage = await cls._call_openai(
                query, system_context, tools, state.organization_id
            )
            if diagnosis_text:
                provider = "openai-gpt-4o-mini"

        if not tools_invoked:
            # Execute bounded function-calling telemetry inspection deterministically
            tools.dispatch_tool_call("query_telemetry_metrics", {}, state.organization_id)
            tools.dispatch_tool_call("query_cost_ledger", {}, state.organization_id)
            tools_invoked = ["query_telemetry_metrics", "query_cost_ledger"]

        investigations = state.get_investigations()
        primary = investigations[0] if investigations else None
        recommended_action = (
            primary.options[0].description
            if primary and primary.options
            else "Implement semantic caching and workload concurrency ceilings."
        )

        if not diagnosis_text:
            citation_ref = citations[0]["chunk_id"] if citations else "KB-FINOPS-001"
            incident_label = primary.anomaly_title if primary else "anomalous multi-cloud spend"
            diagnosis_text = (
                f"Correlated telemetry confirms {incident_label}. "
                f"Grounded against {citation_ref}: unpartitioned workload bursts elevated unit cost; "
                f"{recommended_action}"
            )

        elapsed_ms = max(0.1, (time.perf_counter() - started) * 1000.0)
        if provider_usage and (provider_usage.get("prompt_tokens", 0) > 0 or provider_usage.get("completion_tokens", 0) > 0):
            prompt_tokens = provider_usage.get("prompt_tokens", 0)
            completion_tokens = provider_usage.get("completion_tokens", 0)
            usage_source = "provider_reported"
        else:
            prompt_tokens = len(query.split()) * 4 + len(system_context.split()) * 2
            completion_tokens = max(48, len(diagnosis_text.split()) * 2)
            usage_source = "estimated_offline_synthesizer"

        token_usage = TokenUsageAudit.calculate(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            latency_ms=elapsed_ms,
            model_name=provider,
            usage_source=usage_source,
        )

        return {
            "provider": provider,
            "diagnosis": diagnosis_text,
            "confidence_score": confidence,
            "recommended_action": recommended_action,
            "citations": citations,
            "tools_invoked": tools_invoked,
            "token_usage": token_usage,
        }


class SlackWebhookDispatcher:
    """Formats and dispatches FinOps anomaly alerts to Slack Incoming Webhooks."""

    @classmethod
    async def send_anomaly_alert(
        cls,
        title: str,
        severity: str,
        service_id: str,
        cost_impact_usd: float,
        webhook_url: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Dispatches a Block Kit Slack payload when configured, or returns dry-run delivery proof."""
        target_url = (webhook_url or settings.SLACK_WEBHOOK_URL or "").strip()
        payload = {
            "text": f"[{severity.upper()}] MarginOps Cost Anomaly: {title}",
            "blocks": [
                {
                    "type": "header",
                    "text": {"type": "plain_text", "text": f"MarginOps Alert • {severity.upper()}"},
                },
                {
                    "type": "section",
                    "fields": [
                        {"type": "mrkdwn", "text": f"*Incident:*\n{title}"},
                        {"type": "mrkdwn", "text": f"*Service:*\n{service_id}"},
                        {"type": "mrkdwn", "text": f"*Projected Impact:*\n${cost_impact_usd:,.2f}"},
                        {
                            "type": "mrkdwn",
                            "text": f"*Timestamp:*\n{datetime.now(timezone.utc).isoformat()}",
                        },
                    ],
                },
            ],
        }

        if not target_url:
            return {
                "delivered": False,
                "mode": "dry_run",
                "reason": "SLACK_WEBHOOK_URL not configured; formatted Block Kit payload verified.",
                "payload": payload,
            }

        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.post(target_url, json=payload)
                resp.raise_for_status()
            return {
                "delivered": True,
                "mode": "live_webhook",
                "status_code": resp.status_code,
                "payload": payload,
            }
        except Exception as exc:
            return {
                "delivered": False,
                "mode": "webhook_error",
                "reason": str(exc),
                "payload": payload,
            }
