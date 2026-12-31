"""
SignLink Campus — Unified FastAPI Server
AWS ShipIt Challenge Edition (Techfest, IIT Bombay)

Serves on a single port (http://localhost:8000):
- /                  : Warm editorial Three.js + GSAP ScrollTrigger Landing Page
- /studio            : Centralized Live Detection + 3D Avatar Two-Way Campus Studio
- /video_feed        : Live MJPEG stream with MediaPipe Hands + PyTorch BiLSTM
- /api/health        : Backend & model discovery probe
- /api/status        : Live detection telemetry (probabilities, buffer fill, FPS, sentence)
- /api/camera/start  : Start webcam capture
- /api/camera/stop   : Release webcam capture
- /api/sentence/*    : Add / undo / clear / customize student name
- /api/tts           : Bilingual speech synthesis (Amazon Polly -> gTTS fallback)
- /api/aws/status    : Live AWS Free Tier service configuration status
- /api/sessions      : DynamoDB (or local JSON) campus conversation logs
- /api/export        : S3 (or local) transcript export
"""

from __future__ import annotations

import os
from typing import Dict, Optional

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from aws_cloud import AWSCloudBridge
from sign_detector import SIGN_METADATA, SignLanguageDetector

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
MODEL_PATH = os.path.join(BASE_DIR, "models", "sign_language_lstm.pth")
LABELS_PATH = os.path.join(BASE_DIR, "models", "labels.pkl")

app = FastAPI(
    title="SignLink Campus API",
    description="Two-way AI sign language communication platform for college campuses (AWS ShipIt Challenge).",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

detector = SignLanguageDetector(MODEL_PATH, LABELS_PATH)
cloud = AWSCloudBridge()


@app.on_event("startup")
def warmup_detector() -> None:
    """Pre-warm MediaPipe + PyTorch BiLSTM in background so Start Camera is instant."""
    import threading

    threading.Thread(target=detector.ensure_loaded, daemon=True).start()


class AddWordRequest(BaseModel):
    cls_name: Optional[str] = None
    confidence: Optional[float] = None


class ConfigRequest(BaseModel):
    student_name: Optional[str] = None
    threshold: Optional[float] = None


class TTSRequest(BaseModel):
    text: str
    lang: str = "en"


class SessionRequest(BaseModel):
    session_id: Optional[str] = None
    campus_zone: str = "Lecture Hall"
    student_name: str = "Tanisha"
    role: str = "Two-Way Bridge"
    messages: list = []


class LandmarksRequest(BaseModel):
    landmarks: list = []
    frames: list = []
    hand_present: bool = True


@app.get("/api/health")
def health() -> Dict[str, object]:
    return {
        "ok": True,
        "app": "SignLink Campus",
        "version": "2.0.0",
        "model_exists": os.path.exists(MODEL_PATH),
        "labels_exists": os.path.exists(LABELS_PATH),
        "classes": detector.classes,
        "signs": SIGN_METADATA,
    }


@app.get("/api/status")
def status() -> Dict[str, object]:
    return detector.get_status()


@app.post("/api/camera/start")
def start_camera() -> Dict[str, object]:
    ok = detector.start_camera()
    if not ok:
        return {"ok": False, "error": detector.camera_error or detector.load_error or "Unable to start camera"}
    return {"ok": True, "status": detector.get_status()}


@app.post("/api/camera/stop")
def stop_camera() -> Dict[str, object]:
    detector.stop_camera()
    return {"ok": True, "status": detector.get_status()}


@app.get("/video_feed")
def video_feed():
    if not detector.start_camera():
        raise HTTPException(
            status_code=503,
            detail=detector.camera_error or detector.load_error or "Camera unavailable",
        )
    return StreamingResponse(
        detector.generate_frames(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
    )


@app.post("/api/sentence/add")
def add_word(body: AddWordRequest) -> Dict[str, object]:
    entry = detector.add_word(body.cls_name, body.confidence)
    if not entry:
        raise HTTPException(status_code=400, detail="No sign currently detected to add.")
    return {"ok": True, "entry": entry, "status": detector.get_status()}


@app.post("/api/sentence/undo")
def undo_word() -> Dict[str, object]:
    removed = detector.remove_last_word()
    return {"ok": True, "removed": removed, "status": detector.get_status()}


@app.post("/api/sentence/clear")
def clear_sentence() -> Dict[str, object]:
    detector.clear_sentence()
    return {"ok": True, "status": detector.get_status()}


@app.post("/api/config")
def update_config(body: ConfigRequest) -> Dict[str, object]:
    if body.student_name is not None:
        detector.set_student_name(body.student_name)
    if body.threshold is not None:
        detector.set_threshold(body.threshold)
    return {"ok": True, "status": detector.get_status()}


@app.post("/api/predict_landmarks")
def predict_landmarks(body: LandmarksRequest) -> Dict[str, object]:
    """Receive single or batched 21x3 MediaPipe Hands landmarks from browser Webcam mode for live BiLSTM inference."""
    if body.frames:
        status_data = detector.predict_landmarks_batch(body.frames)
    else:
        status_data = detector.predict_landmarks(body.landmarks, body.hand_present)
    return {"ok": True, "status": status_data}


@app.post("/api/tts")
def tts(body: TTSRequest):
    try:
        result = cloud.synthesize_speech(body.text, body.lang)
        return Response(
            content=result["audio"],
            media_type=result["mime"],
            headers={"X-TTS-Engine": str(result["engine"])},
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/api/aws/status")
def aws_status() -> Dict[str, object]:
    return cloud.get_status()


@app.get("/api/sessions")
def list_sessions() -> Dict[str, object]:
    return {"ok": True, "sessions": cloud.list_sessions()}


@app.post("/api/sessions")
def save_session(body: SessionRequest) -> Dict[str, object]:
    saved = cloud.save_session(body.model_dump())
    return {"ok": True, "session": saved}


@app.post("/api/export")
def export_transcript(body: SessionRequest) -> Dict[str, object]:
    res = cloud.export_transcript(body.model_dump())
    return {"ok": True, "export": res}


@app.get("/studio")
def studio_page():
    return FileResponse(os.path.join(STATIC_DIR, "studio.html"))


@app.get("/")
def landing_page():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    print(f"SignLink Campus server starting at http://localhost:{port}")
    uvicorn.run("app:app", host="0.0.0.0", port=port, reload=False)
