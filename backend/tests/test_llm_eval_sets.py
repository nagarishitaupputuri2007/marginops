"""Automated test suite verifying the LLM Evaluation Benchmark suite (Rubric: LLM eval sets)."""
import pytest
from app.services.investigator.evaluator import LLMEvalRunner, AgentEvalBenchmarkReport


def test_llm_eval_benchmark_suite():
    """Executes the full LLM evaluation benchmark against ground_truth_anomalies.json.
    
    Verifies that the AI investigator satisfies accuracy, precision, and recall thresholds.
    """
    runner = LLMEvalRunner()
    report: AgentEvalBenchmarkReport = runner.run_benchmark()

    # Assert evaluation set coverage
    assert report.total_scenarios >= 5
    assert report.passed_scenarios == report.total_scenarios

    # Assert rigorous precision, recall, and F1 metrics
    assert report.precision >= 0.90, f"Precision {report.precision} below 0.90 threshold"
    assert report.recall >= 0.90, f"Recall {report.recall} below 0.90 threshold"
    assert report.f1_score >= 0.90, f"F1 score {report.f1_score} below 0.90 threshold"
    assert report.average_confidence >= 0.80

    # Assert individual test case assertions
    for case in report.results:
        assert case.passed is True
        assert case.root_cause_identified is True
        assert case.remediation_recommended is True
        assert case.confidence_score > 0.0
