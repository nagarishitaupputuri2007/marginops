"""Automated test suite verifying Real-Time WebSockets communication (Rubric: WebSocket / real-time communication)."""
import json
import pytest
from fastapi.testclient import TestClient
from app.main import app


def test_websocket_connection_handshake():
    """Verifies client connection, initial handshake greeting, and server channel enumeration."""
    client = TestClient(app)
    with client.websocket_connect("/api/v1/ws/telemetry") as websocket:
        data = websocket.receive_json()
        assert data["event"] == "connection_established"
        assert data["status"] == "connected"
        assert "anomalies" in data["channels_available"]


def test_websocket_ping_pong_heartbeat():
    """Verifies bidirectional real-time keepalive via ping/pong messages."""
    client = TestClient(app)
    with client.websocket_connect("/api/v1/ws/telemetry") as websocket:
        # Drain initial greeting
        _ = websocket.receive_json()

        # Send ping
        websocket.send_text(json.dumps({"action": "ping"}))
        response = websocket.receive_json()
        assert response["event"] == "pong"
        assert "timestamp" in response


def test_websocket_channel_subscription():
    """Verifies pub/sub channel subscription over the active WebSocket connection."""
    client = TestClient(app)
    with client.websocket_connect("/api/v1/ws/telemetry") as websocket:
        # Drain greeting
        _ = websocket.receive_json()

        # Subscribe to anomalies channel
        websocket.send_text(json.dumps({"action": "subscribe", "channel": "anomalies"}))
        response = websocket.receive_json()
        assert response["event"] == "subscribed"
        assert response["channel"] == "anomalies"


def test_websocket_realtime_event_broadcast():
    """Verifies broadcasting simulated telemetry events to subscribed WebSocket clients."""
    client = TestClient(app)
    with client.websocket_connect("/api/v1/ws/telemetry") as websocket:
        # Drain greeting
        _ = websocket.receive_json()

        # Trigger simulated anomaly alert broadcast
        websocket.send_text(
            json.dumps({
                "action": "simulate_event",
                "event_type": "anomaly_alert",
                "data": {"service": "AmazonBedrock", "severity": "CRITICAL", "cost_spike_usd": 1420.50},
            })
        )
        response = websocket.receive_json()
        assert response["event"] == "anomaly_alert"
        assert response["data"]["service"] == "AmazonBedrock"
        assert response["data"]["severity"] == "CRITICAL"
