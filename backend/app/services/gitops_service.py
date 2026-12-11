"""GitOps Remediation PR Dispatcher generating Terraform/Policy patches and GitHub Pull Requests."""
import base64
import logging
from typing import Any, Dict
import httpx

from app.core.config import settings
from app.services.investigator import InvestigationReport

logger = logging.getLogger(__name__)


class GitOpsRemediationService:
    """Generates deterministic IaC patches from AI investigations and dispatches GitHub PRs."""

    @staticmethod
    def build_remediation_patch(report: InvestigationReport) -> Dict[str, str]:
        short_id = str(report.id)[:8]
        branch = f"finops/remediate-{report.anomaly_type}-{short_id}"

        if report.anomaly_type == "compute_spike":
            file_path = f"infra/remediations/asg_cap_{short_id}.tf"
            patch_content = (
                f"# MarginOps Automated Remediation ({report.id})\n"
                f"# Target: {report.anomaly_title}\n"
                'resource "aws_autoscaling_group" "data_pipeline_worker" {\n'
                '  name             = "data-pipeline-worker-asg"\n'
                "  min_size         = 2\n"
                "  max_size         = 8\n"
                "  desired_capacity = 3\n"
                "}\n"
            )
        elif report.anomaly_type == "storage_leak":
            file_path = f"infra/remediations/s3_lifecycle_{short_id}.tf"
            patch_content = (
                f"# MarginOps Automated Remediation ({report.id})\n"
                f"# Target: {report.anomaly_title}\n"
                'resource "aws_s3_bucket_lifecycle_configuration" "telemetry_exp" {\n'
                '  bucket = "marginops-prod-raw-telemetry"\n'
                "  rule {\n"
                '    id     = "expire-raw-telemetry-30d"\n'
                '    status = "Enabled"\n'
                "    expiration { days = 30 }\n"
                "  }\n"
                "}\n"
            )
        elif report.anomaly_type == "ai_token_surge":
            file_path = f"config/guardrails/agent_policy_{short_id}.json"
            patch_content = (
                "{\n"
                f'  "investigation_id": "{report.id}",\n'
                '  "max_reasoning_steps": 4,\n'
                '  "prompt_caching_enabled": true,\n'
                '  "daily_token_budget_usd": 120.0\n'
                "}\n"
            )
        else:
            file_path = f"infra/remediations/rds_decommission_{short_id}.tf"
            patch_content = (
                f"# MarginOps Automated Remediation ({report.id})\n"
                f"# Target: {report.anomaly_title}\n"
                "# Remove orphaned staging replica identified by MarginOps AI Investigator\n"
                'locals {\n'
                '  decommission_target = "db-marginops-staging-replica-orphaned"\n'
                "}\n"
            )

        savings = next(
            (float(o.estimated_monthly_savings_usd) for o in report.options if o.is_recommended),
            0.0,
        )
        pr_title = f"[MarginOps FinOps] Remediate {report.anomaly_title}"
        pr_body = (
            f"### Automated FinOps Remediation\n"
            f"- **Investigation ID:** `{report.id}`\n"
            f"- **Anomaly Type:** `{report.anomaly_type}`\n"
            f"- **Primary Root Cause:** {report.primary_root_cause}\n"
            f"- **Estimated Monthly Savings:** `${savings:.2f}/mo`\n"
            f"- **Governance Seal:** `{report.approval_card.audit_hash if report.approval_card else 'pending'}`\n"
        )
        return {
            "branch": branch,
            "file_path": file_path,
            "patch_content": patch_content,
            "pr_title": pr_title,
            "pr_body": pr_body,
        }

    @classmethod
    async def dispatch_pull_request(cls, report: InvestigationReport) -> Dict[str, Any]:
        patch = cls.build_remediation_patch(report)
        token = (settings.GITHUB_TOKEN or "").strip()
        repo = (settings.GITHUB_REMEDIATION_REPO or "").strip()

        if not token or not repo:
            return {
                "mode": "dry_run",
                "repository": repo or "org/infrastructure-live (unconfigured)",
                "branch": patch["branch"],
                "file_path": patch["file_path"],
                "pr_title": patch["pr_title"],
                "patch_content": patch["patch_content"],
                "pr_url": None,
                "message": "GitHub token/repo not configured; generated verifiable IaC remediation diff.",
            }

        headers = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        }
        base_api = f"https://api.github.com/repos/{repo}"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                ref_res = await client.get(
                    f"{base_api}/git/ref/heads/{settings.GITHUB_DEFAULT_BRANCH}",
                    headers=headers,
                )
                ref_res.raise_for_status()
                base_sha = ref_res.json()["object"]["sha"]

                await client.post(
                    f"{base_api}/git/refs",
                    headers=headers,
                    json={"ref": f"refs/heads/{patch['branch']}", "sha": base_sha},
                )

                encoded = base64.b64encode(patch["patch_content"].encode("utf-8")).decode("ascii")
                await client.put(
                    f"{base_api}/contents/{patch['file_path']}",
                    headers=headers,
                    json={
                        "message": patch["pr_title"],
                        "content": encoded,
                        "branch": patch["branch"],
                    },
                )

                pr_res = await client.post(
                    f"{base_api}/pulls",
                    headers=headers,
                    json={
                        "title": patch["pr_title"],
                        "head": patch["branch"],
                        "base": settings.GITHUB_DEFAULT_BRANCH,
                        "body": patch["pr_body"],
                    },
                )
                pr_res.raise_for_status()
                pr_data = pr_res.json()
                return {
                    "mode": "live_github_pr",
                    "repository": repo,
                    "branch": patch["branch"],
                    "file_path": patch["file_path"],
                    "pr_title": patch["pr_title"],
                    "patch_content": patch["patch_content"],
                    "pr_url": pr_data.get("html_url"),
                    "pr_number": pr_data.get("number"),
                    "message": f"Opened GitHub PR #{pr_data.get('number')}",
                }
        except Exception as exc:
            logger.warning("GitHub PR dispatch failed (%s); returning patch preview", exc)
            return {
                "mode": "dry_run_fallback",
                "repository": repo,
                "branch": patch["branch"],
                "file_path": patch["file_path"],
                "pr_title": patch["pr_title"],
                "patch_content": patch["patch_content"],
                "pr_url": None,
                "message": f"GitHub API fallback ({exc}); remediation patch ready for manual apply.",
            }
