"""
SignLink Campus — Real-Time MediaPipe + Bidirectional LSTM Sign Detector
AWS ShipIt Challenge Edition (Techfest, IIT Bombay)

Features:
- Lazy loads PyTorch, OpenCV, and MediaPipe so the web server boots instantaneously.
- Computes calibrated softmax probabilities across all 7 trained gesture classes.
- Thread-safe live telemetry (confidence distribution, 90-frame buffer fill, FPS, sentence).
- Clean warm-toned hand landmark skeleton overlay (terracotta + botanical teal).
- Bilingual English + Hindi output with customizable student display name.
"""

from __future__ import annotations

import os
import pickle
import threading
import time
from collections import deque
from typing import Dict, Generator, List, Optional

os.environ.setdefault("KMP_DUPLICATE_LIB_OK", "TRUE")

DEFAULT_CLASSES = ["hello", "name", "no", "please", "sorry", "thank_you", "yes"]

SIGN_METADATA: Dict[str, Dict[str, str]] = {
    "hello": {
        "label": "Hello",
        "roman": "Namaste",
        "hi": "नमस्ते",
        "avatar_key": "hello",
        "campus_hint": "Greet professor, staff, or classmate",
    },
    "name": {
        "label": "My Name Is",
        "roman": "Mera naam",
        "hi": "मेरा नाम",
        "avatar_key": "name",
        "campus_hint": "Introduce yourself at desk or viva",
    },
    "no": {
        "label": "No",
        "roman": "Nahi",
        "hi": "नहीं",
        "avatar_key": "no",
        "campus_hint": "Polite decline or clarification",
    },
    "please": {
        "label": "Please",
        "roman": "Kripaya",
        "hi": "कृपया",
        "avatar_key": "please",
        "campus_hint": "Request help at library or hostel desk",
    },
    "sorry": {
        "label": "Sorry",
        "roman": "Maaf kijiye",
        "hi": "माफ़ कीजिए",
        "avatar_key": "sorry",
        "campus_hint": "Excuse me / apology in class",
    },
    "thank_you": {
        "label": "Thank You",
        "roman": "Dhanyawad",
        "hi": "धन्यवाद",
        "avatar_key": "thanks",
        "campus_hint": "Express gratitude after help",
    },
    "yes": {
        "label": "Yes",
        "roman": "Haan",
        "hi": "हाँ",
        "avatar_key": "yes",
        "campus_hint": "Confirm attendance or understanding",
    },
}


class SignLanguageDetector:
    """Thread-safe MediaPipe Hands + PyTorch BiLSTM real-time gesture engine."""

    def __init__(self, model_path: str, labels_path: str) -> None:
        self.model_path = model_path
        self.labels_path = labels_path

        self.lock = threading.Lock()
        self.classes: List[str] = list(DEFAULT_CLASSES)
        self.device = None
        self.model = None
        self.mp_hands = None
        self.mp_draw = None
        self.hands = None

        self.cap = None
        self.is_running = False
        self.model_loaded = False
        self.load_error: Optional[str] = None
        self.camera_error: Optional[str] = None

        self.buffer: deque = deque(maxlen=90)
        self.student_name: str = "Tanisha"
        self.confidence_threshold: float = 0.50

        self.current_class: Optional[str] = None
        self.current_confidence: float = 0.0
        self.probabilities: Dict[str, float] = {c: 0.0 for c in self.classes}
        self.sentence: List[Dict[str, object]] = []
        self.fps: float = 0.0
        self.hand_detected: bool = False
        self.last_update_ts: float = time.time()
        self.total_detections: int = 0
        self._load_attempted = False
        self._model_only_attempted = False

    def ensure_model_only(self) -> bool:
        """Lazily load only PyTorch BiLSTM weights & labels (used by browser MediaPipe landmark mode)."""
        if self.model is not None:
            return True
        if self._model_only_attempted:
            return self.model is not None

        with self.lock:
            if self.model is not None:
                return True
            if self._model_only_attempted:
                return self.model is not None
            self._model_only_attempted = True

            try:
                import torch
                import torch.nn as nn

                class SignLSTM(nn.Module):
                    def __init__(self, num_classes: int) -> None:
                        super().__init__()
                        self.lstm = nn.LSTM(
                            63, 128, 2, bidirectional=True, dropout=0.3, batch_first=True
                        )
                        self.fc = nn.Sequential(
                            nn.Linear(256, 64),
                            nn.ReLU(),
                            nn.Dropout(0.5),
                            nn.Linear(64, 32),
                            nn.ReLU(),
                            nn.Dropout(0.3),
                            nn.Linear(32, num_classes),
                        )

                    def forward(self, x):
                        _, (hn, _) = self.lstm(x)
                        hn = torch.cat((hn[-2], hn[-1]), dim=1)
                        return self.fc(hn)

                if os.path.exists(self.labels_path):
                    with open(self.labels_path, "rb") as f:
                        loaded_classes = pickle.load(f)
                        if isinstance(loaded_classes, (list, tuple)) and len(loaded_classes) > 0:
                            self.classes = [str(c) for c in loaded_classes]

                self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
                self.model = SignLSTM(len(self.classes)).to(self.device)
                state = torch.load(self.model_path, map_location=self.device, weights_only=False)
                self.model.load_state_dict(state)
                self.model.eval()
                self.probabilities = {c: 0.0 for c in self.classes}
                self.model_loaded = True
                self.load_error = None
                return True
            except Exception as exc:
                self.load_error = str(exc)
                return False

    def predict_landmarks(self, landmarks_list: List[List[float]], hand_present: bool = True) -> Dict[str, object]:
        """Accept 21 [x, y, z] landmarks from browser MediaPipe Hands JS and run BiLSTM inference."""
        if not hand_present or not landmarks_list or len(landmarks_list) != 21:
            with self.lock:
                self.hand_detected = False
                self.last_update_ts = time.time()
            return self.get_status()
        return self.predict_landmarks_batch([landmarks_list])

    def predict_landmarks_batch(self, frames: List[List[List[float]]]) -> Dict[str, object]:
        """Accept a batch of 21x3 landmark frames for low-overhead, smooth real-time BiLSTM inference."""
        if not self.ensure_model_only():
            return self.get_status()

        import numpy as np
        import torch

        valid = []
        for lm in (frames or []):
            if isinstance(lm, list) and len(lm) == 21:
                valid.append(np.array(lm, dtype=np.float32).reshape(63))

        now = time.time()
        if not valid:
            with self.lock:
                self.hand_detected = False
                self.last_update_ts = now
            return self.get_status()

        with self.lock:
            for flat in valid:
                self.buffer.append(flat)
            buf_len = len(self.buffer)
            buf_snapshot = np.array(list(self.buffer), dtype=np.float32) if buf_len >= 24 else None
            threshold = self.confidence_threshold
            self.hand_detected = True

        probs_map = dict(self.probabilities)
        active_cls = self.current_class
        top_conf = self.current_confidence

        if buf_snapshot is not None and self.model is not None:
            # Give responsive live feedback once >= 24 frames arrive by resampling to 90;
            # once the buffer hits 90, feed the exact native 90-frame sequence.
            if buf_snapshot.shape[0] < 90:
                idx = np.linspace(0, buf_snapshot.shape[0] - 1, 90).astype(np.int64)
                seq_90 = buf_snapshot[idx]
            else:
                seq_90 = buf_snapshot

            seq_tensor = torch.from_numpy(seq_90).unsqueeze(0).to(self.device)
            with torch.no_grad():
                logits = self.model(seq_tensor)[0]
                probs = torch.softmax(logits, dim=0).cpu().numpy()

            probs_map = {cls_name: round(float(probs[i]), 4) for i, cls_name in enumerate(self.classes)}
            best_idx = int(np.argmax(probs))
            top_conf = float(probs[best_idx])
            active_cls = self.classes[best_idx] if top_conf >= threshold else None

            with self.lock:
                while len(self.buffer) >= 90:
                    self.buffer.popleft()

        with self.lock:
            self.probabilities = probs_map
            self.current_class = active_cls
            self.current_confidence = top_conf if active_cls else 0.0
            self.last_update_ts = now

        return self.get_status()

    def ensure_loaded(self) -> bool:
        """Lazily load PyTorch, BiLSTM weights, labels, and MediaPipe Hands."""
        if self._load_attempted:
            return self.model_loaded

        with self.lock:
            if self._load_attempted:
                return self.model_loaded
            self._load_attempted = True

            try:
                import sys
                import torch
                import torch.nn as nn

                # Compatibility shim: mediapipe 0.10.14 calls GetPrototype(), removed in protobuf 5/6.
                try:
                    from google.protobuf import message_factory as _pb_mf
                    from google.protobuf import symbol_database as _pb_sd

                    if hasattr(_pb_mf, "GetMessageClass"):
                        if not hasattr(_pb_sd.SymbolDatabase, "GetPrototype"):
                            _pb_sd.SymbolDatabase.GetPrototype = lambda self, desc: _pb_mf.GetMessageClass(desc)
                        if not hasattr(_pb_mf.MessageFactory, "GetPrototype"):
                            _pb_mf.MessageFactory.GetPrototype = lambda self, desc: _pb_mf.GetMessageClass(desc)
                except Exception:
                    pass

                # Guard against a sibling folder named "mediapipe/" shadowing site-packages
                mp = None
                try:
                    import mediapipe as _mp_candidate

                    if hasattr(_mp_candidate, "solutions"):
                        mp = _mp_candidate
                except Exception:
                    mp = None

                if mp is None:
                    sys.modules.pop("mediapipe", None)
                    orig_path = list(sys.path)
                    try:
                        filtered = []
                        for p in orig_path:
                            root = p or os.getcwd()
                            is_local_shadow = (
                                os.path.isfile(os.path.join(root, "mediapipe", "__init__.py"))
                                and not os.path.isdir(os.path.join(root, "mediapipe", "python", "solutions"))
                            )
                            if not is_local_shadow:
                                filtered.append(p)
                        sys.path = filtered
                        import mediapipe as mp  # type: ignore
                    finally:
                        sys.path = orig_path

                if not hasattr(mp, "solutions"):
                    raise RuntimeError("Installed mediapipe package is missing .solutions API.")

                class SignLSTM(nn.Module):
                    def __init__(self, num_classes: int) -> None:
                        super().__init__()
                        self.lstm = nn.LSTM(
                            63, 128, 2, bidirectional=True, dropout=0.3, batch_first=True
                        )
                        self.fc = nn.Sequential(
                            nn.Linear(256, 64),
                            nn.ReLU(),
                            nn.Dropout(0.5),
                            nn.Linear(64, 32),
                            nn.ReLU(),
                            nn.Dropout(0.3),
                            nn.Linear(32, num_classes),
                        )

                    def forward(self, x):
                        _, (hn, _) = self.lstm(x)
                        hn = torch.cat((hn[-2], hn[-1]), dim=1)
                        return self.fc(hn)

                if os.path.exists(self.labels_path):
                    with open(self.labels_path, "rb") as f:
                        loaded_classes = pickle.load(f)
                        if isinstance(loaded_classes, (list, tuple)) and len(loaded_classes) > 0:
                            self.classes = [str(c) for c in loaded_classes]

                self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
                self.model = SignLSTM(len(self.classes)).to(self.device)
                state = torch.load(self.model_path, map_location=self.device, weights_only=False)
                self.model.load_state_dict(state)
                self.model.eval()

                self.mp_hands = mp.solutions.hands
                self.mp_draw = mp.solutions.drawing_utils
                self.hands = self.mp_hands.Hands(
                    static_image_mode=False,
                    max_num_hands=1,
                    model_complexity=0,
                    min_detection_confidence=0.60,
                    min_tracking_confidence=0.55,
                )

                self.probabilities = {c: 0.0 for c in self.classes}
                self.model_loaded = True
                self.load_error = None
                return True

            except Exception as exc:  # pragma: no cover - hardware/runtime specific
                self.load_error = str(exc)
                self.model_loaded = False
                return False

    def format_entry(self, cls_name: str, confidence: float = 0.0) -> Dict[str, object]:
        meta = SIGN_METADATA.get(
            cls_name,
            {
                "label": cls_name.replace("_", " ").title(),
                "roman": cls_name,
                "hi": cls_name,
                "avatar_key": cls_name,
                "campus_hint": "",
            },
        )
        en = meta["label"]
        hi = meta["hi"]
        if cls_name == "name" and self.student_name.strip():
            clean_name = self.student_name.strip()
            en = f"My name is {clean_name}"
            hi = f"मेरा नाम {clean_name} है"
        return {
            "class": cls_name,
            "label": en,
            "roman": meta["roman"],
            "hi": hi,
            "avatar_key": meta["avatar_key"],
            "campus_hint": meta["campus_hint"],
            "confidence": round(float(confidence), 3),
            "timestamp": time.strftime("%H:%M:%S"),
        }

    def set_student_name(self, name: str) -> None:
        with self.lock:
            self.student_name = (name or "Student").strip()[:48]

    def set_threshold(self, threshold: float) -> None:
        with self.lock:
            self.confidence_threshold = max(0.25, min(0.95, float(threshold)))

    def add_word(self, cls_name: Optional[str] = None, confidence: Optional[float] = None) -> Optional[Dict[str, object]]:
        with self.lock:
            target = cls_name or self.current_class
            if not target:
                return None
            conf = confidence if confidence is not None else self.current_confidence
            entry = self.format_entry(target, conf)
            self.sentence.append(entry)
            self.total_detections += 1
            self.last_update_ts = time.time()
            return entry

    def remove_last_word(self) -> Optional[Dict[str, object]]:
        with self.lock:
            if not self.sentence:
                return None
            removed = self.sentence.pop()
            self.last_update_ts = time.time()
            return removed

    def clear_sentence(self) -> None:
        with self.lock:
            self.sentence.clear()
            self.buffer.clear()
            self.current_class = None
            self.current_confidence = 0.0
            self.probabilities = {c: 0.0 for c in self.classes}
            self.last_update_ts = time.time()

    def get_status(self) -> Dict[str, object]:
        with self.lock:
            active_entry = (
                self.format_entry(self.current_class, self.current_confidence)
                if self.current_class
                else None
            )
            sentence_en = " ".join(str(item["label"]) for item in self.sentence)
            sentence_hi = " ".join(str(item["hi"]) for item in self.sentence)
            return {
                "model_loaded": self.model_loaded,
                "load_error": self.load_error,
                "camera_running": self.is_running,
                "camera_error": self.camera_error,
                "hand_detected": self.hand_detected,
                "device": str(self.device) if self.device else "lazy",
                "classes": list(self.classes),
                "buffer_fill": len(self.buffer),
                "buffer_max": 90,
                "fps": round(self.fps, 1),
                "threshold": round(self.confidence_threshold, 2),
                "student_name": self.student_name,
                "current": active_entry,
                "probabilities": dict(self.probabilities),
                "sentence": list(self.sentence),
                "sentence_en": sentence_en,
                "sentence_hi": sentence_hi,
                "total_detections": self.total_detections,
                "updated_at": self.last_update_ts,
            }

    def start_camera(self) -> bool:
        if not self.ensure_loaded():
            return False

        import cv2

        with self.lock:
            if self.cap is not None and self.cap.isOpened():
                self.is_running = True
                self.camera_error = None
                return True

            cap = None
            # Prefer DirectShow on Windows for fast reliable startup
            backends = [cv2.CAP_DSHOW, cv2.CAP_MSMF, cv2.CAP_ANY] if os.name == "nt" else [cv2.CAP_ANY]
            for backend in backends:
                candidate = cv2.VideoCapture(0, backend)
                if candidate.isOpened():
                    cap = candidate
                    break
                candidate.release()

            if cap is None:
                self.camera_error = "No webcam detected. Switch to Browser Camera or Interactive Demo Mode."
                self.is_running = False
                return False

            cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 360)
            cap.set(cv2.CAP_PROP_FPS, 30)
            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            self.cap = cap
            self.is_running = True
            self.camera_error = None
            return True

    def stop_camera(self) -> None:
        with self.lock:
            self.is_running = False
            if self.cap is not None:
                try:
                    self.cap.release()
                except Exception:
                    pass
                self.cap = None
            self.hand_detected = False
            self.fps = 0.0

    def _draw_styled_frame(self, frame, label_text: str, conf: float, fill_ratio: float, hand_found: bool):
        # Web Studio already renders crisp HUD status & buffer bar overlays;
        # avoid full-frame cv2.addWeighted copies so MJPEG stays 30+ FPS.
        return frame

    def generate_frames(self) -> Generator[bytes, None, None]:
        """Yield JPEG MJPEG frames from webcam with MediaPipe + BiLSTM inference."""
        if not self.start_camera():
            return

        import cv2
        import numpy as np
        import torch

        prev_t = time.time()
        frame_counter = 0
        no_hand_streak = 0
        last_probs_map = {c: 0.0 for c in self.classes}
        last_active_cls = None
        last_top_conf = 0.0
        last_label_text = ""

        try:
            while self.is_running and self.cap is not None and self.cap.isOpened():
                ret, frame = self.cap.read()
                if not ret:
                    break

                frame = cv2.flip(frame, 1)
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                rgb.flags.writeable = False
                results = self.hands.process(rgb)
                rgb.flags.writeable = True

                now = time.time()
                dt = max(1e-4, now - prev_t)
                prev_t = now
                inst_fps = 1.0 / dt
                frame_counter += 1

                hand_found = False

                if results.multi_hand_landmarks:
                    hand_found = True
                    no_hand_streak = 0
                    hand_landmarks = results.multi_hand_landmarks[0]

                    # Clean white skeleton-type landmarks with subtle dark contour for whiteboard contrast
                    self.mp_draw.draw_landmarks(
                        frame,
                        hand_landmarks,
                        self.mp_hands.HAND_CONNECTIONS,
                        self.mp_draw.DrawingSpec(color=(36, 32, 28), thickness=3, circle_radius=5),
                        self.mp_draw.DrawingSpec(color=(36, 32, 28), thickness=4),
                    )
                    self.mp_draw.draw_landmarks(
                        frame,
                        hand_landmarks,
                        self.mp_hands.HAND_CONNECTIONS,
                        self.mp_draw.DrawingSpec(color=(255, 255, 255), thickness=2, circle_radius=3),
                        self.mp_draw.DrawingSpec(color=(255, 255, 255), thickness=2),
                    )
                    coords = np.array([[lm.x, lm.y, lm.z] for lm in hand_landmarks.landmark], dtype=np.float32)

                    with self.lock:
                        self.buffer.append(coords.flatten())
                        buf_len = len(self.buffer)
                        should_infer = buf_len >= 24 and (frame_counter % 3 == 0 or buf_len == 90)
                        buf_snapshot = np.array(list(self.buffer), dtype=np.float32) if should_infer else None
                        threshold = self.confidence_threshold

                    if buf_snapshot is not None and self.model is not None:
                        if buf_snapshot.shape[0] < 90:
                            idx = np.linspace(0, buf_snapshot.shape[0] - 1, 90).astype(np.int64)
                            seq_90 = buf_snapshot[idx]
                        else:
                            seq_90 = buf_snapshot

                        seq_tensor = torch.from_numpy(seq_90).unsqueeze(0).to(self.device)
                        with torch.no_grad():
                            logits = self.model(seq_tensor)[0]
                            probs = torch.softmax(logits, dim=0).cpu().numpy()

                        last_probs_map = {cls_name: round(float(probs[i]), 4) for i, cls_name in enumerate(self.classes)}
                        best_idx = int(np.argmax(probs))
                        last_top_conf = float(probs[best_idx])
                        if last_top_conf >= threshold:
                            last_active_cls = self.classes[best_idx]
                            meta = SIGN_METADATA.get(last_active_cls, {})
                            last_label_text = meta.get("label", last_active_cls.title())
                        else:
                            last_active_cls = None
                            last_label_text = ""

                        with self.lock:
                            while len(self.buffer) >= 90:
                                self.buffer.popleft()
                else:
                    no_hand_streak += 1
                    if no_hand_streak > 18:
                        last_active_cls = None
                        last_top_conf = 0.0
                        last_label_text = ""

                with self.lock:
                    self.fps = self.fps * 0.8 + inst_fps * 0.2 if self.fps > 0 else inst_fps
                    self.hand_detected = hand_found
                    if hand_found:
                        self.probabilities = last_probs_map
                        self.current_class = last_active_cls
                        self.current_confidence = last_top_conf if last_active_cls else 0.0
                    elif no_hand_streak > 18:
                        self.current_class = None
                        self.current_confidence = 0.0
                    buf_fill = len(self.buffer) / 90.0
                    self.last_update_ts = now

                styled = self._draw_styled_frame(
                    frame, last_label_text if hand_found else "", last_top_conf, buf_fill, hand_found
                )
                ok, encoded = cv2.imencode(".jpg", styled, [int(cv2.IMWRITE_JPEG_QUALITY), 76])
                if not ok:
                    continue

                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + encoded.tobytes() + b"\r\n"
                )
        finally:
            self.stop_camera()
