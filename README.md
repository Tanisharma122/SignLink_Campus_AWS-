<div align="center">

# SignLink Campus

### Real-Time Two-Way AI Sign Language Communication Platform for College Campuses
**Built for the AWS ShipIt Challenge × Techfest, IIT Bombay**

<br/>

[![AWS Free Tier](https://img.shields.io/badge/AWS-Free%20Tier-FF9900?style=for-the-badge&logo=amazonaws&logoColor=white)](infrastructure/template.yaml)
[![AWS Amplify](https://img.shields.io/badge/Deploy-AWS%20Amplify-E34F26?style=for-the-badge&logo=awsamplify&logoColor=white)](amplify.yml)
[![PyTorch](https://img.shields.io/badge/PyTorch-CUDA%20BiLSTM-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white)](models/)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-21%20Landmarks-0078D4?style=for-the-badge&logo=google&logoColor=white)](sign_detector.py)
[![Three.js](https://img.shields.io/badge/Three.js-3D%20Avatar-1C1917?style=for-the-badge&logo=three.js&logoColor=white)](static/js/avatar-engine.js)
[![FastAPI](https://img.shields.io/badge/FastAPI-Unified%20Server-1F6F66?style=for-the-badge&logo=fastapi&logoColor=white)](app.py)

<br/>

![SignLink Campus Centralized Two-Way Studio with White Skeleton Hand Tracking](docs/screenshots/studio_white_skeleton.jpg)

*Centralized Two-Way Studio running live MediaPipe white-skeleton hand tracking (`15.7 FPS`), calibrated 7-class BiLSTM softmax probabilities (`Hello: 48%`), and the sunlit 3D signing avatar side by side.*

<br/>

[Overview](#-overview) • [Live Screenshots](#-live-screenshots) • [Two-Way Architecture](#-how-it-works) • [AWS Free Tier](#-aws-free-tier-architecture) • [Quick Start](#-quick-start-local-full-stack) • [Deploy on AWS Amplify](#-deploy-on-aws-amplify) • [Gesture Set](#-recognized-gesture-vocabulary)

</div>

---

## 🌟 Overview

Deaf, hard-of-hearing, and non-speaking college students face daily communication barriers across **lecture halls, libraries, labs, hostel/mess desks, admin windows, and campus clinics**. Hiring full-time human interpreters for every desk isn't feasible for most campuses.

**SignLink Campus** solves this with a single, warm, daylight-styled web workspace that connects **both sides of a conversation in real time**:

- **Direction 01 — Sign → Text & Voice** (Deaf / Non-Speaking Student): Tracks 21 3D hand keypoints via **MediaPipe Hands**, classifies dynamic gestures with a **2-layer Bidirectional LSTM** (`90`-frame sliding window, responsive early prediction from `24` frames), displays calibrated **softmax probability bars**, builds sentences, and speaks aloud in **English & Hindi**.
- **Direction 02 — Voice / Text → 3D Avatar** (Professor, Staff & Peers): Dictate with a microphone or type a quick campus reply, and our **persistent Three.js 3D avatar** performs smooth crossfaded animations (`0.35s` transitions, `360°` orbit, camera presets, and bilingual speech).
- **Shared Two-Way Campus Transcript**: Both sides flow into one timestamped log with replay audio, replay-on-avatar, copy, **Save Session** (`Amazon DynamoDB` / local JSON), and **Export JSON** (`Amazon S3` / browser download).

---

## 📸 Live Screenshots

### 1. Live Detection + 3D Avatar Two-Way Split Studio
Crisp **white skeleton hand landmarks** with dark contour for bright classroom whiteboards, live **PyTorch CUDA BiLSTM** probabilities, `90`-frame buffer gauge, and the persistent **Campus Avatar** on a sunlit sandstone pedestal.

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="docs/screenshots/studio_white_skeleton.jpg" alt="White skeleton MediaPipe tracking in SignLink Campus Studio" width="100%" />
        <br/>
        <b>White Skeleton Tracking · Live Softmax (`Hello: 48%`)</b>
      </td>
      <td align="center" width="50%">
        <img src="docs/screenshots/studio_teal_landmarks.jpg" alt="High-FPS hand landmark tracking in SignLink Campus Studio" width="100%" />
        <br/>
        <b>High-Contrast Landmarks · `16.2 FPS` (`Hello: 49%`)</b>
      </td>
    </tr>
  </table>
</div>

### 2. Classroom-Ready Campus Workspace
Designed with a calm, high-contrast **warm editorial daylight palette** (alabaster, sandstone, terracotta, and botanical teal — zero harsh dark/navy UI), campus zone selectors (`Lecture Hall`, `Library Desk`, `Hostel & Mess`, `Admin & Clinic`), editable student name, and **Interactive Demo Pad** fallback for webcam-free evaluation.

<div align="center">
  <img src="docs/screenshots/studio_campus_live.jpg" alt="SignLink Campus Studio running in a classroom" width="88%" />
  <br/>
  <sub><em>Live campus test with interactive Demo Pad, two-way split layout, and bilingual English/Hindi controls.</em></sub>
</div>

---

## ✨ Key Features

| Module | What Makes It Stand Out |
| :--- | :--- |
| **Daylight Three.js + GSAP Landing Page** | Interactive 3D **21-landmark hand constellation** mirroring MediaPipe's actual joint topology, orbiting campus zone nodes, **GSAP ScrollTrigger** choreography, masked editorial typography (`Fraunces` + `Plus Jakarta Sans`), and animated AWS architecture flow. |
| **Unified Single-Port Studio** | FastAPI serves Landing Page (`/`), Studio (`/studio`), live MJPEG stream (`/video_feed`), batched landmark inference (`/api/predict_landmarks`), TTS (`/api/tts`), and AWS status (`/api/aws/status`) cleanly on **port `8000`** — zero multi-port iframe hacks. |
| **Smart Dual Tracking Modes** | **`Live AI (Fast)`** uses local OpenCV + MediaPipe Lite + **CUDA PyTorch BiLSTM** (pre-warmed on startup). **`Browser Cam`** runs `@mediapipe/hands` directly in the browser with white skeleton overlay (ideal for **AWS Amplify** HTTPS hosting). **`Demo Pad`** lets judges test without a webcam. |
| **Persistent 3D Avatar Engine** | Single loaded `Peasant_girl` textured rig across 8 identical-skeleton GLB clips with **0.35s crossfades** (zero character flicker), **procedural `"No"` head-shake gesture**, plus an optional **Kinematics Rig** toggle exposing 4 extra GLB motions (12 unique GLBs total). |
| **Honest AWS Free Tier Layer** | Real `boto3` hooks for **Amazon Polly** (`Kajal` en-IN / `Aditi` hi-IN), **Amazon DynamoDB**, and **Amazon S3** archival with transparent live vs. local-fallback indicators inside the Studio AWS Drawer. |
| **Bilingual Accessibility** | English + Hindi (`हिंदी`) display and voice synthesis, keyboard shortcuts (`A` Add, `E` Speak EN, `S` Speak HI, `C` Clear), and context-aware Campus Quick Replies. |

---

## 🏗️ How It Works

```text
+-------------------------------------------------------------------------+
|                    SignLink Campus — Two-Way Studio                     |
+------------------------------------+------------------------------------+
|   Direction 01: Sign -> Voice      |   Direction 02: Voice -> 3D Sign   |
|                                    |                                    |
|   Webcam (OpenCV / Browser JS)     |   Microphone Dictation / Text      |
|              |                     |              |                     |
|              v                     |              v                     |
|   MediaPipe Hands (21 x 3 = 63)    |   Semantic Word Queue Tokenizer    |
|   + White Skeleton Overlay         |              |                     |
|              |                     |              v                     |
|              v                     |   Three.js Persistent GLB Rig      |
|   90-Frame Temporal Buffer         |   (0.35s Crossfades + Proc. "No")  |
|   (Early prediction >= 24 frames)  |              |                     |
|              |                     |              v                     |
|              v                     |   Synced Captions + EN/HI Speech   |
|   2-Layer BiLSTM (PyTorch CUDA)    |                                    |
|   -> Calibrated Softmax Probs      |                                    |
+------------------------------------+------------------------------------+
                                     |
                                     v
             +-----------------------------------------------+
             |   Shared Two-Way Campus Conversation Log      |
             |   (Copy · Save to DynamoDB · Export to S3)    |
             +-----------------------------------------------+
```

---

## ☁️ AWS Free Tier Architecture

```text
Student Browser (Three.js + GSAP + Browser Cam / Demo Pad)
        │
        ├──▶ AWS Amplify / S3 + CloudFront   (HTTPS static app & 12 GLB models)
        │
        └──▶ API Gateway (HTTP API) + AWS Lambda   [ap-south-1]
                ├──▶ Amazon DynamoDB    (Campus conversation logs by zone)
                ├──▶ Amazon Polly       (EN-IN Kajal & HI-IN Aditi speech)
                └──▶ Amazon S3 Archive  (Presigned JSON transcript exports)
```

| AWS Service | Purpose | Free Tier Coverage |
| :--- | :--- | :--- |
| **AWS Amplify / S3 + CloudFront** | Global HTTPS hosting for `static/` + cached GLB assets | 15 GB Amplify / 1 TB CloudFront transfer/mo |
| **API Gateway + AWS Lambda** | Serverless session, export & Polly speech endpoints | 1M requests/mo |
| **Amazon DynamoDB** | Persists campus transcripts (`Lecture Hall`, `Library Desk`, etc.) | 25 GB storage (Always Free) |
| **Amazon Polly** | Natural Indian English & Hindi neural/standard TTS | 5M chars/mo Standard (12 months) |

> **Why Amplify instead of EC2?** Browsers require **HTTPS** for webcam (`getUserMedia`) and microphone (`SpeechRecognition`), and `t2.micro`/`t3.micro` instances (1 GB RAM, no GPU) cannot access a judge's local webcam via OpenCV. **AWS Amplify** gives instant HTTPS with zero server overhead, while the optional SAM stack ([infrastructure/template.yaml](infrastructure/template.yaml)) adds serverless AWS storage and Polly speech.

---

## 🚀 Deploy on AWS Amplify

This repo includes a ready-to-use [`amplify.yml`](amplify.yml) pointing directly to `static/`.

1. Open **AWS Console → AWS Amplify → Create new app → GitHub**.
2. Select **`Tanisharma122/SignLink_Campus_AWS-`** and branch **`main`**.
3. Amplify automatically reads [`amplify.yml`](amplify.yml) (`baseDirectory: static`).
4. Click **Save and Deploy** — live HTTPS URL is ready in ~2 minutes!

### Optional: Deploy Serverless Backend (`ap-south-1`)
```bash
sam build --template-file infrastructure/template.yaml
sam deploy --guided --region ap-south-1
```

---

## 💻 Quick Start (Local Full-Stack with CUDA PyTorch BiLSTM)

### 1. Clone & Install
```bash
git clone https://github.com/Tanisharma122/SignLink_Campus_AWS-.git
cd SignLink_Campus_AWS-
pip install -r requirements.txt
```

> **Note:** On Python 3.12 with `protobuf 5.x/6.x`, [`sign_detector.py`](sign_detector.py) includes a built-in `GetPrototype` compatibility shim so `mediapipe==0.10.14` runs cleanly without breaking other packages.

### 2. Run
On Windows, double-click **`start.bat`**, or run:
```bash
python app.py
```
- **Landing Page:** `http://localhost:8000`
- **Centralized Two-Way Studio:** `http://localhost:8000/studio`
- **Demo Mode (no webcam):** `http://localhost:8000/studio?mode=demo`

### 3. Keyboard Shortcuts (Inside Studio)
- `A` — Add currently detected sign to sentence
- `E` — Speak sentence aloud in **English**
- `S` — Speak sentence aloud in **Hindi (`हिंदी`)**
- `C` — Clear current sentence & buffer

### 4. Optional Live AWS Environment Variables
Copy `.env.example` and configure your AWS Free Tier resources to activate live **DynamoDB**, **S3**, and **Polly** inside `app.py`:
```bash
AWS_REGION=ap-south-1
SIGNLINK_DYNAMODB_TABLE=signlink-campus-sessions
SIGNLINK_S3_BUCKET=signlink-campus-transcripts-your-alias
SIGNLINK_ENABLE_POLLY=true
```

---

## 📖 Recognized Gesture Vocabulary

| ID | Model Class | English Label | Hindi Display | 3D Avatar Clip |
| :-: | :--- | :--- | :--- | :--- |
| `0` | `hello` | Hello | नमस्ते | `Waving.glb` |
| `1` | `name` | My Name Is `[Student]` | मेरा नाम `[Student]` है | `Shaking Hands 1.glb` |
| `2` | `no` | No | नहीं | Procedural Head-Shake |
| `3` | `please` | Please | कृपया | `Praying.glb` |
| `4` | `sorry` | Sorry | माफ़ कीजिए | `Quick Formal Bow.glb` |
| `5` | `thank_you` | Thank You | धन्यवाद | `Standing Clap.glb` |
| `6` | `yes` | Yes | हाँ | `Standing Thumbs Up.glb` |

Extra clips via **Kinematics Rig** toggle: `Thankful.glb`, `Pointing.glb`, `Counting.glb`, `Waving Gesture.glb`.

---

## 📁 Repository Structure

```text
SignLink_Campus_AWS-/
├── amplify.yml                  # One-click AWS Amplify hosting config (baseDirectory: static)
├── app.py                       # Unified FastAPI server (landing, studio, stream, REST, AWS)
├── sign_detector.py             # Thread-safe MediaPipe + PyTorch BiLSTM engine (with protobuf shim)
├── aws_cloud.py                 # boto3 AWS Free Tier bridge (Polly, DynamoDB, S3 + local fallback)
├── lambda_handler.py            # Serverless AWS Lambda handler for SAM template
├── requirements.txt             # Python dependencies (pinned protobuf<5 for clean installs)
├── start.bat                    # One-click Windows launcher
├── .env.example                 # Sample AWS Free Tier configuration
├── models/
│   ├── sign_language_lstm.pth   # Trained 2-layer Bidirectional LSTM weights (~2.3 MB)
│   └── labels.pkl               # 7 gesture class definitions
├── infrastructure/
│   └── template.yaml            # AWS SAM / CloudFormation Free Tier blueprint
├── docs/
│   └── screenshots/             # Real live studio captures used in this README
├── static/                      # Deployable directly to AWS Amplify / S3 + CloudFront
│   ├── index.html               # Warm daylight Three.js + GSAP ScrollTrigger landing page
│   ├── studio.html              # Centralized two-way live detection & 3D avatar studio
│   ├── css/
│   │   ├── landing.css
│   │   └── studio.css
│   ├── js/
│   │   ├── landing.js
│   │   ├── avatar-engine.js
│   │   └── studio.js
│   ├── glb/                     # 12 deduplicated Mixamo 3D avatar & motion GLB assets
│   └── assets/
├── SUBMISSION_GUIDE.md          # Techfest IIT Bombay checklist & 75s demo video script
└── README.md
```

---

## 👩‍💻 Author & Acknowledgments

- **Built by:** [Tanisha Sharma](https://github.com/Tanisharma122)
- **Competition:** AWS ShipIt Challenge × Techfest, IIT Bombay
- **Core Stack:** PyTorch · Google MediaPipe Hands · Three.js · GSAP · FastAPI · AWS Free Tier (Amplify, S3, CloudFront, API Gateway, Lambda, DynamoDB, Polly)

<div align="center">
  <sub><em>Making every lecture hall, library desk, and hostel conversation accessible across campus.</em></sub>
</div>
