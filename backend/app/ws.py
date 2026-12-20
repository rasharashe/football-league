import json
from typing import Any, Dict, Optional, Set
from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self.active_connections: Set[WebSocket] = set()
        self.connection_clients: Dict[WebSocket, str] = {}
        self.admin_connections: Set[WebSocket] = set()

    def get_online_stats(self) -> Dict[str, int]:
        unique_clients = set(self.connection_clients.values())
        return {
            "online_users": len(unique_clients),
            "active_connections": len(self.active_connections),
        }

    async def connect(
        self,
        websocket: WebSocket,
        client_id: Optional[str] = None,
        is_admin: bool = False,
    ) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)
        cleaned_id = (client_id or "").strip()[:100]
        self.connection_clients[websocket] = cleaned_id or f"ws:{id(websocket)}"
        if is_admin:
            self.admin_connections.add(websocket)
        await self.broadcast_online_stats()

    async def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)
        self.connection_clients.pop(websocket, None)
        self.admin_connections.discard(websocket)
        await self.broadcast_online_stats()

    async def broadcast_online_stats(self) -> None:
        """Send live viewer counts strictly to authenticated admin WebSocket connections."""
        if not self.admin_connections:
            return
        payload = json.dumps({"type": "online_users", **self.get_online_stats()})
        dead: Set[WebSocket] = set()
        for connection in list(self.admin_connections):
            try:
                await connection.send_text(payload)
            except Exception:
                dead.add(connection)
        for conn in dead:
            self.active_connections.discard(conn)
            self.connection_clients.pop(conn, None)
            self.admin_connections.discard(conn)

    async def broadcast(self, message: Dict[str, Any]) -> None:
        if not self.active_connections:
            return
        payload = json.dumps(message, default=str)
        dead: Set[WebSocket] = set()
        for connection in list(self.active_connections):
            try:
                await connection.send_text(payload)
            except Exception:
                dead.add(connection)
        if dead:
            for conn in dead:
                self.active_connections.discard(conn)
                self.connection_clients.pop(conn, None)
                self.admin_connections.discard(conn)
            await self.broadcast_online_stats()


manager = ConnectionManager()
