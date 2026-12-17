"""Shared CSV parsing, Decimal quantization, and report accounting helpers for native cloud parsers."""
import csv
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Callable, Dict, Iterable, List, Optional, Set, TextIO, Tuple

from app.services.billing_ingestion.models import (
    IngestionReport,
    ParsedBillingRecord,
    RowValidationError,
)

MONEY_QUANTUM = Decimal("0.0001")
QTY_QUANTUM = Decimal("0.0001")


def normalize_header_map(fieldnames: Optional[Iterable[str]]) -> Dict[str, str]:
    """Maps lower-cased stripped header names back to their original CSV DictReader keys."""
    if not fieldnames:
        return {}
    return {col.strip().lower(): col for col in fieldnames if col and col.strip()}


def get_cell(row: Dict[str, str], field_map: Dict[str, str], key: str, default: str = "") -> str:
    """Safely retrieves and strips a cell value by normalized lower-case column name."""
    orig_key = field_map.get(key.lower())
    if not orig_key:
        return default
    val = row.get(orig_key)
    return val.strip() if val is not None else default


def parse_iso_date(raw_value: str) -> date:
    """Parses YYYY-MM-DD or ISO-8601 datetime strings (e.g., 2026-08-01T00:00:00Z) into a date."""
    cleaned = (raw_value or "").strip()
    if not cleaned:
        raise ValueError("Missing date value")
    # Fast-path standard YYYY-MM-DD
    if len(cleaned) >= 10 and cleaned[4] == "-" and cleaned[7] == "-":
        return date.fromisoformat(cleaned[:10])
    # Fallback full ISO timestamp parsing
    normalized = cleaned.replace("Z", "+00:00")
    return datetime.fromisoformat(normalized).date()


def parse_decimal(raw_value: str, field_name: str, quantum: Decimal = MONEY_QUANTUM) -> Decimal:
    """Parses a numeric string into a quantized Decimal without float precision loss."""
    cleaned = (raw_value or "").strip()
    if not cleaned:
        raise ValueError(f"Missing numeric value for '{field_name}'")
    try:
        dec = Decimal(cleaned)
    except InvalidOperation as exc:
        raise ValueError(f"Invalid decimal '{cleaned}' for '{field_name}'") from exc
    if not dec.is_finite():
        raise ValueError(f"Non-finite decimal '{cleaned}' for '{field_name}'")
    return dec.quantize(quantum, rounding=ROUND_HALF_UP)


def append_valid_record(report: IngestionReport, record: ParsedBillingRecord) -> None:
    """Appends a validated record and updates positive charges, credits, and net totals."""
    report.records.append(record)
    report.valid_rows += 1
    if record.billing_amount < Decimal("0"):
        report.total_credits += record.billing_amount
    else:
        report.total_positive_charges += record.billing_amount
    report.net_billing_amount += record.billing_amount
    if report.valid_rows == 1 and record.currency:
        report.currency = record.currency


def parse_native_csv_stream(
    stream: TextIO,
    required_columns: Set[str],
    row_mapper: Callable[[int, Dict[str, str], Dict[str, str]], Tuple[Optional[ParsedBillingRecord], Optional[RowValidationError]]],
) -> IngestionReport:
    """Drives CSV header validation and per-row mapping with consistent error isolation."""
    report = IngestionReport()
    reader = csv.DictReader(stream)

    if not reader.fieldnames:
        report.errors.append(
            RowValidationError(
                row_number=1,
                field="header",
                error="Empty or missing CSV header row",
            )
        )
        return report

    field_map = normalize_header_map(reader.fieldnames)
    missing = required_columns - set(field_map.keys())
    if missing:
        report.errors.append(
            RowValidationError(
                row_number=1,
                field="header",
                error=f"CSV header is missing required columns: {sorted(missing)}",
            )
        )
        return report

    for line_idx, raw_row in enumerate(reader, start=2):
        # Skip completely blank lines
        if not raw_row or all((v is None or str(v).strip() == "") for v in raw_row.values()):
            continue

        report.total_rows += 1
        record, error = row_mapper(line_idx, raw_row, field_map)
        if error is not None:
            report.invalid_rows += 1
            report.errors.append(error)
        elif record is not None:
            append_valid_record(report, record)

    return report
