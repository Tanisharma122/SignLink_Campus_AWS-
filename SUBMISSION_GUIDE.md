# AWS ShipIt Challenge (Techfest, IIT Bombay) — Submission Guide

> **Note on Deadline:** The email mentions a submission deadline of **30th December 2026** (and the current local date is 31st December 2026) — verify on [techfest.org/aws-shipit-challenge](https://techfest.org/aws-shipit-challenge) whether late submissions or portal extensions are still open.

---

## 1. Pre-Submission Checklist
- [ ] AWS Builder Center profile created and student alias claimed.
- [ ] Student status verified via SheerID on AWS Builder Center.
- [ ] AWS Budget Alert configured (\$1–\$5 threshold) so Free Tier usage stays protected.
- [ ] Project code pushed to GitHub (including the `SignLink_Campus_AWS_ShipIt/` folder).
- [ ] Static site deployed to AWS S3 + CloudFront (via `infrastructure/template.yaml`) **OR** live demo link / GitHub repository link ready.
- [ ] 60–90 second demo video recorded and uploaded (YouTube Unlisted / Loom / Google Drive public link).

---

## 2. 75-Second Demo Video Script (High-Impact Flow)

- **0:00 – 0:12 | Campus Problem & Hook**
  Show the animated warm daylight Landing Page (`http://localhost:8000`) while scrolling past the 3D 21-landmark hand constellation.
  *Voice-over:* "On any college campus, Deaf and non-speaking students still struggle during lectures, library visits, hostel desks, and clinic visits. SignLink Campus turns everyday webcams into a two-way sign language bridge — built for AWS Free Tier."
- **0:12 – 0:30 | Sign → Text & Voice (Left Pane)**
  Click **Open Live Studio** (`/studio`). Show the webcam (or Demo Pad) triggering `Hello`, `Please`, `Thank You`, highlight the **calibrated 7-class softmax probability bars** and `90`-frame buffer bar, click `Add Word`, then click `Speak EN` and `Speak HI`.
  *Voice-over:* "On the left, MediaPipe tracks 21 3D hand landmarks into a 90-frame Bidirectional LSTM model. Students build sentences and speak them aloud in both English and Hindi."
- **0:30 – 0:52 | Voice / Text → 3D Avatar (Right Pane)**
  Type or dictate `"hello please thank you"` into the composer and press `Sign`. Orbit the sunlit 3D avatar slightly, switch to `Upper Body` preset, and show smooth crossfades + the `No` head-shake + `Kinematics Rig` clip (`Point`).
  *Voice-over:* "On the right, professors and staff simply speak or type — our persistent Three.js avatar crossfades smoothly between gestures with synchronized captions and audio."
- **0:52 – 1:10 | Shared Transcript & AWS Free Tier Drawer**
  Scroll briefly to the **Two-Way Campus Transcript**, click **Save Session**, and open the **AWS Free Tier** drawer. Show `S3 + CloudFront`, `API Gateway + Lambda`, `DynamoDB`, and `Amazon Polly` Free Tier blueprint + exported JSON.
  *Voice-over:* "Every conversation logs into one shared transcript, backed by AWS Free Tier services — S3, CloudFront, Lambda, DynamoDB, and Amazon Polly in `ap-south-1` — with zero-cost fallback for offline use."
- **1:10 – 1:15 | Closing**
  Return to the Landing Page hero.
  *Voice-over:* "SignLink Campus — so every student can be heard across campus. Built for the AWS ShipIt Challenge with Techfest, IIT Bombay."

---

## 3. Ready-to-Paste Submission Description

**Project Title:** SignLink Campus — Real-Time Two-Way Sign Language Platform (AWS Free Tier)

**Problem Statement:**
Deaf, hard-of-hearing, and non-speaking college students face daily communication barriers across lecture halls, libraries, hostel/mess desks, administrative offices, and campus clinics. Hiring full-time human interpreters for every counter is unfeasible for most campuses.

**Solution:**
SignLink Campus is a unified web application combining:
1. **Sign → Text & Voice:** Real-time MediaPipe 21-landmark hand tracking fed into a trained 2-layer PyTorch Bidirectional LSTM (90-frame sliding window) with calibrated softmax probabilities and bilingual English/Hindi speech.
2. **Voice / Text → 3D Avatar:** A sunlit WebGL Three.js 3D avatar with persistent single-rig animation crossfading (12 unique Mixamo GLB motions + procedural `"No"` gesture), microphone dictation, and context-aware campus quick-phrases.
3. **Two-Way Campus Transcript & AWS Free Tier Cloud Layer:** Unified session log with an AWS SAM / CloudFormation template (`ap-south-1`) using Amazon S3 + CloudFront for static & GLB asset delivery, API Gateway + Lambda for serverless endpoints, Amazon DynamoDB for campus session transcripts, and Amazon Polly (`Kajal` / `Aditi`) for natural Indian-English & Hindi speech synthesis.
