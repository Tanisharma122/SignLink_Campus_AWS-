"""
SignLink Campus — AWS Lambda Handler (Free Tier Serverless API)
Pairs with infrastructure/template.yaml to expose:
- GET  /api/health
- GET  /api/aws/status
- GET  /api/sessions
- POST /api/sessions
- POST /api/export
- POST /api/tts
"""

from __future__ import annotations

import base64
import json
import os

from aws_cloud import AWSCloudBridge

os.environ.setdefault("SIGNLINK_ENABLE_POLLY", "true")
bridge = AWSCloudBridge()


def _json_response(status: int, payload: dict) -> dict:
    return {
        "statusCode": status,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
        "body": json.dumps(payload, ensure_ascii=False),
    }


def handler(event, context):
    method = event.get("requestContext", {}).get("http", {}).get("method", "GET")
    path = event.get("rawPath", "/")

    if method == "OPTIONS":
        return _json_response(200, {"ok": True})

    body = {}
    raw_body = event.get("body")
    if raw_body:
        if event.get("isBase64Encoded"):
            raw_body = base64.b64decode(raw_body).decode("utf-8")
        body = json.loads(raw_body)

    if path == "/api/health":
        return _json_response(200, {"ok": True, "runtime": "aws-lambda", "app": "SignLink Campus"})

    if path == "/api/aws/status":
        return _json_response(200, bridge.get_status())

    if path == "/api/sessions" and method == "GET":
        return _json_response(200, {"ok": True, "sessions": bridge.list_sessions()})

    if path == "/api/sessions" and method == "POST":
        return _json_response(200, {"ok": True, "session": bridge.save_session(body)})

    if path == "/api/export" and method == "POST":
        return _json_response(200, {"ok": True, "export": bridge.export_transcript(body)})

    if path == "/api/tts" and method == "POST":
        res = bridge.synthesize_speech(body.get("text", ""), body.get("lang", "en"))
        return {
            "statusCode": 200,
            "isBase64Encoded": True,
            "headers": {
                "Content-Type": "audio/mpeg",
                "Access-Control-Allow-Origin": "*",
                "X-TTS-Engine": str(res["engine"]),
            },
            "body": base64.b64encode(res["audio"]).decode("ascii"),
        }

    return _json_response(404, {"ok": False, "error": f"Route not found: {method} {path}"})
