"""AWS Cost and Usage Report (CUR) format parser adapter."""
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

AWS_CUR_SIGNATURE_COLUMNS = {
    "lineitem/usagestartdate",
    "lineitem/productcode",
    "lineitem/unblendedcost",
    "pricing/currency",
}


class AWSCURBillingParser(BaseBillingParser):
    """Parser adapter for native AWS Cost and Usage Reports (CUR)."""

    @property
    def parser_name(self) -> str:
        return "aws_cur"

    def can_parse(self, header_row: List[str]) -> bool:
        """Identifies AWS CUR headers."""
        header_set = {col.strip().lower() for col in header_row if col}
        return AWS_CUR_SIGNATURE_COLUMNS.issubset(header_set)

    @staticmethod
    def _map_row(
        row_number: int,
        raw_row: Dict[str, str],
        field_map: Dict[str, str],
    ) -> Tuple[Optional[ParsedBillingRecord], Optional[RowValidationError]]:
        try:
            billing_date = parse_iso_date(get_cell(raw_row, field_map, "lineitem/usagestartdate"))
            service_id = get_cell(raw_row, field_map, "lineitem/productcode")
            if not service_id:
                raise ValueError("Missing 'lineItem/ProductCode'")

            cost = parse_decimal(get_cell(raw_row, field_map, "lineitem/unblendedcost"), "lineItem/UnblendedCost")
            usage_raw = get_cell(raw_row, field_map, "lineitem/usageamount", "0")
            usage_qty = parse_decimal(usage_raw, "lineItem/UsageAmount", quantum=QTY_QUANTUM)

            account_id = get_cell(raw_row, field_map, "lineitem/usageaccountid", "aws-unknown")
            resource_id = get_cell(raw_row, field_map, "lineitem/resourceid", f"{service_id}-resource")
            usage_type = get_cell(raw_row, field_map, "lineitem/usagetype", "StandardUsage")
            unit = get_cell(raw_row, field_map, "pricing/unit", "Units")
            currency = get_cell(raw_row, field_map, "pricing/currency", "USD").upper() or "USD"
            service_name = get_cell(raw_row, field_map, "product/servicename", service_id)

            return (
                ParsedBillingRecord(
                    row_number=row_number,
                    billing_date=billing_date,
                    cloud_provider="AWS",
                    account_id=account_id,
                    service_id=service_id,
                    service_name=service_name,
                    resource_id=resource_id,
                    usage_type=usage_type,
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
                    field="aws_cur_row",
                    error=str(exc),
                    raw_data={k: str(v) for k, v in raw_row.items() if k is not None},
                ),
            )

    def parse(self, stream: TextIO) -> IngestionReport:
        """Parses AWS CUR stream into normalized ParsedBillingRecord items."""
        return parse_native_csv_stream(stream, AWS_CUR_SIGNATURE_COLUMNS, self._map_row)
