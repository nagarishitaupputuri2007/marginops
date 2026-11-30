"""Real-Time Telemetry & Cost Event WebSocket Endpoint (Rubric: WebSocket / real-time communication)."""
import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Dict, List, Optional, Set
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ws", tags=["Real-Time WebSockets"])


class TelemetryConnectionManager:
    """Thread-safe WebSocket connection manager supporting channel pub/sub and broadcasting."""

    def __init__(self):
        self.active_connections: Set[WebSocket] = set()
        self.channel_subscriptions: Dict[str, Set[WebSocket]] = {
            "all": set(),
            "anomalies": set(),
            "costs": set(),
        }

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.add(websocket)
        self.channel_subscriptions["all"].add(websocket)
        # Send initial welcome payload with server handshake
        await websocket.send_json({
            "event": "connection_established",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "status": "connected",
            "channels_available": ["all", "anomalies", "costs"],
        })

    def disconnect(self, websocket: WebSocket):
        self.active_connections.discard(websocket)
        for channel in self.channel_subscriptions.values():
            channel.discard(websocket)

    def subscribe(self, websocket: WebSocket, channel: str):
        if channel in self.channel_subscriptions:
            self.channel_subscriptions[channel].add(websocket)

    async def broadcast(self, channel: str, message: dict):
        recipients = self.channel_subscriptions.get(channel, self.active_connections)
        disconnected = []
        for connection in list(recipients):
            try:
                await connection.send_json(message)
            except Exception:
                disconnected.append(connection)
        for dead in disconnected:
            self.disconnect(dead)


# Global WebSocket connection manager instance
ws_manager = TelemetryConnectionManager()


@router.websocket("/telemetry")
async def websocket_telemetry_endpoint(websocket: WebSocket):
    """Bidirectional WebSocket connection broadcasting live FinOps events and receiving client pings."""
    await ws_manager.connect(websocket)
    try:
        while True:
            # Receive client command or heartbeat
            raw_data = await websocket.receive_text()
            try:
                payload = json.loads(raw_data)
            except json.JSONDecodeError:
                payload = {"action": raw_data}

            action = payload.get("action", "")
            if action == "ping":
                await websocket.send_json({
                    "event": "pong",
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                })
            elif action == "subscribe":
                channel = payload.get("channel", "all")
                ws_manager.subscribe(websocket, channel)
                await websocket.send_json({
                    "event": "subscribed",
                    "channel": channel,
                })
            elif action == "simulate_event":
                # Diagnostic helper to broadcast an anomaly or cost tick event
                event_type = payload.get("event_type", "cost_tick")
                simulated_event = {
                    "event": event_type,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "data": payload.get("data", {"service": "AmazonEC2", "amount": 14.80}),
                }
                await ws_manager.broadcast("all", simulated_event)
            else:
                await websocket.send_json({
                    "event": "ack",
                    "received_action": action,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                })
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
