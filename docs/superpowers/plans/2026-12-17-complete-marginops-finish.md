# MarginOps Completion & Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate the remaining code-level placeholders in MarginOps (native AWS CUR, Azure Cost Management, and GCP BigQuery billing parsers) and bring documentation/verification in sync with the 196+ test suite.

**Architecture:** Implement each native cloud parser adapter (`AWSCURBillingParser`, `AzureBillingParser`, `GCPBillingParser`) using the existing `BaseBillingParser`, `IngestionReport`, `ParsedBillingRecord`, and `RowValidationError` contracts from `app.services.billing_ingestion.models`, reusing a shared CSV row-aggregation and validation helper so all three parsers behave uniformly without duplicating error-handling or Decimal-quantization logic.

**Tech Stack:** Python 3.13, FastAPI, Pydantic v2, `csv.DictReader`, `decimal.Decimal`, `pytest`, TypeScript / Vite.

**Spec:** Audited against `README.md`, `PRD.md`, `backend/app/services/billing_ingestion/models.py`, and `backend/app/services/billing_ingestion/parsers/normalized.py`.

## Global Constraints
- Preserve `Decimal` precision (`0.0001` sub-cents) for all `cost`, `billing_amount`, and `usage_quantity` fields — never use `float` for money.
- Preserve multi-tenant and negative-credit semantics (`is_credit = billing_amount < 0`, `total_credits`, `total_positive_charges`, `net_billing_amount`).
- Every malformed row must append a `RowValidationError` with 1-based `row_number` and continue processing remaining rows without crashing.
- Do not break any of the 196 existing backend tests or the frontend `npm run build` / `healthStatus.test.ts` gates.

## Review Focus
- Missing or empty CSV header row returns `RowValidationError(row_number=1, field="header", ...)` with `total_rows == 0`.
- Negative billing amounts (credits/refunds) set `is_credit=True` and accumulate into `total_credits` rather than `total_positive_charges`.
- Invalid dates (ISO-8601 timestamps vs `YYYY-MM-DD`) or non-numeric `cost`/`usage_quantity` values record `RowValidationError` and increment `invalid_rows`.
- Optional columns (`resource_id`, `account_id`, `workload_id`, `product_feature_id`, `tags`) fall back safely to sensible defaults when omitted in native cloud exports.
- Case-insensitive header matching handles mixed-case AWS CUR (`lineItem/UnblendedCost`), Azure (`CostInBillingCurrency`), and GCP (`service.description`) headers.

---

### Task 1: Shared Native Parser Helpers & AWS CUR Parser (`aws_cur.py`)

**Files:**
- Create: `backend/app/services/billing_ingestion/parsers/_native_helpers.py`
- Modify: `backend/app/services/billing_ingestion/parsers/aws_cur.py`
- Test: `backend/tests/test_billing_ingestion.py`

**Interfaces:**
- Consumes: `IngestionReport`, `ParsedBillingRecord`, `RowValidationError` from `app.services.billing_ingestion.models`
- Produces: `AWSCURBillingParser.parse(stream: TextIO) -> IngestionReport`, `parse_iso_date(raw: str) -> date`, `parse_decimal(raw: str, field: str) -> Decimal`, `finalize_report_totals(report: IngestionReport) -> IngestionReport`

- [ ] **Step 1: Write the failing test in `backend/tests/test_billing_ingestion.py`**
  Add `test_aws_cur_parser_valid_and_credit_rows` and `test_aws_cur_parser_malformed_row` testing valid AWS CUR rows, negative credit rows, and invalid cost/date rows.
- [ ] **Step 2: Run test to verify it fails**
  Run: `.\.venv\Scripts\pytest.exe tests/test_billing_ingestion.py -k "aws_cur" -v`
  Expected: FAIL (`total_rows == 0`, `valid_rows == 0`).
- [ ] **Step 3: Implement `_native_helpers.py` and `AWSCURBillingParser.parse()` in `aws_cur.py`**
  - `_native_helpers.py`: `normalize_header_map(fieldnames)`, `parse_iso_date(raw)` (handles `YYYY-MM-DD` and ISO-8601 `YYYY-MM-DDTHH:MM:SSZ`), `parse_decimal(raw)`, and `append_valid_record(report, record)` updating `valid_rows`, `total_positive_charges`, `total_credits`, `net_billing_amount`, and `currency`.
  - `aws_cur.py`: Map `lineitem/usagestartdate` -> `billing_date`, `lineitem/usageaccountid` -> `account_id`, `lineitem/productcode` -> `service_id`/`service_name`, `lineitem/resourceid` -> `resource_id`, `lineitem/usagetype` -> `usage_type`, `lineitem/usageamount` -> `usage_quantity`, `pricing/unit` -> `unit_of_measurement`, `pricing/currency` -> `currency`, `lineitem/unblendedcost` -> `cost`/`billing_amount`.
- [ ] **Step 4: Run test to verify it passes**
  Run: `.\.venv\Scripts\pytest.exe tests/test_billing_ingestion.py -k "aws_cur" -v`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add backend/app/services/billing_ingestion/parsers/_native_helpers.py backend/app/services/billing_ingestion/parsers/aws_cur.py backend/tests/test_billing_ingestion.py && git commit -m "feat: implement native AWS CUR billing parser"`

---

### Task 2: Azure Cost Management Parser (`azure_cost.py`)

**Files:**
- Modify: `backend/app/services/billing_ingestion/parsers/azure_cost.py`
- Test: `backend/tests/test_billing_ingestion.py`

**Interfaces:**
- Consumes: `_native_helpers.py` (`normalize_header_map`, `parse_iso_date`, `parse_decimal`, `append_valid_record`)
- Produces: `AzureBillingParser.parse(stream: TextIO) -> IngestionReport`

- [ ] **Step 1: Write the failing test in `backend/tests/test_billing_ingestion.py`**
  Add `test_azure_cost_parser_valid_and_invalid_rows` covering standard Azure Cost Management CSV columns (`Date`, `MeterCategory`, `CostInBillingCurrency`, `BillingCurrency`, `SubscriptionId`, `ResourceId`, `Quantity`, `UnitOfMeasure`).
- [ ] **Step 2: Run test to verify it fails**
  Run: `.\.venv\Scripts\pytest.exe tests/test_billing_ingestion.py -k "azure_cost" -v`
  Expected: FAIL (`total_rows == 0`).
- [ ] **Step 3: Implement `AzureBillingParser.parse()` in `azure_cost.py`**
  Map Azure Cost Management columns to `ParsedBillingRecord` with `cloud_provider="Azure"` and row-level `RowValidationError` handling.
- [ ] **Step 4: Run test to verify it passes**
  Run: `.\.venv\Scripts\pytest.exe tests/test_billing_ingestion.py -k "azure_cost" -v`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add backend/app/services/billing_ingestion/parsers/azure_cost.py backend/tests/test_billing_ingestion.py && git commit -m "feat: implement native Azure Cost Management billing parser"`

---

### Task 3: GCP BigQuery Billing Export Parser (`gcp_export.py`)

**Files:**
- Modify: `backend/app/services/billing_ingestion/parsers/gcp_export.py`
- Test: `backend/tests/test_billing_ingestion.py`

**Interfaces:**
- Consumes: `_native_helpers.py` (`normalize_header_map`, `parse_iso_date`, `parse_decimal`, `append_valid_record`)
- Produces: `GCPBillingParser.parse(stream: TextIO) -> IngestionReport`

- [ ] **Step 1: Write the failing test in `backend/tests/test_billing_ingestion.py`**
  Add `test_gcp_export_parser_valid_and_credit_rows` covering GCP BigQuery export columns (`usage_start_time`, `service.description`, `sku.description`, `cost`, `currency`, `project.id`, `usage.amount`, `usage.unit`).
- [ ] **Step 2: Run test to verify it fails**
  Run: `.\.venv\Scripts\pytest.exe tests/test_billing_ingestion.py -k "gcp_export" -v`
  Expected: FAIL (`total_rows == 0`).
- [ ] **Step 3: Implement `GCPBillingParser.parse()` in `gcp_export.py`**
  Map GCP BigQuery export columns to `ParsedBillingRecord` with `cloud_provider="GCP"` and row-level `RowValidationError` handling.
- [ ] **Step 4: Run test to verify it passes**
  Run: `.\.venv\Scripts\pytest.exe tests/test_billing_ingestion.py -k "gcp_export" -v`
  Expected: PASS.
- [ ] **Step 5: Commit**
  `git add backend/app/services/billing_ingestion/parsers/gcp_export.py backend/tests/test_billing_ingestion.py && git commit -m "feat: implement native GCP BigQuery billing parser"`

---

### Task 4: Documentation Sync & Full Verification Gate

**Files:**
- Modify: `README.md` (update test badge/count from `134` to actual passing count)

- [ ] **Step 1: Update `README.md` test count**
  Update the badge and repository structure references in `README.md` to reflect the verified pytest count.
- [ ] **Step 2: Run full verification suite**
  - `.\.venv\Scripts\pytest.exe -q` in `backend/`
  - `npm run build` in `frontend/`
  - `node --experimental-strip-types --test src/utils/healthStatus.test.ts` in `frontend/`
- [ ] **Step 3: Commit**
  `git add README.md && git commit -m "docs: sync test count in README with verified suite"`
