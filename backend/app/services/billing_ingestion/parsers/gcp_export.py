"""Google Cloud Billing BigQuery export parser adapter."""
from decimal import Decimal
from typing import Dict, List, Optional, TextIO, Tuple

from app.services.billing_ingestion.models import (
    IngestionReport,
    ParsedBillingRecord,
    RowValidationError,
)
from app.services.billing_ingestion.parsers._native_helpers import (
    QTY_QUANTUM,
    get_cell,
    parse_decimal,
    parse_iso_date,
    parse_native_csv_stream,
)
from app.services.billing_ingestion.parsers.base import BaseBillingParser

GCP_SIGNATURE_COLUMNS = {
    "usage_start_time",
    "service.description",
    "sku.description",
    "cost",
    "currency",
}


class GCPBillingParser(BaseBillingParser):
    """Parser adapter for native GCP Cloud Billing BigQuery CSV exports."""

    @property
    def parser_name(self) -> str:
        return "gcp_export"

    def can_parse(self, header_row: List[str]) -> bool:
        """Identifies GCP BigQuery billing export headers."""
        header_set = {col.strip().lower() for col in header_row if col}
        return GCP_SIGNATURE_COLUMNS.issubset(header_set)

    @staticmethod
    def _map_row(
        row_number: int,
        raw_row: Dict[str, str],
        field_map: Dict[str, str],
    ) -> Tuple[Optional[ParsedBillingRecord], Optional[RowValidationError]]:
        try:
            billing_date = parse_iso_date(get_cell(raw_row, field_map, "usage_start_time"))
            service_id = get_cell(raw_row, field_map, "service.description")
            if not service_id:
                raise ValueError("Missing 'service.description'")

            cost = parse_decimal(get_cell(raw_row, field_map, "cost"), "cost")
            usage_qty = parse_decimal(
                get_cell(raw_row, field_map, "usage.amount", "0"),
                "usage.amount",
                quantum=QTY_QUANTUM,
            )

            account_id = get_cell(raw_row, field_map, "project.id", "gcp-unknown")
            sku = get_cell(raw_row, field_map, "sku.description", "StandardSKU")
            resource_id = get_cell(raw_row, field_map, "resource.name", f"{account_id}/{service_id}")
            unit = get_cell(raw_row, field_map, "usage.unit", "Units")
            currency = get_cell(raw_row, field_map, "currency", "USD").upper() or "USD"

            return (
                ParsedBillingRecord(
                    row_number=row_number,
                    billing_date=billing_date,
                    cloud_provider="GCP",
                    account_id=account_id,
                    service_id=service_id,
                    service_name=service_id,
                    resource_id=resource_id,
                    usage_type=sku,
                    usage_quantity=usage_qty,
                    unit_of_measurement=unit,
                    currency=currency,
                    cost=cost,
                    billing_amount=cost,
                    workload_id=get_cell(raw_row, field_map, "workload_id", "workload-shared"),
                    product_feature_id=get_cell(raw_row, field_map, "product_feature_id", "feat-shared-infra"),
                    resource_tags={},
                    is_credit=cost < Decimal("0"),
                ),
                None,
            )
        except Exception as exc:
            return (
                None,
                RowValidationError(
                    row_number=row_number,
                    field="gcp_export_row",
                    error=str(exc),
                    raw_data={k: str(v) for k, v in raw_row.items() if k is not None},
                ),
            )

    def parse(self, stream: TextIO) -> IngestionReport:
        """Parses GCP export stream into normalized ParsedBillingRecord items."""
        return parse_native_csv_stream(stream, GCP_SIGNATURE_COLUMNS, self._map_row)
