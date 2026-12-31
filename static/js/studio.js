/**
 * SignLink Campus — Centralized Studio Controller
 *
 * Connects:
 * 1. Live Detection Panel (PyTorch BiLSTM Backend / Browser Webcam Fallback / Interactive Demo)
 * 2. Persistent 3D Avatar Engine (Voice / Text -> Smooth Crossfaded 3D Signing)
 * 3. Shared Two-Way Campus Conversation Transcript
 * 4. Campus Zone Quick-Phrases (Lecture Hall, Library Desk, Hostel & Mess, Admin & Clinic)
 * 5. AWS Free Tier Cloud Drawer (DynamoDB / S3 / Polly status + Session Save & Export)
 */

(function () {
    "use strict";

    const SIGN_INFO = {
        hello: { label: "Hello", hi: "नमस्ते", roman: "Namaste", avatar: "hello" },
        name: { label: "My Name Is", hi: "मेरा नाम", roman: "Mera naam", avatar: "name" },
        no: { label: "No", hi: "नहीं", roman: "Nahi", avatar: "no" },
        please: { label: "Please", hi: "कृपया", roman: "Kripaya", avatar: "please" },
        sorry: { label: "Sorry", hi: "माफ़ कीजिए", roman: "Maaf kijiye", avatar: "sorry" },
        thank_you: { label: "Thank You", hi: "धन्यवाद", roman: "Dhanyawad", avatar: "thanks" },
        yes: { label: "Yes", hi: "हाँ", roman: "Haan", avatar: "yes" },
    };

    const ZONE_PHRASES = {
        "Lecture Hall": [
            "Hello professor please repeat",
            "Yes I understand thank you",
            "Sorry my name is Tanisha",
            "Please count one two three",
        ],
        "Library Desk": [
            "Hello please help me",
            "Point where is quiet section",
            "Yes thank you",
            "Sorry no thank you",
        ],
        "Hostel & Mess": [
            "Hello namaste",
            "Please give water thank you",
            "Yes good thank you",
            "Sorry no please",
        ],
        "Admin & Clinic": [
            "Hello my name is Tanisha",
            "Sorry please help",
            "Yes thank you",
            "No sorry thank you",
        ],
    };

    const HAND_CONNECTIONS = [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [0, 5], [5, 6], [6, 7], [7, 8],
        [5, 9], [9, 10], [10, 11], [11, 12],
        [9, 13], [13, 14], [14, 15], [15, 16],
        [13, 17], [17, 18], [18, 19], [19, 20],
        [0, 17],
    ];
    const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

    const STATE = {
        backendAvailable: false,
        sourceMode: "backend", // 'backend' | 'browser' | 'demo'
        cameraActive: false,
        pollTimer: null,
        browserStream: null,
        mpHands: null,
        mpRafId: null,
        mpBusy: false,
        lastVideoTime: -1,
        canvasCssW: 0,
        canvasCssH: 0,
        smoothedPts: null,
        landmarkBatch: [],
        lastBatchSendTs: 0,
        lastSentenceSig: "",
        predictInFlight: false,
        lastFrameTs: 0,
        smoothFps: 0,
        localBufferFill: 0,
        studentName: "Tanisha",
        campusZone: "Lecture Hall",
        threshold: 0.5,
        localCurrent: null,
        localSentence: [],
        transcript: [],
        awsStatus: null,
    };

    // ---------------- Helper Elements ----------------
    const $ = (id) => document.getElementById(id);

    function showToast(msg) {
        const el = $("toast");
        if (!el) return;
        el.textContent = msg;
        el.classList.add("show");
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, (ch) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
        }[ch]));
    }

    function formatSignDisplay(clsName, name) {
        const base = SIGN_INFO[clsName] || { label: clsName, hi: clsName, roman: clsName };
        if (clsName === "name" && name) {
            return { en: `My name is ${name}`, hi: `मेरा नाम ${name} है` };
        }
        return { en: base.label, hi: base.hi };
    }

    // ---------------- Initialize 3D Avatar ----------------
    const avatar = new window.SignAvatarEngine({
        canvasId: "avatarCanvas",
        loaderId: "avatarLoader",
        statusId: "avatarStatus",
        onQueueUpdate: renderQueueStrip,
    });
    avatar.init();

    function renderQueueStrip(items, activeIdx) {
        const el = $("queueStrip");
        if (!el) return;
        if (!items || items.length === 0) {
            el.innerHTML = '<span>Queue idle — type, speak, or tap a quick phrase below.</span>';
            return;
        }
        el.innerHTML = items
            .map((it, idx) => {
                const cls = idx === activeIdx ? "active" : it.status === "done" ? "done" : "";
                return `<span class="queue-chip ${cls}">${escapeHtml(it.word)}</span>`;
            })
            .join("");
    }

    // ---------------- Probability Bars ----------------
    function initProbBars() {
        const container = $("probBars");
        if (!container) return;
        container.innerHTML = Object.keys(SIGN_INFO)
            .map((cls) => {
                const label = SIGN_INFO[cls].label;
                return `
                    <div class="prob-row" data-cls="${cls}">
                        <span class="prob-name">${label}</span>
                        <div class="prob-track"><div class="prob-bar" id="bar-${cls}"></div></div>
                        <span class="prob-pct" id="pct-${cls}">0%</span>
                    </div>`;
            })
            .join("");
    }

    function updateProbBars(probsMap = {}) {
        let bestCls = null;
        let bestVal = -1;
        Object.keys(SIGN_INFO).forEach((c) => {
            const v = Number(probsMap[c] || 0);
            if (v > bestVal) {
                bestVal = v;
                bestCls = c;
            }
        });

        Object.keys(SIGN_INFO).forEach((c) => {
            const v = Math.max(0, Math.min(1, Number(probsMap[c] || 0)));
            const bar = $(`bar-${c}`);
            const pct = $(`pct-${c}`);
            if (bar) {
                bar.style.width = `${Math.round(v * 100)}%`;
                bar.classList.toggle("top", c === bestCls && v > 0.05);
            }
            if (pct) pct.textContent = `${Math.round(v * 100)}%`;
        });
    }

    function updateSpotlight(entry) {
        const wordEl = $("spotlightWord");
        const hiEl = $("spotlightHindi");
        const confEl = $("spotlightConf");
        const addBtn = $("addWordBtn");

        if (!entry) {
            wordEl.textContent = "Waiting…";
            hiEl.textContent = "Show a sign or use Demo Pad";
            confEl.textContent = "0%";
            if (addBtn) addBtn.disabled = true;
            return;
        }
        wordEl.textContent = entry.label;
        hiEl.textContent = entry.hi;
        confEl.textContent = `${Math.round((entry.confidence || 0) * 100)}%`;
        if (addBtn) addBtn.disabled = false;
    }

    function renderSentenceChips(items) {
        const box = $("sentenceChips");
        if (!box) return;
        const sig = (items || []).map((it) => `${it.class || ""}:${it.label}`).join("|");
        if (sig === STATE.lastSentenceSig) return;
        STATE.lastSentenceSig = sig;
        if (!items || items.length === 0) {
            box.innerHTML = '<span class="sentence-placeholder">No words added yet — press <strong>A</strong> or click <strong>Add Word</strong>.</span>';
            return;
        }
        box.innerHTML = items
            .map((it) => `<span class="word-chip">${escapeHtml(it.label)} <small>${escapeHtml(it.hi)}</small></span>`)
            .join("");
    }

    // ---------------- Shared Two-Way Transcript ----------------
    function appendTranscript({ role, en, hi, meta, avatarText }) {
        const msg = {
            id: `m-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
            role, // 'signer' | 'speaker'
            en,
            hi: hi || "",
            meta: meta || "",
            avatarText: avatarText || en,
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        };
        STATE.transcript.push(msg);
        renderTranscript();
    }

    function renderTranscript() {
        const feed = $("transcriptFeed");
        if (!feed) return;
        if (STATE.transcript.length === 0) {
            feed.innerHTML = '<div class="transcript-empty">Messages from both sides appear here in real time. Sign a sentence on the left or speak/type on the right.</div>';
            return;
        }
        feed.innerHTML = STATE.transcript
            .map((m) => {
                const isSigner = m.role === "signer";
                const sender = isSigner ? `${escapeHtml(STATE.studentName)} (Signed → Voice)` : `Campus Peer (Voice → Avatar)`;
                return `
                    <div class="msg-row ${isSigner ? "signer" : "speaker"}">
                        <div class="msg-meta">
                            <span>${sender}</span>
                            ${m.meta ? `<span>· ${escapeHtml(m.meta)}</span>` : ""}
                            <span>· ${escapeHtml(m.time)}</span>
                        </div>
                        <div class="msg-bubble">
                            <div>
                                <div class="msg-text-en">${escapeHtml(m.en)}</div>
                                ${m.hi ? `<div class="msg-text-hi">${escapeHtml(m.hi)}</div>` : ""}
                            </div>
                            <button class="msg-action-btn" title="Speak aloud" onclick="window.__speakMsg('${escapeHtml(m.id)}')">
                                <i class="fas fa-volume-up"></i>
                            </button>
                            <button class="msg-action-btn" title="Play on 3D avatar" onclick="window.__signMsg('${escapeHtml(m.id)}')">
                                <i class="fas fa-hands"></i>
                            </button>
                        </div>
                    </div>`;
            })
            .join("");
        feed.scrollTop = feed.scrollHeight;
    }

    window.__speakMsg = (id) => {
        const m = STATE.transcript.find((x) => x.id === id);
        if (m) avatar.speak(avatar.lang === "hi" && m.hi ? m.hi : m.en, avatar.lang);
    };
    window.__signMsg = (id) => {
        const m = STATE.transcript.find((x) => x.id === id);
        if (m) avatar.signSentence(m.avatarText, { speakFullSentence: false });
    };

    // ---------------- Backend Detection Polling ----------------
    function stopPolling() {
        if (STATE.pollTimer) {
            clearInterval(STATE.pollTimer);
            STATE.pollTimer = null;
        }
    }

    function startPolling() {
        stopPolling();
        STATE.pollTimer = setInterval(async () => {
            if (STATE.sourceMode !== "backend" || !STATE.backendAvailable) return;
            try {
                const res = await fetch("/api/status", { cache: "no-store" });
                if (!res.ok) return;
                const s = await res.json();

                $("fpsHud").textContent = `${s.fps || 0} FPS`;
                const pct = Math.round(((s.buffer_fill || 0) / (s.buffer_max || 90)) * 100);
                $("bufferFill").style.width = `${pct}%`;
                $("bufferText").textContent = `${s.buffer_fill || 0} / ${s.buffer_max || 90} frames`;

                const handChip = $("handHud");
                handChip.textContent = s.hand_detected ? "HAND DETECTED" : "SCANNING";
                handChip.classList.toggle("live", Boolean(s.hand_detected));

                updateProbBars(s.probabilities || {});
                updateSpotlight(s.current);
                renderSentenceChips(s.sentence || []);

                if (s.camera_error) {
                    showToast(s.camera_error);
                }
            } catch (e) {
                // Silent network glitch
            }
        }, 280);
    }

    // ---------------- Source Mode Switching ----------------
    async function setSourceMode(mode) {
        if (STATE.cameraActive) {
            await stopActiveCamera();
        }
        STATE.sourceMode = mode;

        document.querySelectorAll(".source-pill").forEach((b) => {
            b.classList.toggle("active", b.dataset.source === mode);
        });

        $("demoSignPad").classList.toggle("hidden", mode !== "demo");
        $("cameraStartBtn").classList.toggle("hidden", mode === "demo");
        $("cameraStopBtn").classList.toggle("hidden", mode === "demo");

        if (mode === "demo") {
            $("cameraPlaceholder").querySelector("h3").textContent = "Interactive Demo Mode";
            $("cameraPlaceholder").querySelector("p").textContent =
                "Tap any of the 7 trained sign buttons below to simulate live BiLSTM probabilities, sentence building, and bilingual speech without a webcam.";
            $("handHud").textContent = "DEMO READY";
            $("fpsHud").textContent = "SIM";
            $("cameraPlaceholder").style.display = "block";
        } else if (mode === "browser") {
            $("cameraPlaceholder").querySelector("h3").textContent = "Webcam + Live MediaPipe Lines";
            $("cameraPlaceholder").querySelector("p").textContent = STATE.backendAvailable
                ? "Click Start Camera to draw smooth 21-landmark hand skeletons and stream batches to the PyTorch BiLSTM model."
                : "Click Start Camera to draw smooth 21-landmark MediaPipe hand skeletons right in your browser.";
            $("handHud").textContent = "MEDIAPIPE READY";
            $("cameraPlaceholder").style.display = "block";
            // Pre-warm MediaPipe WASM/model files in background so Start Camera is instant
            setTimeout(() => initBrowserMediaPipe(), 120);
        } else {
            $("cameraPlaceholder").querySelector("h3").textContent = "Live PyTorch BiLSTM";
            $("cameraPlaceholder").querySelector("p").textContent = STATE.backendAvailable
                ? "Click Start Camera to run MediaPipe Hands + our trained 2-layer Bidirectional LSTM live."
                : "Local Python backend not detected. Switch to Browser Camera or Interactive Demo Mode.";
            $("handHud").textContent = STATE.backendAvailable ? "MODEL READY" : "OFFLINE";
            $("cameraPlaceholder").style.display = "block";
        }
    }

    // ---------------- Browser MediaPipe Hands JS Overlay ----------------
    function getCoverTransform(videoW, videoH, canvasW, canvasH) {
        const videoRatio = videoW / Math.max(1, videoH);
        const canvasRatio = canvasW / Math.max(1, canvasH);
        let drawW, drawH, offsetX, offsetY;
        if (videoRatio > canvasRatio) {
            drawH = canvasH;
            drawW = canvasH * videoRatio;
            offsetX = (canvasW - drawW) / 2;
            offsetY = 0;
        } else {
            drawW = canvasW;
            drawH = canvasW / videoRatio;
            offsetX = 0;
            offsetY = (canvasH - drawH) / 2;
        }
        return { drawW, drawH, offsetX, offsetY };
    }

    function syncCanvasSize() {
        const canvas = $("overlayCanvas");
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        STATE.canvasCssW = Math.max(1, Math.round(rect.width));
        STATE.canvasCssH = Math.max(1, Math.round(rect.height));
        const targetW = Math.max(1, Math.round(STATE.canvasCssW * dpr));
        const targetH = Math.max(1, Math.round(STATE.canvasCssH * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
        return dpr;
    }

    function drawHandLandmarksOnCanvas(results) {
        const canvas = $("overlayCanvas");
        const video = $("browserVideo");
        if (!canvas || !video) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        if (!STATE.canvasCssW || !STATE.canvasCssH) {
            syncCanvasSize();
        }

        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const handsList = results?.multiHandLandmarks || [];
        if (!handsList.length) {
            STATE.smoothedPts = null;
            return;
        }

        const { drawW, drawH, offsetX, offsetY } = getCoverTransform(
            video.videoWidth || 640,
            video.videoHeight || 360,
            canvas.width,
            canvas.height
        );

        const rawPts = handsList[0].map((lm) => ({
            // Mirror x because #browserVideo has CSS transform: scaleX(-1)
            x: offsetX + (1 - lm.x) * drawW,
            y: offsetY + lm.y * drawH,
        }));

        // Exponential moving average smoothing for buttery, jitter-free skeleton lines
        let pts;
        if (!STATE.smoothedPts || STATE.smoothedPts.length !== rawPts.length) {
            pts = rawPts;
        } else {
            const alpha = 0.58;
            pts = rawPts.map((p, i) => ({
                x: STATE.smoothedPts[i].x + (p.x - STATE.smoothedPts[i].x) * alpha,
                y: STATE.smoothedPts[i].y + (p.y - STATE.smoothedPts[i].y) * alpha,
            }));
        }
        STATE.smoothedPts = pts;

        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Subtle dark contour so the crisp white skeleton reads clearly on bright whiteboards
        ctx.strokeStyle = "rgba(28, 25, 23, 0.42)";
        ctx.lineWidth = 4.6 * dpr;
        ctx.beginPath();
        HAND_CONNECTIONS.forEach(([a, b]) => {
            ctx.moveTo(pts[a].x, pts[a].y);
            ctx.lineTo(pts[b].x, pts[b].y);
        });
        ctx.stroke();

        // Pure white skeleton bone connections
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 2.4 * dpr;
        ctx.beginPath();
        HAND_CONNECTIONS.forEach(([a, b]) => {
            ctx.moveTo(pts[a].x, pts[a].y);
            ctx.lineTo(pts[b].x, pts[b].y);
        });
        ctx.stroke();

        // 21 clean white skeleton joint nodes
        pts.forEach((p, idx) => {
            const isTip = FINGERTIPS.has(idx);
            const isWrist = idx === 0;
            const r = (isWrist ? 4.8 : isTip ? 4.2 : 3.3) * dpr;

            ctx.beginPath();
            ctx.arc(p.x, p.y, r + 1.3 * dpr, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(28, 25, 23, 0.42)";
            ctx.fill();

            ctx.beginPath();
            ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
            ctx.fillStyle = "#FFFFFF";
            ctx.fill();
        });
    }

    async function flushLandmarkBatch(forceEmpty = false) {
        if (!STATE.backendAvailable || STATE.predictInFlight) return;
        const batch = STATE.landmarkBatch;
        if (!batch.length && !forceEmpty) return;

        STATE.landmarkBatch = [];
        STATE.lastBatchSendTs = performance.now();
        STATE.predictInFlight = true;
        try {
            const payload = forceEmpty
                ? { hand_present: false, landmarks: [] }
                : { frames: batch, hand_present: true };
            const res = await fetch("/api/predict_landmarks", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            if (res.ok) {
                const data = await res.json();
                const s = data.status;
                if (s) {
                    if (s.current) {
                        STATE.localCurrent = null;
                    }
                    updateProbBars(s.probabilities || {});
                    updateSpotlight(s.current);
                    renderSentenceChips(s.sentence || []);
                }
            }
        } catch (e) {
            // Silent transient error
        } finally {
            STATE.predictInFlight = false;
        }
    }

    function initBrowserMediaPipe() {
        if (typeof window.Hands === "undefined") {
            return null;
        }
        if (STATE.mpHands) return STATE.mpHands;

        const hands = new window.Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
        });
        // modelComplexity: 0 (Lite) + maxNumHands: 1 gives ~3x higher FPS with smooth single-hand tracking
        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 0,
            minDetectionConfidence: 0.6,
            minTrackingConfidence: 0.55,
        });
        hands.onResults((results) => {
            if (!STATE.cameraActive || STATE.sourceMode !== "browser") return;

            const now = performance.now();
            if (STATE.lastFrameTs > 0) {
                const inst = 1000 / Math.max(1, now - STATE.lastFrameTs);
                STATE.smoothFps = STATE.smoothFps ? STATE.smoothFps * 0.82 + inst * 0.18 : inst;
                $("fpsHud").textContent = `${Math.round(STATE.smoothFps)} FPS`;
            }
            STATE.lastFrameTs = now;

            drawHandLandmarksOnCanvas(results);

            const handsFound = results?.multiHandLandmarks?.length > 0;
            const handChip = $("handHud");
            handChip.textContent = handsFound ? "HAND DETECTED" : "SCANNING HAND";
            handChip.classList.toggle("live", handsFound);

            if (handsFound) {
                STATE.localBufferFill = Math.min(90, STATE.localBufferFill + 1);
                if (STATE.backendAvailable) {
                    const frame21 = results.multiHandLandmarks[0].map((lm) => [
                        Math.round((1 - lm.x) * 10000) / 10000,
                        Math.round(lm.y * 10000) / 10000,
                        Math.round(lm.z * 10000) / 10000,
                    ]);
                    STATE.landmarkBatch.push(frame21);
                    if (STATE.landmarkBatch.length > 18) {
                        STATE.landmarkBatch.shift();
                    }
                    if (now - STATE.lastBatchSendTs >= 180) {
                        flushLandmarkBatch(false);
                    }
                }
            } else {
                STATE.localBufferFill = Math.max(0, STATE.localBufferFill - 1);
                if (STATE.backendAvailable && now - STATE.lastBatchSendTs >= 450) {
                    flushLandmarkBatch(true);
                }
            }

            const pct = Math.round((STATE.localBufferFill / 90) * 100);
            $("bufferFill").style.width = `${pct}%`;
            $("bufferText").textContent = `${STATE.localBufferFill} / 90 frames`;
        });

        STATE.mpHands = hands;
        return hands;
    }

    function startBrowserMediaPipeLoop() {
        const video = $("browserVideo");
        const hands = initBrowserMediaPipe();
        if (!hands) {
            showToast("MediaPipe JS CDN blocked — camera active without skeleton overlay.");
            return;
        }
        $("handHud").textContent = "LOADING MEDIAPIPE…";
        STATE.lastFrameTs = 0;
        STATE.smoothFps = 0;
        STATE.lastVideoTime = -1;
        STATE.smoothedPts = null;
        STATE.landmarkBatch = [];
        syncCanvasSize();

        const tick = async () => {
            if (!STATE.cameraActive || STATE.sourceMode !== "browser") return;
            if (video.readyState >= 2 && video.currentTime !== STATE.lastVideoTime && !STATE.mpBusy) {
                STATE.lastVideoTime = video.currentTime;
                STATE.mpBusy = true;
                try {
                    await hands.send({ image: video });
                } catch (e) {
                    console.error("MediaPipe JS error:", e);
                    $("handHud").textContent = "USE LIVE AI (FAST)";
                    showToast("Browser MediaPipe failed — switch to 'Live AI (Fast)' for smooth local GPU tracking!");
                    STATE.mpBusy = false;
                    return;
                } finally {
                    STATE.mpBusy = false;
                }
            }
            STATE.mpRafId = requestAnimationFrame(tick);
        };
        STATE.mpRafId = requestAnimationFrame(tick);
    }

    async function startActiveCamera() {
        if (STATE.sourceMode === "backend") {
            if (!STATE.backendAvailable) {
                showToast("Backend not running — switching to Interactive Demo.");
                setSourceMode("demo");
                return;
            }
            $("cameraPlaceholder").querySelector("h3").textContent = "Starting Camera…";
            $("cameraPlaceholder").querySelector("p").textContent = "Opening webcam with pre-warmed local MediaPipe + CUDA BiLSTM (~1 second).";
            $("cameraPlaceholder").style.display = "block";
            $("handHud").textContent = "OPENING CAM…";
            const img = $("mjpegStream");
            img.onload = () => {
                $("cameraPlaceholder").style.display = "none";
                $("handHud").textContent = "LIVE AI ACTIVE";
                $("handHud").classList.add("live");
            };
            img.onerror = () => {
                $("cameraPlaceholder").style.display = "block";
                $("cameraPlaceholder").querySelector("h3").textContent = "Camera unavailable";
                $("cameraPlaceholder").querySelector("p").textContent = "Close other tabs using your webcam, or try Demo Pad.";
                showToast("Could not open webcam stream.");
            };
            img.src = `/video_feed?ts=${Date.now()}`;
            img.style.display = "block";
            $("browserVideo").style.display = "none";
            $("overlayCanvas").style.display = "none";
            STATE.cameraActive = true;
            $("cameraStartBtn").disabled = true;
            $("cameraStopBtn").disabled = false;
            startPolling();
            return;
        }

        if (STATE.sourceMode === "browser") {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                showToast("Camera API unavailable in this browser.");
                return;
            }
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        width: { ideal: 640, max: 640 },
                        height: { ideal: 360, max: 360 },
                        frameRate: { ideal: 30, max: 30 },
                    },
                });
                STATE.browserStream = stream;
                const video = $("browserVideo");
                video.srcObject = stream;
                video.style.display = "block";
                $("overlayCanvas").style.display = "block";
                $("mjpegStream").style.display = "none";
                $("cameraPlaceholder").style.display = "none";
                STATE.cameraActive = true;
                $("cameraStartBtn").disabled = true;
                $("cameraStopBtn").disabled = false;
                $("handHud").textContent = "WEBCAM LIVE";
                $("handHud").classList.add("live");
                startBrowserMediaPipeLoop();
                showToast(
                    STATE.backendAvailable
                        ? "Fast MediaPipe Lite + batched BiLSTM active!"
                        : "Fast MediaPipe Lite tracking active!"
                );
                $("demoSignPad").classList.remove("hidden");
            } catch (err) {
                showToast("Camera access denied. Use Interactive Demo Mode.");
                setSourceMode("demo");
            }
        }
    }

    async function stopActiveCamera() {
        stopPolling();
        STATE.cameraActive = false;
        if (STATE.mpRafId) {
            cancelAnimationFrame(STATE.mpRafId);
            STATE.mpRafId = null;
        }
        STATE.mpBusy = false;
        STATE.localBufferFill = 0;
        $("cameraStartBtn").disabled = false;
        $("cameraStopBtn").disabled = true;

        const img = $("mjpegStream");
        img.onload = null;
        img.onerror = null;
        img.removeAttribute("src");
        img.style.display = "none";

        if (STATE.browserStream) {
            STATE.browserStream.getTracks().forEach((t) => t.stop());
            STATE.browserStream = null;
        }
        const canvas = $("overlayCanvas");
        if (canvas) {
            const ctx = canvas.getContext("2d");
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
            canvas.style.display = "none";
        }
        $("browserVideo").style.display = "none";
        $("cameraPlaceholder").style.display = "block";
        $("handHud").classList.remove("live");
        $("fpsHud").textContent = "0 FPS";

        if (STATE.backendAvailable) {
            fetch("/api/camera/stop", { method: "POST" }).catch(() => {});
        }
    }

    // ---------------- Demo Sign Simulation ----------------
    function simulateSign(clsName) {
        const display = formatSignDisplay(clsName, STATE.studentName);
        const topConf = 0.87 + Math.random() * 0.11;
        const probs = {};
        let remainder = 1 - topConf;
        const others = Object.keys(SIGN_INFO).filter((k) => k !== clsName);
        probs[clsName] = topConf;
        others.forEach((k, idx) => {
            const share = idx === others.length - 1 ? remainder : Math.random() * remainder * 0.55;
            probs[k] = share;
            remainder -= share;
        });

        STATE.localCurrent = {
            class: clsName,
            label: display.en,
            hi: display.hi,
            avatar_key: SIGN_INFO[clsName]?.avatar || clsName,
            confidence: topConf,
        };

        $("bufferFill").style.width = "100%";
        $("bufferText").textContent = "90 / 90 frames (simulated)";
        $("handHud").textContent = "GESTURE MATCH";
        $("handHud").classList.add("live");
        updateProbBars(probs);
        updateSpotlight(STATE.localCurrent);
        showToast(`Detected: ${display.en} (${Math.round(topConf * 100)}%)`);
    }

    // ---------------- Sentence Builder Actions ----------------
    async function addCurrentWord() {
        if ((STATE.sourceMode === "backend" || STATE.sourceMode === "browser") && STATE.backendAvailable) {
            const body = STATE.localCurrent && STATE.sourceMode === "browser"
                ? { cls_name: STATE.localCurrent.class, confidence: STATE.localCurrent.confidence }
                : {};
            const res = await fetch("/api/sentence/add", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            if (res.ok) {
                const data = await res.json();
                renderSentenceChips(data.status.sentence || []);
                showToast(`Added "${data.entry.label}"`);
            } else {
                showToast("No sign detected yet to add.");
            }
            return;
        }

        if (!STATE.localCurrent) {
            showToast("Tap a sign on the Demo Pad first.");
            return;
        }
        STATE.localSentence.push({ ...STATE.localCurrent });
        renderSentenceChips(STATE.localSentence);
        showToast(`Added "${STATE.localCurrent.label}"`);
    }

    async function undoWord() {
        if ((STATE.sourceMode === "backend" || STATE.sourceMode === "browser") && STATE.backendAvailable) {
            const res = await fetch("/api/sentence/undo", { method: "POST" });
            if (res.ok) {
                const data = await res.json();
                renderSentenceChips(data.status.sentence || []);
            }
            return;
        }
        STATE.localSentence.pop();
        renderSentenceChips(STATE.localSentence);
    }

    async function clearSentence() {
        if ((STATE.sourceMode === "backend" || STATE.sourceMode === "browser") && STATE.backendAvailable) {
            await fetch("/api/sentence/clear", { method: "POST" });
        }
        STATE.localSentence = [];
        STATE.localCurrent = null;
        STATE.localBufferFill = 0;
        renderSentenceChips([]);
        updateSpotlight(null);
        updateProbBars({});
        $("bufferFill").style.width = "0%";
        $("bufferText").textContent = "0 / 90 frames";
    }

    async function getActiveSentenceWords() {
        if ((STATE.sourceMode === "backend" || STATE.sourceMode === "browser") && STATE.backendAvailable) {
            const res = await fetch("/api/status", { cache: "no-store" });
            if (res.ok) {
                const s = await res.json();
                return s.sentence || [];
            }
        }
        return STATE.localSentence;
    }

    async function speakSentence(lang = "en") {
        const words = await getActiveSentenceWords();
        if (!words.length) {
            showToast("Add words to your sentence first.");
            return;
        }
        const en = words.map((w) => w.label).join(" ");
        const hi = words.map((w) => w.hi).join(" ");
        const spoken = lang === "hi" ? hi : en;
        await avatar.speak(spoken, lang);
        appendTranscript({
            role: "signer",
            en,
            hi,
            meta: `${STATE.campusZone} · Spoken ${lang.toUpperCase()}`,
            avatarText: words.map((w) => w.avatar_key || w.class || w.label).join(" "),
        });
    }

    async function mirrorSentenceToAvatar() {
        const words = await getActiveSentenceWords();
        if (!words.length) {
            showToast("Add words to your sentence first.");
            return;
        }
        const seq = words.map((w) => w.avatar_key || w.class || w.label).join(" ");
        avatar.signSentence(seq, { speakFullSentence: false });
        showToast("Replaying signed sentence on 3D avatar");
    }

    // ---------------- Voice / Text -> 3D Avatar ----------------
    function handleCompose(textOverride) {
        const input = $("composeInput");
        const text = (textOverride !== undefined ? textOverride : input.value).trim();
        if (!text) return;
        if (textOverride === undefined) input.value = "";

        avatar.signSentence(text, { speakPerWord: true });
        appendTranscript({
            role: "speaker",
            en: text,
            hi: "",
            meta: STATE.campusZone,
            avatarText: text,
        });
    }

    function startDictation() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            showToast("Voice dictation requires Chrome or Edge.");
            return;
        }
        const btn = $("micBtn");
        const rec = new SpeechRecognition();
        rec.lang = avatar.lang === "hi" ? "hi-IN" : "en-IN";
        rec.continuous = false;
        rec.interimResults = false;

        rec.onstart = () => {
            btn.classList.add("listening");
            $("composeInput").placeholder = "Listening… speak clearly";
        };
        rec.onend = () => {
            btn.classList.remove("listening");
            $("composeInput").placeholder = "Type or speak a reply (e.g. 'hello please thank you')…";
        };
        rec.onresult = (e) => {
            const transcript = e.results[0][0].transcript;
            $("composeInput").value = transcript;
            handleCompose(transcript);
        };
        rec.onerror = () => {
            showToast("Microphone unavailable or permission denied.");
        };
        rec.start();
    }

    function renderZoneQuickPhrases() {
        const container = $("zoneQuickPhrases");
        if (!container) return;
        const phrases = ZONE_PHRASES[STATE.campusZone] || ZONE_PHRASES["Lecture Hall"];
        container.innerHTML = phrases
            .map(
                (p) =>
                    `<button class="action-pill" onclick="window.__playQuickPhrase('${escapeHtml(p)}')"><i class="fas fa-comment-dots"></i> ${escapeHtml(p)}</button>`
            )
            .join("");
    }
    window.__playQuickPhrase = (p) => handleCompose(p);

    // ---------------- AWS Free Tier Drawer ----------------
    function toggleDrawer(open) {
        $("drawerBackdrop").classList.toggle("open", open);
        $("awsDrawer").classList.toggle("open", open);
        if (open) {
            loadAwsStatus();
            loadSavedSessions();
        }
    }

    async function loadAwsStatus() {
        const box = $("awsServicesList");
        const note = $("awsNoteText");
        try {
            const res = await fetch("/api/aws/status", { cache: "no-store" });
            if (!res.ok) throw new Error("Static");
            const data = await res.json();
            STATE.awsStatus = data;
            note.textContent = data.architecture_note;
            box.innerHTML = Object.entries(data.services)
                .map(([key, svc]) => {
                    const cls = svc.configured ? "live" : "";
                    const pill = svc.configured ? "LIVE AWS" : "FREE-TIER READY";
                    return `
                        <div class="service-row">
                            <div class="service-row-top">
                                <span class="service-name">${key.toUpperCase()} · ${escapeHtml(svc.mode)}</span>
                                <span class="service-pill ${cls}">${pill}</span>
                            </div>
                            <div class="service-meta">Free Tier: ${escapeHtml(svc.free_tier)}</div>
                        </div>`;
                })
                .join("");
        } catch (e) {
            note.textContent = "Hosted statically without Python backend. Transcripts persist safely in browser localStorage and export directly to JSON.";
            box.innerHTML = `
                <div class="service-row">
                    <div class="service-row-top"><span class="service-name">S3 + CloudFront</span><span class="service-pill live">STATIC READY</span></div>
                    <div class="service-meta">1 TB CloudFront transfer/mo (Always Free)</div>
                </div>
                <div class="service-row">
                    <div class="service-row-top"><span class="service-name">DynamoDB / Polly / Lambda</span><span class="service-pill">ATTACH SAM STACK</span></div>
                    <div class="service-meta">Deploy infrastructure/template.yaml to connect live AWS endpoints.</div>
                </div>`;
        }
    }

    async function loadSavedSessions() {
        const list = $("savedSessionsList");
        let sessions = [];
        try {
            const res = await fetch("/api/sessions", { cache: "no-store" });
            if (res.ok) {
                const data = await res.json();
                sessions = data.sessions || [];
            }
        } catch (e) {
            sessions = JSON.parse(localStorage.getItem("signlink_sessions") || "[]");
        }

        if (!sessions.length) {
            list.innerHTML = '<div class="service-meta">No saved sessions yet. Click "Save Session" after a conversation.</div>';
            return;
        }
        list.innerHTML = sessions
            .slice(0, 8)
            .map(
                (s) => `
                <div class="saved-session-item">
                    <div>
                        <div style="font-size:0.82rem;font-weight:700;">${escapeHtml(s.campus_zone)} · ${s.message_count || (s.messages?.length || 0)} msgs</div>
                        <div class="service-meta">${escapeHtml(s.student_name)} · ${escapeHtml(s.storage || "local")}</div>
                    </div>
                    <button class="btn btn-soft btn-sm" onclick="window.__restoreSession('${escapeHtml(s.session_id)}')">Load</button>
                </div>`
            )
            .join("");
        window.__sessionsCache = sessions;
    }

    window.__restoreSession = (id) => {
        const found = (window.__sessionsCache || []).find((s) => s.session_id === id);
        if (found && Array.isArray(found.messages)) {
            STATE.transcript = found.messages;
            renderTranscript();
            toggleDrawer(false);
            showToast(`Loaded session from ${found.campus_zone}`);
        }
    };

    async function saveSession() {
        if (!STATE.transcript.length) {
            showToast("Transcript is empty — start a conversation first.");
            return;
        }
        const payload = {
            campus_zone: STATE.campusZone,
            student_name: STATE.studentName,
            role: "Two-Way Bridge",
            messages: STATE.transcript,
        };
        if (STATE.backendAvailable) {
            const res = await fetch("/api/sessions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            if (res.ok) {
                const data = await res.json();
                showToast(`Saved session (${data.session.storage})`);
                loadSavedSessions();
                return;
            }
        }
        const existing = JSON.parse(localStorage.getItem("signlink_sessions") || "[]");
        existing.unshift({
            ...payload,
            session_id: `local-${Date.now()}`,
            message_count: payload.messages.length,
            storage: "localStorage",
        });
        localStorage.setItem("signlink_sessions", JSON.stringify(existing.slice(0, 25)));
        showToast("Saved session in browser storage");
        loadSavedSessions();
    }

    async function exportTranscript() {
        if (!STATE.transcript.length) {
            showToast("Nothing to export yet.");
            return;
        }
        const payload = {
            campus_zone: STATE.campusZone,
            student_name: STATE.studentName,
            role: "Two-Way Bridge",
            messages: STATE.transcript,
        };
        if (STATE.backendAvailable) {
            try {
                const res = await fetch("/api/export", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.export?.url) {
                        window.open(data.export.url, "_blank", "noopener");
                        showToast(`Uploaded to ${data.export.storage}`);
                        return;
                    }
                }
            } catch (e) {}
        }
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `signlink-transcript-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast("Transcript downloaded as JSON");
    }

    // ---------------- Probe Backend & Wire Events ----------------
    async function probeBackend() {
        const badge = $("engineBadge");
        try {
            const res = await fetch("/api/health", { cache: "no-store" });
            if (!res.ok) throw new Error("Static");
            STATE.backendAvailable = true;
            badge.innerHTML = '<span class="dot"></span><span>PyTorch BiLSTM API Connected</span>';
            badge.classList.remove("fallback");
        } catch (e) {
            STATE.backendAvailable = false;
            badge.innerHTML = '<span class="dot"></span><span>Edge Static Mode · Demo Ready</span>';
            badge.classList.add("fallback");
        }
    }

    function applyQueryParams() {
        const params = new URLSearchParams(window.location.search);
        const zone = params.get("zone");
        if (zone && ZONE_PHRASES[zone]) {
            STATE.campusZone = zone;
            $("zoneSelect").value = zone;
        }
        const mode = params.get("mode");
        if (mode === "demo") {
            setSourceMode("demo");
        }
        const phrase = params.get("phrase");
        if (phrase) {
            setTimeout(() => {
                $("composeInput").value = phrase;
                handleCompose(phrase);
            }, 1300);
        }
    }

    function bindEvents() {
        // View mode switcher
        document.querySelectorAll(".mode-tab").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll(".mode-tab").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                const grid = $("splitGrid");
                grid.classList.remove("mode-sign", "mode-avatar");
                if (btn.dataset.view === "sign") grid.classList.add("mode-sign");
                if (btn.dataset.view === "avatar") grid.classList.add("mode-avatar");
                setTimeout(() => avatar.onResize(), 60);
            });
        });

        // Header fields
        $("zoneSelect").addEventListener("change", (e) => {
            STATE.campusZone = e.target.value;
            renderZoneQuickPhrases();
            showToast(`Campus Zone: ${STATE.campusZone}`);
        });

        $("studentNameInput").addEventListener("change", (e) => {
            STATE.studentName = e.target.value.trim() || "Student";
            if (STATE.backendAvailable) {
                fetch("/api/config", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ student_name: STATE.studentName }),
                }).catch(() => {});
            }
            showToast(`Display name set to ${STATE.studentName}`);
        });

        // Source mode pills
        document.querySelectorAll(".source-pill").forEach((btn) => {
            btn.addEventListener("click", () => setSourceMode(btn.dataset.source));
        });

        // Camera & detection buttons
        $("cameraStartBtn").addEventListener("click", startActiveCamera);
        $("cameraStopBtn").addEventListener("click", stopActiveCamera);
        $("addWordBtn").addEventListener("click", addCurrentWord);
        $("undoWordBtn").addEventListener("click", undoWord);
        $("clearSentenceBtn").addEventListener("click", clearSentence);
        $("speakEnBtn").addEventListener("click", () => speakSentence("en"));
        $("speakHiBtn").addEventListener("click", () => speakSentence("hi"));
        $("sendToAvatarBtn").addEventListener("click", mirrorSentenceToAvatar);

        $("thresholdSlider").addEventListener("input", (e) => {
            STATE.threshold = Number(e.target.value);
            $("thresholdVal").textContent = `${Math.round(STATE.threshold * 100)}%`;
            if (STATE.backendAvailable) {
                fetch("/api/config", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ threshold: STATE.threshold }),
                }).catch(() => {});
            }
        });

        // Demo sign buttons
        document.querySelectorAll("[data-demo-sign]").forEach((btn) => {
            btn.addEventListener("click", () => simulateSign(btn.dataset.demoSign));
        });

        // Avatar controls
        $("composeSendBtn").addEventListener("click", () => handleCompose());
        $("composeInput").addEventListener("keydown", (e) => {
            if (e.key === "Enter") handleCompose();
        });
        $("micBtn").addEventListener("click", startDictation);

        document.querySelectorAll("[data-avatar-action]").forEach((btn) => {
            btn.addEventListener("click", () => avatar.playAction(btn.dataset.avatarAction, btn.dataset.speak || null));
        });

        document.querySelectorAll("[data-cam-preset]").forEach((btn) => {
            btn.addEventListener("click", () => {
                document.querySelectorAll("[data-cam-preset]").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                avatar.setCameraPreset(btn.dataset.camPreset);
            });
        });

        $("zoomInBtn").addEventListener("click", () => avatar.zoom(0.86));
        $("zoomOutBtn").addEventListener("click", () => avatar.zoom(1.16));
        $("resetCamBtn").addEventListener("click", () => avatar.setCameraPreset("reset"));

        $("speedSlider").addEventListener("input", (e) => {
            avatar.setSpeed(e.target.value);
            $("speedVal").textContent = `${Number(e.target.value).toFixed(1)}×`;
        });
        $("autoSpeakToggle").addEventListener("change", (e) => {
            avatar.autoSpeak = e.target.checked;
        });
        $("langSelect").addEventListener("change", (e) => {
            avatar.lang = e.target.value;
        });
        $("rigSelect").addEventListener("change", (e) => {
            avatar.switchRig(e.target.value);
        });

        // Transcript actions
        $("copyTranscriptBtn").addEventListener("click", async () => {
            const text = STATE.transcript.map((m) => `[${m.time}] ${m.role === "signer" ? STATE.studentName : "Peer"}: ${m.en}`).join("\n");
            if (!text) return showToast("Transcript is empty.");
            await navigator.clipboard.writeText(text);
            showToast("Transcript copied to clipboard");
        });
        $("saveSessionBtn").addEventListener("click", saveSession);
        $("exportTranscriptBtn").addEventListener("click", exportTranscript);
        $("clearTranscriptBtn").addEventListener("click", () => {
            STATE.transcript = [];
            renderTranscript();
        });

        // AWS Drawer
        $("openAwsBtn").addEventListener("click", () => toggleDrawer(true));
        $("closeAwsBtn").addEventListener("click", () => toggleDrawer(false));
        $("drawerBackdrop").addEventListener("click", () => toggleDrawer(false));

        // Keyboard Shortcuts (ignored while typing inside an input)
        window.addEventListener("resize", () => {
            if (STATE.cameraActive && STATE.sourceMode === "browser") syncCanvasSize();
        });
        window.addEventListener("keydown", (e) => {
            if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
            const k = e.key.toLowerCase();
            if (k === "a") addCurrentWord();
            else if (k === "s") speakSentence("hi");
            else if (k === "e") speakSentence("en");
            else if (k === "c") clearSentence();
        });
    }

    // ---------------- Boot ----------------
    (async function boot() {
        initProbBars();
        renderZoneQuickPhrases();
        bindEvents();
        await probeBackend();
        if (!STATE.backendAvailable) {
            setSourceMode("demo");
        } else {
            setSourceMode("backend");
        }
        applyQueryParams();
    })();
})();
