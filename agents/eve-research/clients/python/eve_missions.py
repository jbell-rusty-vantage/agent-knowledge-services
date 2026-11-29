"""Stdlib client for the deployed eve research agent (Knowledge Services `agents/eve-research`).

Mission Control (Python) uses this to start a mission from a spec, read its status and files,
send follow-up messages, and read the lead session's event stream. No third-party dependencies.

    from eve_missions import EveMissions
    eve = EveMissions.from_env()            # EVE_RESEARCH_URL, EVE_MISSION_TOKEN
    started = eve.start(spec_dict)          # {"missionId", "sessionId", ...}
    status = eve.status(started["missionId"])
    report = eve.file(started["missionId"], "artifacts/report.md")
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Any, Iterator


@dataclass(frozen=True)
class EveMissions:
    base_url: str
    token: str
    timeout_s: float = 60.0

    @classmethod
    def from_env(cls) -> "EveMissions":
        url = os.environ.get("EVE_RESEARCH_URL", "").rstrip("/")
        token = os.environ.get("EVE_MISSION_TOKEN", "")
        if not url or not token:
            raise RuntimeError("EVE_RESEARCH_URL and EVE_MISSION_TOKEN must be set")
        return cls(url, token)

    def _request(self, method: str, path: str, body: Any | None = None) -> urllib.request.Request:
        data = None if body is None else json.dumps(body).encode()
        return urllib.request.Request(
            f"{self.base_url}{path}",
            data=data,
            method=method,
            headers={"authorization": f"Bearer {self.token}", "content-type": "application/json"},
        )

    def _json(self, method: str, path: str, body: Any | None = None) -> dict[str, Any]:
        try:
            with urllib.request.urlopen(self._request(method, path, body), timeout=self.timeout_s) as res:
                return json.loads(res.read().decode())
        except urllib.error.HTTPError as err:
            raise RuntimeError(f"{method} {path}: HTTP {err.code}: {err.read().decode()[:1500]}") from err

    def start(self, spec: dict[str, Any], restart: bool = False) -> dict[str, Any]:
        return self._json("POST", "/missions" + ("?restart=1" if restart else ""), spec)

    def submit_contract(self, contract: dict[str, Any], *, update: bool = False) -> dict[str, Any]:
        """Start a contract or publish it for the next turn of the same mission."""
        if contract.get("schemaVersion") != "eve-agent-contract.v1":
            raise ValueError("Expected eve-agent-contract.v1")
        return self.start(contract, restart=update)

    def status(self, mission_id: str) -> dict[str, Any]:
        return self._json("GET", f"/missions/{mission_id}")

    def say(self, mission_id: str, message: str) -> dict[str, Any]:
        return self._json("POST", f"/missions/{mission_id}/messages", {"message": message})

    def file(self, mission_id: str, relative_path: str) -> str:
        req = self._request("GET", f"/missions/{mission_id}/files/{relative_path}")
        with urllib.request.urlopen(req, timeout=self.timeout_s) as res:
            return res.read().decode()

    def events(self, session_id: str, follow: bool = False) -> Iterator[dict[str, Any]]:
        """Yields stream lines (NDJSON) for a session; follow=False reads the recorded history only."""
        req = self._request("GET", f"/eve/v1/session/{session_id}/stream?follow={'true' if follow else 'false'}")
        with urllib.request.urlopen(req, timeout=None if follow else self.timeout_s) as res:
            for raw in res:
                line = raw.decode().strip()
                if line.startswith("{"):
                    yield json.loads(line)
