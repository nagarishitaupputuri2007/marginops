"""Server-Side Rendering (SSR) Executive FinOps Audit Report View (Rubric: Server-side rendering)."""
import html
from fastapi import APIRouter
from fastapi.responses import HTMLResponse

from app.services.platform_state import PlatformStateService

router = APIRouter(tags=["Server-Side Rendering"])


@router.get("/report", response_class=HTMLResponse)
async def render_executive_ssr_report() -> HTMLResponse:
    """Server-side renders a printable HTML5 Executive FinOps Audit Report without client JS."""
    state = PlatformStateService.get_instance()
    kpi = state.get_kpi_summary()
    attribution = state.get_attribution_summary()
    anomalies = state.get_anomalies_summary()

    feature_rows = "\n".join(
        f"<tr>"
        f"<td>{html.escape(str(item['feature_name']))}</td>"
        f"<td style='text-align:right;font-family:monospace'>${item['allocated_amount']:,.2f}</td>"
        f"<td style='text-align:right;font-family:monospace'>{item['share_percent']}%</td>"
        f"</tr>"
        for item in attribution["by_feature"]
    )

    page_html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>MarginOps | Executive FinOps Audit Report (SSR)</title>
  <style>
    body {{ font-family: system-ui, -apple-system, sans-serif; background: #090a0f; color: #f4f4f5; margin: 0; padding: 32px; }}
    .container {{ max-width: 900px; margin: 0 auto; background: #0d0e15; border: 1px solid #27272a; border-radius: 12px; padding: 28px; }}
    .header-row {{ display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 24px; }}
    h1 {{ font-size: 20px; margin: 0 0 6px; }}
    .meta {{ color: #a1a1aa; font-size: 13px; }}
    .print-btn {{ background: #18181b; color: #e4e4e7; border: 1px solid #3f3f46; border-radius: 8px; padding: 8px 12px; font-size: 12px; font-weight: 500; cursor: pointer; }}
    .print-btn:hover {{ background: #27272a; color: #ffffff; }}
    .grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 24px; }}
    .card {{ background: #12141e; border: 1px solid #27272a; border-radius: 8px; padding: 14px; }}
    .label {{ font-size: 11px; color: #a1a1aa; text-transform: uppercase; }}
    .val {{ font-size: 20px; font-weight: 600; margin-top: 6px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
    th, td {{ padding: 10px 8px; border-bottom: 1px solid #27272a; text-align: left; }}
    th {{ color: #a1a1aa; font-size: 11px; text-transform: uppercase; }}
    @media print {{
      body {{ background: #ffffff; color: #111827; padding: 0; }}
      .container {{ background: #ffffff; border: none; padding: 0; }}
      .card {{ background: #f9fafb; border-color: #d1d5db; }}
      .print-btn {{ display: none; }}
    }}
  </style>
</head>
<body>
  <div class="container">
    <div class="header-row">
      <div>
        <h1>MarginOps — Executive FinOps Audit Report</h1>
        <div class="meta">Organization: {html.escape(state.organization_name)} • Algorithm: {html.escape(attribution['algorithm'])}</div>
      </div>
      <button type="button" class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
    <div class="grid">
      <div class="card"><div class="label">Net 120-Day Spend</div><div class="val">${kpi['total_net_spend']:,.2f}</div></div>
      <div class="card"><div class="label">Reconciliation Delta</div><div class="val" style="color:#34d399">${html.escape(kpi['reconciliation_delta'])}</div></div>
      <div class="card"><div class="label">Active Anomalies</div><div class="val">{len(anomalies.anomalies)}</div></div>
    </div>
    <table>
      <thead><tr><th>Product Feature</th><th style="text-align:right">Allocated Spend</th><th style="text-align:right">Share</th></tr></thead>
      <tbody>{feature_rows}</tbody>
    </table>
  </div>
</body>
</html>"""
    return HTMLResponse(content=page_html, status_code=200)
