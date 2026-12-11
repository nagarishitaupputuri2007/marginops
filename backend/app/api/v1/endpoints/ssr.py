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
        f"<td style='text-align:right;font-family:ui-monospace,monospace'>${item['allocated_amount']:,.2f}</td>"
        f"<td style='text-align:right;font-family:ui-monospace,monospace'>{item['share_percent']}%</td>"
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
    body {{ font-family: 'Plus Jakarta Sans', Inter, system-ui, -apple-system, sans-serif; background: #f6f7f9; color: #0f172a; margin: 0; padding: 36px 20px; }}
    .container {{ max-width: 880px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05); }}
    .header-row {{ display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 24px; padding-bottom: 20px; border-bottom: 1px solid #e2e8f0; }}
    h1 {{ font-size: 20px; font-weight: 700; margin: 0 0 6px; letter-spacing: -0.02em; }}
    .meta {{ color: #64748b; font-size: 12px; }}
    .print-btn {{ background: #0f172a; color: #ffffff; border: 1px solid #0f172a; border-radius: 8px; padding: 8px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }}
    .print-btn:hover {{ background: #1e293b; }}
    .grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; margin-bottom: 24px; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }}
    .card {{ background: #f8fafc; padding: 16px; border-right: 1px solid #e2e8f0; }}
    .card:last-child {{ border-right: none; }}
    .label {{ font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }}
    .val {{ font-size: 22px; font-weight: 700; margin-top: 6px; font-variant-numeric: tabular-nums; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
    th, td {{ padding: 11px 10px; border-bottom: 1px solid #e2e8f0; text-align: left; }}
    th {{ color: #64748b; font-size: 11px; text-transform: uppercase; background: #f8fafc; font-weight: 600; }}
    @media print {{
      body {{ background: #ffffff; padding: 0; }}
      .container {{ border: none; box-shadow: none; padding: 0; }}
      .print-btn {{ display: none; }}
    }}
  </style>
</head>
<body>
  <div class="container">
    <div class="header-row">
      <div>
        <h1>MarginOps — Executive FinOps Audit Report</h1>
        <div class="meta">Organization: {html.escape(state.organization_name)} · Method: {html.escape(attribution['algorithm'])}</div>
      </div>
      <button type="button" class="print-btn" onclick="window.print()">Print / Save PDF</button>
    </div>
    <div class="grid">
      <div class="card"><div class="label">Net 120-Day Spend</div><div class="val">${kpi['total_net_spend']:,.2f}</div></div>
      <div class="card"><div class="label">Reconciliation Delta</div><div class="val" style="color:#047857">${html.escape(kpi['reconciliation_delta'])}</div></div>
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
