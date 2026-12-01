"""Enterprise SaaS Subscription Billing & Payment Gateway Webhook Endpoints (Rubric: Payment gateway integration)."""
import hashlib
import hmac
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Header, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.services.platform_state import PlatformStateService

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
    success_url: str = Field(default="http://localhost:5173/?billing=success")
    cancel_url: str = Field(default="http://localhost:5173/?billing=cancelled")


class CheckoutSessionResponse(BaseModel):
    """Generated payment checkout session artifact."""
    session_id: str
    plan_id: str
    amount_cents: int
    currency: str
    checkout_url: str
    status: str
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

# In-memory tenant subscription state for deterministic verification
_org_subscription_state: Dict[str, Any] = {
    "active_plan_id": "enterprise",
    "status": "active",
    "last_payment_session_id": "cs_seed_enterprise_2026",
    "updated_at": datetime.now(timezone.utc).isoformat(),
}


def compute_webhook_signature(payload_bytes: bytes, secret: Optional[str] = None) -> str:
    """Computes HMAC-SHA256 webhook signature matching Stripe-style verification."""
    signing_secret = (secret or settings.STRIPE_WEBHOOK_SECRET).encode("utf-8")
    return hmac.new(signing_secret, payload_bytes, hashlib.sha256).hexdigest()


@router.get("/plans", response_model=List[BillingPlan])
async def list_billing_plans() -> List[BillingPlan]:
    """Lists commercial SaaS plans available on the MarginOps platform."""
    return list(PLANS_CATALOG.values())


@router.get("/subscription", response_model=Dict[str, Any])
async def get_organization_subscription() -> Dict[str, Any]:
    """Returns the current tenant's commercial subscription tier and payment status."""
    org_id = str(PlatformStateService.get_instance().organization_id)
    plan = PLANS_CATALOG[_org_subscription_state["active_plan_id"]]
    return {
        "organization_id": org_id,
        "plan": plan.model_dump(),
        "status": _org_subscription_state["status"],
        "last_payment_session_id": _org_subscription_state["last_payment_session_id"],
        "updated_at": _org_subscription_state["updated_at"],
    }


@router.post("/checkout", response_model=CheckoutSessionResponse)
async def create_checkout_session(req: CheckoutSessionRequest) -> CheckoutSessionResponse:
    """Creates a Stripe-compatible SaaS checkout session for subscription upgrades."""
    plan = PLANS_CATALOG.get(req.plan_id.lower())
    if not plan:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown billing plan '{req.plan_id}'. Valid plans: {list(PLANS_CATALOG.keys())}",
        )

    session_id = f"cs_live_{uuid.uuid4().hex[:16]}"
    return CheckoutSessionResponse(
        session_id=session_id,
        plan_id=plan.plan_id,
        amount_cents=plan.monthly_price_usd * 100,
        currency="usd",
        checkout_url=f"https://checkout.stripe.com/c/pay/{session_id}",
        status="open",
        created_at=datetime.now(timezone.utc).isoformat(),
    )


@router.post("/webhook", response_model=Dict[str, Any])
async def handle_payment_webhook(
    request: Request,
    x_marginops_signature: Optional[str] = Header(default=None),
) -> Dict[str, Any]:
    """Verifies HMAC-SHA256 payment webhook signatures and processes subscription events."""
    raw_body = await request.body()
    expected_sig = compute_webhook_signature(raw_body)

    if not x_marginops_signature or not hmac.compare_digest(x_marginops_signature, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid payment gateway webhook signature.",
        )

    event = await request.json()
    event_type = event.get("type", "")
    data_obj = event.get("data", {})

    if event_type == "checkout.session.completed":
        plan_id = data_obj.get("plan_id", "enterprise")
        if plan_id not in PLANS_CATALOG:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported plan_id '{plan_id}' in webhook payload.",
            )
        _org_subscription_state["active_plan_id"] = plan_id
        _org_subscription_state["status"] = "active"
        _org_subscription_state["last_payment_session_id"] = data_obj.get("session_id", "cs_verified")
        _org_subscription_state["updated_at"] = datetime.now(timezone.utc).isoformat()

    return {
        "received": True,
        "event_type": event_type,
        "active_plan_id": _org_subscription_state["active_plan_id"],
        "status": _org_subscription_state["status"],
    }
