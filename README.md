# MarginOps — Enterprise FinOps & Product Unit Economics Platform

[![Backend Tests](https://img.shields.io/badge/backend%20tests-200%20passed-brightgreen.svg)](#test-suite--quality-gate)
[![Frontend Tests](https://img.shields.io/badge/frontend%20tests-vitest%20%2B%20unit%20passed-brightgreen.svg)](#test-suite--quality-gate)
[![Architecture](https://img.shields.io/badge/architecture-Multi--Tenant%20%7C%20Polyglot%20Ledger-blue.svg)](#system-architecture)
[![Reconciliation](https://img.shields.io/badge/reconciliation-%CE%94%20%3D%20%240.0000%20(100%25)-success.svg)](#1-deterministic-cost-attribution-engine-hare-niemeyer)
[![Anomaly Detection](https://img.shields.io/badge/recall-100%25%20(5%2F5%20Ground%20Truth)-teal.svg)](#3-statistical-anomaly-detection--holts-spend-forecasting)
[![License](https://img.shields.io/badge/license-Apache--2.0-lightgrey.svg)](LICENSE)

> **MarginOps** is a commercial-grade multi-cloud cost intelligence, SaaS unit economics, and governed FinOps remediation platform. It transforms native AWS CUR, GCP BigQuery, Azure Cost Management, and normalized FOCUS billing exports plus product telemetry into an audit-sealed unit economics ledger ($\Delta = \$0.0000$), statistical anomaly alerts with Holt's trend forecasts, and a RAG-grounded AI Investigator that opens remediation pull requests under cryptographic human approval.

---

## Live Deployment

* **Web Application (Vercel)**: [https://marginops-ai.vercel.app](https://marginops-ai.vercel.app)
* **REST API & OpenAPI Docs (Render)**: [https://marginops-api.onrender.com/docs](https://marginops-api.onrender.com/docs)

---

## Executive Summary & Value Proposition

Traditional cloud billing dashboards report aggregate infrastructure spend, leaving engineering and finance teams with three critical blind spots:

1. **The Shared-Cost Attribution Problem**: Multi-tenant clusters, shared databases, and vector stores cannot be split across product lines with floating-point division without penny leakage. MarginOps guarantees **100% conservation of money** ($\Delta = \$0.0000$).
2. **The Unit Economics Disconnect**: Finance tracks dollars; engineering tracks API requests and LLM tokens. MarginOps fuses telemetry with cloud COGS to surface live **Cost per 1k Requests**, **Cost per 1M Tokens**, and **Feature Gross Margin** vs target thresholds.
3. **Reactive Alert Fatigue & Uncontrolled AI**: MarginOps pairs dual-window Modified Z-Score anomaly detection and Holt's exponential smoothing forecasts with a **Bounded Read-Only AI Investigator**, SSE streaming Copilot, GitOps Terraform/Policy PR generation, and SHA-256 human approval seals.

---

## System Architecture

```
                           +--------------------------------------------------------+
                           |     MarginOps SaaS UI (React 19, Vite, Tailwind 4)     |
                           |   Daylight & Obsidian Night Mode · Cmd+K · SVG Charts  |
                           +---------------------------+----------------------------+
                                                       | REST + SSE + WebSocket
                                                       v
+---------------------------------------------------------------------------------------------------+
|                             MarginOps Multi-Tenant FastAPI Backend                                |
|                                                                                                   |
|  +-------------------------+  +--------------------------+  +----------------------------------+  |
|  | Native Multi-Cloud      |  | Hare-Niemeyer Ledger     |  | Unit Economics & Margins         |  |
|  | - AWS CUR / GCP BQ      |  | - Largest Remainder      |  | - Cost per 1k Requests           |  |
|  | - Azure Cost Export     |  | - SHA-256 Idempotency    |  | - Cost per 1M LLM Tokens         |  |
|  | - Plan Quota Guards     |  | - Zero Penny Leakage     |  | - Gross Margin Health Matrix     |  |
|  +-------------------------+  +--------------------------+  +----------------------------------+  |
|                                                                                                   |
|  +-------------------------------------+  +----------------------------------------------------+  |
|  | Statistical Radar & Holt Forecast   |  | Governed AI Investigator & GitOps PR Dispatcher    |  |
|  | - Modified Z-Score Dual-Window     |  | - RAG Cosine Vector Store + Tool Schemas           |  |
|  | - Holt's Double Exponential Trend   |  | - SSE Token Streaming & Prompt Injection Defense   |  |
|  | - 80% & 95% Confidence Intervals    |  | - SHA-256 Approval Gate + GitHub PR Creation       |  |
|  +-------------------------------------+  +----------------------------------------------------+  |
+---------------------------------------------------------------------------------------------------+
                                                       |
                                                       v
+---------------------------------------------------------------------------------------------------+
|                                  Polyglot Persistence & Integrations                              |
|  +-------------------------+  +-------------------------+  +---------------+  +----------------+  |
|  | PostgreSQL 16 (ACID)    |  | MongoDB 7.0             |  | Redis 7.2     |  | External APIs  |  |
|  | Orgs, Users, Budgets,   |  | Telemetry Annotations & |  | Cache-Aside,  |  | Stripe, Slack, |  |
|  | Billing, Connectors     |  | Aggregation Pipelines   |  | Celery Queue  |  | Google/GitHub  |  |
|  +-------------------------+  +-------------------------+  +---------------+  +----------------+  |
+---------------------------------------------------------------------------------------------------+
```

---

## Core Engineering & Product Capabilities

### 1. Deterministic Cost Attribution Engine (Hare-Niemeyer)
Standard proportional allocation using floating-point division causes rounding drift ($\sum \text{allocated}_i \ne \text{source\_cost}$). MarginOps implements **Hare-Niemeyer (Largest Remainder)** over `Decimal` values to 4 decimal places:
$$\Delta = \text{Source Spend} - \sum_{i=1}^{N} \text{Allocated}_i \equiv \$0.0000$$

### 2. Multi-Tenant Isolation, RBAC, Cloud Connectors & Native Billing Parsers
* **Native Format Ingestion**: Dedicated parsers (`aws_cur.py`, `gcp_export.py`, `azure_cost.py`, `normalized.py`) ingest AWS CUR, GCP BigQuery, Azure Cost Management, and normalized FOCUS CSV exports with SHA-256 duplicate protection.
* **Tenant Isolation & RBAC**: JWT Bearer auth (`FINOPS_ADMIN`, `FINOPS_ENGINEER`, `FINANCE_VIEWER`), organization-scoped `PlatformStateService.for_organization(...)`, and optional strict `REQUIRE_AUTH` gate.
* **Cloud Billing Connectors & Plan Quotas**: Link AWS cross-account IAM Role ARNs, GCP BigQuery exports, or Azure Cost containers under `/api/v1/connectors`, persisted in PostgreSQL `cloud_accounts` with Stripe plan quota enforcement (`starter`: 1 account, `growth`: 5, `enterprise`: 50 -> HTTP `402 Payment Required` on overrun).
* **Stripe & OAuth2**: Live Stripe Checkout session creation (`STRIPE_SECRET_KEY`), `Stripe-Signature` (`t=...,v1=...`) HMAC verification, and real Google Workspace / GitHub OAuth2 code-to-token exchange.

### 3. Statistical Anomaly Detection & Holt's Spend Forecasting
* **Dual-Window Robust Z-Score**: Median Absolute Deviation (MAD) scoring across 7-day vs 30-day baselines:
$$M_i = \frac{0.6745 \times (x_i - \tilde{x})}{\text{MAD}}$$
* **Holt's Linear Exponential Smoothing**: 30-day forecast with 80% and 95% analytical intervals:
$$\hat{Y}_{t+h} = L_t + h T_t \pm z \cdot \hat{\sigma}_e \sqrt{h}$$
* Evaluated at **100% recall** (`5/5` scenarios) against `data/evaluation/ground_truth_anomalies.json`.

### 4. AI Investigator, Streaming Copilot & GitOps PR Dispatch
* **Evidence-Led Diagnostics**: Read-only tools + RAG knowledge base (`POST /api/v1/investigations/rag/retrieve`) + real-time SSE token streaming (`POST /api/v1/investigations/chat/stream`) with prompt injection defense.
* **Governed Approval & GitOps PRs**: Human engineers approve/reject/dismiss remediation plans (sealed with SHA-256 digests in PostgreSQL) and dispatch Terraform / Agent Policy GitHub Pull Requests (`POST /api/v1/investigations/{id}/dispatch-pr`).

---

## Repository Structure

```
marginops/
├── PRD.md / HLD.md / LLD.md     # Certified Product & Architecture Specifications
├── README.md                    # Platform Overview & Documentation
├── render.yaml                  # Turnkey Render Cloud Blueprint
├── docker-compose.yml           # Full-stack multi-container orchestration
├── data/
│   ├── evaluation/              # 5-scenario anomaly benchmark manifest
│   └── synthetic/               # 120d multi-cloud CSV + 6-row demo_incident_drop.csv
├── backend/
│   ├── Dockerfile               # Python 3.13 production container
│   ├── pyproject.toml           # Dependencies & pytest configuration
│   ├── app/
│   │   ├── main.py              # FastAPI app factory, CORS, sliding-window rate limiter
│   │   ├── api/v1/endpoints/    # auth, billing, connectors, costs, unit_economics, anomalies, forecasting, investigations, telemetry, scheduler, ssr
│   │   ├── core/                # config, auth_deps (RBAC/tenant), database, mongo, redis, security
│   │   ├── models/              # SQLAlchemy + Mongo schemas (User, CloudAccount, Budget, CostRecord, ImportBatch, BillingSubscription, etc.)
│   │   ├── services/            # Attribution, Native Parsers, Connectors, GitOps PRs, Investigator, Forecasting
│   │   └── workers/             # Background cron scheduler & Celery tasks
│   └── tests/                   # 200 automated unit, integration, persistence & SaaS hardening tests
├── frontend/
│   ├── Dockerfile               # Multi-stage Node 22 build + Nginx alpine
│   ├── vercel.json              # SPA routing config for Vercel
│   ├── vitest.config.ts         # Vitest + React Testing Library configuration
│   ├── src/
│   │   ├── App.tsx              # ErrorBoundary & React.lazy route code-splitting
│   │   ├── layouts/RootLayout.tsx # Daylight/Night shell, Cmd+K palette, AuthModal
│   │   ├── components/charts/   # Interactive SVG SpendTrendChart & ForecastConfidenceChart
│   │   ├── pages/               # Overview, CostExplorer, UnitEconomics, Anomalies, Investigator, Operations
│   │   └── services/api.ts      # Typed REST + SSE + WebSocket client
├── docs/                        # Architecture specs and VIVA_AND_DEMO_SCRIPT.md
└── scripts/                     # Turnkey test & local dev scripts
```

---

## Quickstart & Local Development

### Option A: Turnkey Docker Deployment
```bash
git clone https://github.com/nagarishitaupputuri2007/marginops.git
cd marginops
docker compose up -d --build
```
* **Frontend**: [http://localhost:3000](http://localhost:3000)
* **Backend API**: [http://localhost:8000](http://localhost:8000) ([Swagger Docs](http://localhost:8000/docs))

### Option B: Bare-Metal Local Development

#### 1. Backend Service
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\Activate.ps1
pip install -e ".[dev]"
pytest -q
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### 2. Frontend Application
```bash
cd frontend
npm ci
npm run build
npm test
node --experimental-strip-types --test src/utils/healthStatus.test.ts
npm run dev
```

*(On Windows, run `.\scripts\run_tests.ps1` to execute all backend and frontend verification gates in sequence.)*

---

## Test Suite & Quality Gate

* **Backend (`pytest -q`)**: **200 passed** covering Hare-Niemeyer attribution, native AWS CUR / Azure Cost / GCP BigQuery parsers, ingestion idempotency, Postgres/Mongo persistence, Redis cache-aside, anomaly recall, Holt forecasting, SSE streaming, JWT/RBAC, multi-tenant isolation, cloud connector plan quotas (`402`), Stripe webhook HMAC verification, and GitOps PR dispatch.
* **Frontend (`tsc -b && vite build`, `npm test`, & `healthStatus.test.ts`)**: TypeScript strict check, Vite production bundle, Vitest + React Testing Library specs (`App.spec.tsx`, `DashboardPage.spec.tsx`, `CostExplorerPage.spec.tsx`), and Node unit tests (`healthStatus.test.ts`).

---

## Key REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/health` | Dependency readiness (`postgres`, `mongodb`, `redis`) |
| `POST` | `/api/v1/auth/login` / `register` / `oauth/login` | JWT login, isolated tenant workspace creation, & Google/GitHub OAuth2 exchange |
| `GET/POST` | `/api/v1/connectors` & `/{id}/sync` | AWS IAM CUR / GCP BigQuery / Azure connectors with plan quota checks |
| `GET/PUT` | `/api/v1/costs/summary` & `/budget` | Top-line spend KPIs, $\Delta = \$0.0000$ audit status, & persistent monthly budget |
| `GET/POST` | `/api/v1/costs/explorer`, `/upload`, `/export`, `/batches` | Multi-cloud ledger, SHA-256 deduplicated CSV upload (`data/synthetic/demo_incident_drop.csv`), & exports |
| `GET` | `/api/v1/unit-economics/report` | Feature COGS, $/kReq, $/MTok, & gross margin health matrix |
| `GET` | `/api/v1/anomalies` & `/anomalies/benchmark` | Dual-window anomalies & 5-scenario benchmark evaluation |
| `GET` | `/api/v1/forecasting/spend` | 30-day Holt linear trend forecast with 80%/95% confidence bands |
| `POST` | `/api/v1/investigations/chat/stream` & `/rag/retrieve` | Real-time SSE AI Copilot stream & RAG cosine retrieval |
| `POST` | `/api/v1/investigations/{id}/approve` & `/dispatch-pr` | Cryptographic human approval gate & Terraform/Policy GitHub PR dispatch |
| `GET/POST` | `/api/v1/billing/plans`, `/checkout`, `/webhook` | SaaS tiers (`starter`/`growth`/`enterprise`), Stripe checkout, & webhook verification |

---

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
