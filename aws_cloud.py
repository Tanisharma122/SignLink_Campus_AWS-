"""
SignLink Campus — AWS Free Tier Integration Layer
Uses Amazon Polly (bilingual EN/HI speech), Amazon DynamoDB (campus session logs),
and Amazon S3 (transcript archival) via boto3 when AWS credentials/resources are set.
Gracefully falls back to local JSON persistence and gTTS when running locally/offline.
"""

from __future__ import annotations

import io
import json
import os
import time
import uuid
from typing import Dict, List, Optional

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, "data")
LOCAL_SESSIONS_FILE = os.path.join(DATA_DIR, "sessions.json")


class AWSCloudBridge:
    def __init__(self) -> None:
        self.region = os.getenv("AWS_REGION", os.getenv("AWS_DEFAULT_REGION", "ap-south-1"))
        self.dynamo_table = os.getenv("SIGNLINK_DYNAMODB_TABLE", "").strip()
        self.s3_bucket = os.getenv("SIGNLINK_S3_BUCKET", "").strip()
        self.enable_polly = os.getenv("SIGNLINK_ENABLE_POLLY", "false").lower() == "true"

        self._boto_available = False
        self._has_credentials = False
        self._session = None

        try:
            import boto3  # noqa: F401

            self._boto_available = True
            self._session = boto3.Session(region_name=self.region)
            creds = self._session.get_credentials()
            self._has_credentials = creds is not None
        except Exception:
            self._boto_available = False
            self._has_credentials = False

        os.makedirs(DATA_DIR, exist_ok=True)
        if not os.path.exists(LOCAL_SESSIONS_FILE):
            with open(LOCAL_SESSIONS_FILE, "w", encoding="utf-8") as f:
                json.dump([], f)

    def get_status(self) -> Dict[str, object]:
        live_aws = self._boto_available and self._has_credentials
        return {
            "region": self.region,
            "boto3_installed": self._boto_available,
            "credentials_detected": self._has_credentials,
            "services": {
                "polly": {
                    "configured": bool(live_aws and self.enable_polly),
                    "mode": "AWS Polly Neural/Standard" if (live_aws and self.enable_polly) else "gTTS / Web Speech Fallback",
                    "free_tier": "5M chars/mo (Standard, 12 months)",
                },
                "dynamodb": {
                    "configured": bool(live_aws and self.dynamo_table),
                    "table": self.dynamo_table or "Not set (local JSON active)",
                    "mode": "AWS DynamoDB" if (live_aws and self.dynamo_table) else "Local JSON Store",
                    "free_tier": "25 GB storage + 200M req/mo (Always Free)",
                },
                "s3": {
                    "configured": bool(live_aws and self.s3_bucket),
                    "bucket": self.s3_bucket or "Not set (direct download active)",
                    "mode": "AWS S3" if (live_aws and self.s3_bucket) else "Browser Download Fallback",
                    "free_tier": "5 GB storage (12 months)",
                },
                "hosting": {
                    "configured": False,
                    "mode": "S3 + CloudFront / Amplify Ready",
                    "free_tier": "1 TB CloudFront transfer/mo (Always Free)",
                },
            },
            "architecture_note": (
                "Connected to AWS Free Tier services."
                if (live_aws and (self.dynamo_table or self.s3_bucket or self.enable_polly))
                else "Running in Free-Tier-Ready Local Fallback mode. Set AWS env vars (see .env.example) to activate live DynamoDB/S3/Polly."
            ),
        }

    def synthesize_speech(self, text: str, lang: str = "en") -> Dict[str, object]:
        """Generate MP3 audio bytes using Amazon Polly (if enabled) or gTTS fallback."""
        clean_text = (text or "").strip()
        if not clean_text:
            raise ValueError("Empty text provided for speech synthesis.")

        # 1. Try Amazon Polly when enabled and authenticated
        if self._boto_available and self._has_credentials and self.enable_polly and self._session:
            try:
                polly = self._session.client("polly", region_name=self.region)
                voice_id = "Aditi" if lang == "hi" else "Kajal"
                engine = "neural" if lang == "en" else "standard"
                resp = polly.synthesize_speech(
                    Text=clean_text,
                    OutputFormat="mp3",
                    VoiceId=voice_id,
                    Engine=engine,
                    LanguageCode="hi-IN" if lang == "hi" else "en-IN",
                )
                audio = resp["AudioStream"].read()
                return {"audio": audio, "engine": f"Amazon Polly ({voice_id})", "mime": "audio/mpeg"}
            except Exception as exc:
                print(f"[AWS Polly fallback] {exc}")

        # 2. Fallback to gTTS
        try:
            from gtts import gTTS

            buf = io.BytesIO()
            tts = gTTS(text=clean_text, lang="hi" if lang == "hi" else "en", slow=False)
            tts.write_to_fp(buf)
            buf.seek(0)
            return {"audio": buf.read(), "engine": "gTTS", "mime": "audio/mpeg"}
        except Exception as exc:
            raise RuntimeError(f"TTS unavailable (use browser Web Speech API): {exc}") from exc

    def save_session(self, payload: Dict[str, object]) -> Dict[str, object]:
        """Persist a campus conversation session to DynamoDB (or local JSON fallback)."""
        session_id = str(payload.get("session_id") or f"slc-{uuid.uuid4().hex[:10]}")
        record = {
            "session_id": session_id,
            "campus_zone": str(payload.get("campus_zone", "General Campus")),
            "student_name": str(payload.get("student_name", "Student")),
            "role": str(payload.get("role", "Two-Way Bridge")),
            "messages": payload.get("messages", []),
            "message_count": len(payload.get("messages", []) or []),
            "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "storage": "local",
        }

        if self._boto_available and self._has_credentials and self.dynamo_table and self._session:
            try:
                ddb = self._session.resource("dynamodb", region_name=self.region)
                table = ddb.Table(self.dynamo_table)
                ddb_item = dict(record)
                ddb_item["storage"] = "dynamodb"
                ddb_item["messages_json"] = json.dumps(record["messages"], ensure_ascii=False)
                ddb_item.pop("messages", None)
                table.put_item(Item=ddb_item)
                record["storage"] = f"dynamodb:{self.dynamo_table}"
                return record
            except Exception as exc:
                print(f"[DynamoDB fallback] {exc}")

        sessions = self._read_local_sessions()
        sessions.insert(0, record)
        sessions = sessions[:50]
        with open(LOCAL_SESSIONS_FILE, "w", encoding="utf-8") as f:
            json.dump(sessions, f, ensure_ascii=False, indent=2)
        return record

    def list_sessions(self) -> List[Dict[str, object]]:
        if self._boto_available and self._has_credentials and self.dynamo_table and self._session:
            try:
                ddb = self._session.resource("dynamodb", region_name=self.region)
                table = ddb.Table(self.dynamo_table)
                resp = table.scan(Limit=25)
                items = resp.get("Items", [])
                parsed = []
                for item in items:
                    row = dict(item)
                    if "messages_json" in row:
                        row["messages"] = json.loads(row.pop("messages_json"))
                    parsed.append(row)
                parsed.sort(key=lambda x: x.get("created_at", ""), reverse=True)
                return parsed
            except Exception as exc:
                print(f"[DynamoDB scan fallback] {exc}")

        return self._read_local_sessions()

    def export_transcript(self, payload: Dict[str, object]) -> Dict[str, object]:
        """Upload transcript JSON to S3 if configured, else return signed local export."""
        export_id = f"transcript-{int(time.time())}-{uuid.uuid4().hex[:6]}.json"
        body_str = json.dumps(payload, ensure_ascii=False, indent=2)

        if self._boto_available and self._has_credentials and self.s3_bucket and self._session:
            try:
                s3 = self._session.client("s3", region_name=self.region)
                key = f"transcripts/{export_id}"
                s3.put_object(
                    Bucket=self.s3_bucket,
                    Key=key,
                    Body=body_str.encode("utf-8"),
                    ContentType="application/json; charset=utf-8",
                )
                url = s3.generate_presigned_url(
                    "get_object",
                    Params={"Bucket": self.s3_bucket, "Key": key},
                    ExpiresIn=3600,
                )
                return {"storage": f"s3://{self.s3_bucket}/{key}", "url": url, "filename": export_id}
            except Exception as exc:
                print(f"[S3 upload fallback] {exc}")

        local_path = os.path.join(DATA_DIR, export_id)
        with open(local_path, "w", encoding="utf-8") as f:
            f.write(body_str)
        return {"storage": "local", "url": None, "filename": export_id, "payload": payload}

    def _read_local_sessions(self) -> List[Dict[str, object]]:
        try:
            with open(LOCAL_SESSIONS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, list) else []
        except Exception:
            return []
