"""Enterprise SaaS Subscription Billing & Payment Gateway Endpoints."""
import hashlib
import hmac
import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
import httpx
from pydantic import BaseModel, Field

from app.core.auth_deps import get_tenant_state, require_mutation_role
from app.core.config import settings
from app.models.enums import UserRole
from app.services.platform_state import PlatformStateService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/billing", tags=["SaaS Subscription & Payment Gateway"])


class BillingPlan(BaseModel):
    """Commercial MarginOps subscription tier definition."""
    plan_id: str
    name: str
    monthly_price_usd: int
    included_cloud_accounts: int
    features: List[str]


class CheckoutSessionRequest(BaseModel):
    """Request payload to initialize a Stripe-compatible payment checkout session."""
    plan_id: str = Field(..., description="Target tier: starter, growth, or enterprise")
    customer_email: str = Field(..., min_length=5)
    success_url: str = Field(default="https://marginops-ai.vercel.app/operations?billing=success")
    cancel_url: str = Field(default="https://marginops-ai.vercel.app/operations?billing=cancelled")


class CheckoutSessionResponse(BaseModel):
    """Generated payment checkout session artifact."""
    session_id: str
    plan_id: str
    amount_cents: int
    currency: str
    checkout_url: str
    status: str
    mode: str = "simulated_checkout"
    created_at: str


PLANS_CATALOG: Dict[str, BillingPlan] = {
    "starter": BillingPlan(
        plan_id="starter",
        name="FinOps Starter",
        monthly_price_usd=0,
        included_cloud_accounts=1,
        features=["Single-cloud ledger", "Basic Z-score alerts", "CSV exports"],
    ),
    "growth": BillingPlan(
        plan_id="growth",
        name="Growth Multi-Cloud",
        monthly_price_usd=499,
        included_cloud_accounts=5,
        features=["AWS/GCP/Azure fusion", "Hare-Niemeyer attribution", "Slack webhook alerts"],
    ),
    "enterprise": BillingPlan(
        plan_id="enterprise",
        name="Autonomous Enterprise",
        monthly_price_usd=1999,
        included_cloud_accounts=50,
        features=["Unlimited multi-cloud", "RAG AI Investigator", "SOC2 SHA-256 governance seals"],
    ),
}


def compute_webhook_signature(payload_bytes: bytes, secret: Optional[str] = None) -> str:
    """Computes HMAC-SHA256 webhook signature matching Stripe-style verification."""
    signing_secret = (secret or settings.STRIPE_WEBHOOK_SECRET).encode("utf-8")
    return hmac.new(signing_secret, payload_bytes, hashlib.sha256).hexdigest()


def verify_stripe_header_signature(
    raw_body: bytes,
    stripe_signature: Optional[str],
    secret: Optional[str] = None,
) -> bool:
    """Verifies Stripe's `t=...,v1=...` webhook header signature."""
    if not stripe_signature:
        return False
    parts: Dict[str, str] = {}
    for segment in stripe_signature.split(","):
        if "=" in segment:
            k, v = segment.strip().split("=", 1)
            parts[k] = v
    timestamp = parts.get("t")
    v1_sig = parts.get("v1")
    if not timestamp or not v1_sig:
        return False
    signed_payload = f"{timestamp}.{raw_body.decode('utf-8', errors='replace')}".encode("utf-8")
    expected = hmac.new(
        (secret or settings.STRIPE_WEBHOOK_SECRET).encode("utf-8"),
        signed_payload,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(v1_sig, expected)


@router.get("/plans", response_model=List[BillingPlan])
async def list_billing_plans() -> List[BillingPlan]:
    """Lists commercial SaaS plans available on the MarginOps platform."""
    return list(PLANS_CATALOG.values())


@router.get("/subscription", response_model=Dict[str, Any])
async def get_organization_subscription(
    state: PlatformStateService = Depends(get_tenant_state),
) -> Dict[str, Any]:
    """Returns the current tenant's commercial subscription tier and payment status."""
    sub = state.get_subscription_state()
    plan = PLANS_CATALOG[sub["active_plan_id"]]
    return {
        "organization_id": str(state.organization_id),
        "plan": plan.model_dump(),
        "status": sub["status"],
        "last_payment_session_id": sub["last_payment_session_id"],
        "updated_at": sub["updated_at"],
        "persisted_to_db": sub.get("persisted_to_db", False),
    }


@router.post("/checkout", response_model=CheckoutSessionResponse)
async def create_checkout_session(
    req: CheckoutSessionRequest,
    state: PlatformStateService = Depends(get_tenant_state),
    _guard=Depends(require_mutation_role([UserRole.FINOPS_ADMIN, UserRole.FINOPS_ENGINEER])),
) -> CheckoutSessionResponse:
    """Creates a Stripe Checkout Session when STRIPE_SECRET_KEY is configured, or sandbox session."""
    plan = PLANS_CATALOG.get(req.plan_id.lower())
    if not plan:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown billing plan '{req.plan_id}'. Valid plans: {list(PLANS_CATALOG.keys())}",
        )

    amount_cents = plan.monthly_price_usd * 100
    session_id = f"cs_live_{uuid.uuid4().hex[:16]}"
    checkout_url = f"https://checkout.stripe.com/c/pay/{session_id}"
    mode = "simulated_checkout"

    stripe_key = (settings.STRIPE_SECRET_KEY or "").strip()
    if stripe_key and amount_cents > 0:
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                stripe_res = await client.post(
                    "https://api.stripe.com/v1/checkout/sessions",
                    auth=(stripe_key, ""),
                    data={
                        "mode": "subscription",
                        "customer_email": req.customer_email,
                        "success_url": req.success_url,
                        "cancel_url": req.cancel_url,
                        "line_items[0][price_data][currency]": "usd",
                        "line_items[0][price_data][unit_amount]": str(amount_cents),
                        "line_items[0][price_data][recurring][interval]": "month",
                        "line_items[0][price_data][product_data][name]": f"MarginOps {plan.name}",
                        "line_items[0][quantity]": "1",
                        "metadata[organization_id]": str(state.organization_id),
                        "metadata[plan_id]": plan.plan_id,
                    },
                )
                stripe_res.raise_for_status()
                s_json = stripe_res.json()
                session_id = s_json["id"]
                checkout_url = s_json["url"]
                mode = "live_stripe"
        except Exception as exc:
            logger.warning("Live Stripe checkout session fallback triggered: %s", exc)

    await state.record_checkout_session(
        session_id=session_id,
        plan_id=plan.plan_id,
        amount_cents=amount_cents,
        customer_email=req.customer_email,
    )
    return CheckoutSessionResponse(
        session_id=session_id,
        plan_id=plan.plan_id,
        amount_cents=amount_cents,
        currency="usd",
        checkout_url=checkout_url,
        status="open",
        mode=mode,
        created_at=datetime.now(timezone.utc).isoformat(),
    )


@router.post("/webhook", response_model=Dict[str, Any])
async def handle_payment_webhook(
    request: Request,
    x_marginops_signature: Optional[str] = Header(default=None),
    stripe_signature: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Verifies Stripe or HMAC-SHA256 webhook signatures and activates subscription upgrades."""
    raw_body = await request.body()
    expected_sig = compute_webhook_signature(raw_body)

    valid_marginops = bool(
        x_marginops_signature and hmac.compare_digest(x_marginops_signature, expected_sig)
    )
    valid_stripe = verify_stripe_header_signature(raw_body, stripe_signature)

    if not (valid_marginops or valid_stripe):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment gateway webhook signature.",
        )

    event = await request.json()
    event_type = event.get("type", "")
    raw_data = event.get("data", {})
    data_obj = raw_data.get("object", raw_data) if isinstance(raw_data, dict) else {}

    org_id_raw = data_obj.get("organization_id") or (data_obj.get("metadata") or {}).get(
        "organization_id"
    )
    if org_id_raw:
        try:
            state = PlatformStateService.for_organization(uuid.UUID(str(org_id_raw)))
        except ValueError:
            state = PlatformStateService.get_instance()
    else:
        state = PlatformStateService.get_instance()

    if event_type == "checkout.session.completed":
        plan_id = data_obj.get("plan_id") or (data_obj.get("metadata") or {}).get(
            "plan_id", "enterprise"
        )
        plan = PLANS_CATALOG.get(plan_id)
        if not plan:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported plan_id '{plan_id}' in webhook payload.",
            )
        sub = await state.update_subscription_persistent(
            plan_id=plan.plan_id,
            status="active",
            session_id=data_obj.get("session_id") or data_obj.get("id", "cs_verified"),
            amount_cents=plan.monthly_price_usd * 100,
            customer_email=data_obj.get("customer_email"),
        )
    else:
        sub = state.get_subscription_state()

    return {
        "received": True,
        "event_type": event_type,
        "active_plan_id": sub["active_plan_id"],
        "status": sub["status"],
        "persisted_to_db": sub.get("persisted_to_db", False),
    }
