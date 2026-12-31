/**
 * SignLink Campus — Persistent Three.js 3D Avatar Engine
 *
 * Key upgrades over the original viewer:
 * - Warm sunlit daylight studio backdrop (no black void / navy blue).
 * - ONE persistent rigged Peasant_girl mesh ("Campus Avatar") with silky
 *   0.35s animation crossfades across all 8 identical-skeleton GLB clips.
 * - Procedural skeletal "No" gesture (head yaw shake + subtle shoulder pose)
 *   directly on mixamorig:Head when no GLB clip exists for "no".
 * - Optional "Kinematics Rig" mode (Beta_Surface mannequin) for Thankful,
 *   Pointing, Counting, and Waving Gesture — so ALL 12 unique GLBs play cleanly
 *   with zero bone distortion or character flicker.
 * - Interactive sentence queue with active-word callback, bilingual EN/HI
 *   speech (Amazon Polly / gTTS via /api/tts, with Web Speech fallback).
 */

(function (global) {
    "use strict";

    // Unified Campus Avatar (identical Peasant_girl skeleton across all 8 GLBs)
    const CAMPUS_CLIPS = {
        idle: "glb/Standing Greeting.glb",
        greet: "glb/Standing Greeting.glb",
        hello: "glb/Waving.glb",
        name: "glb/Shaking Hands 1.glb",
        salute: "glb/Salute.glb",
        please: "glb/Praying.glb",
        sorry: "glb/Quick Formal Bow.glb",
        thanks: "glb/Standing Clap.glb",
        yes: "glb/Standing Thumbs Up.glb",
        no: "__PROCEDURAL_NO__",
    };

    // Secondary Kinematics Rig (Beta_Surface mannequin — 4 extra distinct clips)
    const KINEMATIC_CLIPS = {
        thankful: "glb/Thankful.glb",
        point: "glb/Pointing.glb",
        count: "glb/Counting.glb",
        wave_small: "glb/Waving Gesture.glb",
    };

    const WORD_TO_ACTION = {
        hello: "hello",
        hi: "hello",
        hey: "hello",
        wave: "hello",
        waving: "hello",
        namaste: "please",
        greet: "greet",
        greeting: "greet",
        welcome: "greet",
        salute: "salute",
        sir: "salute",
        maam: "salute",
        professor: "salute",
        handshake: "name",
        shake: "name",
        meet: "name",
        name: "name",
        thanks: "thanks",
        thank: "thanks",
        thank_you: "thanks",
        dhanyawad: "thanks",
        appreciate: "thanks",
        clap: "thanks",
        bravo: "thanks",
        pray: "please",
        praying: "please",
        please: "please",
        kripaya: "please",
        help: "please",
        sorry: "sorry",
        excuse: "sorry",
        maaf: "sorry",
        bow: "sorry",
        respect: "sorry",
        yes: "yes",
        yeah: "yes",
        haan: "yes",
        good: "yes",
        okay: "yes",
        ok: "yes",
        agree: "yes",
        great: "yes",
        approve: "yes",
        no: "no",
        nope: "no",
        nahi: "no",
        stop: "no",
        point: "point",
        pointing: "point",
        look: "point",
        where: "point",
        count: "count",
        counting: "count",
        number: "count",
        numbers: "count",
        one: "count",
        two: "count",
        three: "count",
        thankful: "thankful",
    };

    const ACTION_LABELS = {
        idle: "Idle",
        greet: "Greet / Welcome",
        hello: "Hello / Wave",
        name: "My Name / Handshake",
        salute: "Salute / Respect",
        please: "Please / Namaste",
        sorry: "Sorry / Bow",
        thanks: "Thank You / Clap",
        yes: "Yes / Thumbs Up",
        no: "No (Head Shake)",
        thankful: "Thankful",
        point: "Point / Look",
        count: "Count / Numbers",
        wave_small: "Small Wave",
    };

    class SignAvatarEngine {
        constructor(options) {
            this.canvas = document.getElementById(options.canvasId);
            this.loaderEl = document.getElementById(options.loaderId);
            this.statusEl = document.getElementById(options.statusId);
            this.onQueueUpdate = options.onQueueUpdate || (() => {});
            this.onStatusChange = options.onStatusChange || (() => {});

            this.speed = 1.1;
            this.autoSpeak = true;
            this.lang = "en";
            this.activeRig = "campus"; // 'campus' | 'kinematic'

            this.scene = null;
            this.camera = null;
            this.renderer = null;
            this.controls = null;
            this.clock = null;
            this.loader = null;

            this.campusRoot = null;
            this.campusMixer = null;
            this.campusClips = {};
            this.campusHeadBone = null;
            this.campusHeadBaseQuat = null;
            this.campusNeckBone = null;
            this.campusNeckBaseQuat = null;
            this.currentCampusAction = null;

            this.kinematicModels = {};
            this.kinematicMixer = null;
            this.activeKinematicModel = null;

            this.proceduralNoTimer = -1;
            this.queue = [];
            this.queueHistory = [];
            this.isQueueRunning = false;
            this.queueToken = 0;

            this.currentAudio = null;
        }

        init() {
            if (!this.canvas || typeof THREE === "undefined") {
                this.setStatus("Three.js unavailable (check connection)");
                return;
            }

            try {
                this.renderer = new THREE.WebGLRenderer({
                    canvas: this.canvas,
                    antialias: true,
                    alpha: true,
                    powerPreference: "high-performance",
                });
            } catch (e) {
                this.setStatus("WebGL disabled in browser");
                return;
            }

            this.clock = new THREE.Clock();
            this.loader = new THREE.GLTFLoader();

            const w = this.canvas.parentElement.clientWidth || 640;
            const h = this.canvas.parentElement.clientHeight || 390;
            this.renderer.setSize(w, h);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            if (this.renderer.outputEncoding !== undefined) {
                this.renderer.outputEncoding = THREE.sRGBEncoding;
            }
            if (this.renderer.toneMapping !== undefined) {
                this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
                this.renderer.toneMappingExposure = 1.05;
            }

            this.scene = new THREE.Scene();

            // Soft warm studio daylight lighting
            const hemi = new THREE.HemisphereLight(0xfffaf0, 0xd8c9b4, 1.05);
            hemi.position.set(0, 12, 0);
            this.scene.add(hemi);

            const key = new THREE.DirectionalLight(0xfff2de, 1.25);
            key.position.set(3.8, 6.5, 5.2);
            key.castShadow = true;
            key.shadow.mapSize.set(512, 512);
            key.shadow.camera.near = 0.5;
            key.shadow.camera.far = 20;
            key.shadow.camera.left = -2.5;
            key.shadow.camera.right = 2.5;
            key.shadow.camera.top = 3;
            key.shadow.camera.bottom = -1;
            key.shadow.bias = -0.0005;
            this.scene.add(key);

            const rim = new THREE.DirectionalLight(0xc2e6e0, 0.72);
            rim.position.set(-4, 3, -3.5);
            this.scene.add(rim);

            // Subtle warm sandstone pedestal & contact shadow receiver
            const floor = new THREE.Mesh(
                new THREE.CircleGeometry(3.2, 64),
                new THREE.ShadowMaterial({ opacity: 0.16 })
            );
            floor.rotation.x = -Math.PI / 2;
            floor.receiveShadow = true;
            this.scene.add(floor);

            const pedestal = new THREE.Mesh(
                new THREE.CylinderGeometry(1.05, 1.12, 0.045, 64),
                new THREE.MeshStandardMaterial({
                    color: 0xe6dccb,
                    roughness: 0.82,
                    metalness: 0.04,
                })
            );
            pedestal.position.y = -0.025;
            pedestal.receiveShadow = true;
            this.scene.add(pedestal);

            const ring = new THREE.Mesh(
                new THREE.RingGeometry(1.06, 1.11, 72),
                new THREE.MeshBasicMaterial({ color: 0xc85a32, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.003;
            this.scene.add(ring);

            this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 50);
            this.camera.position.set(0.15, 1.48, 3.65);

            this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
            this.controls.target.set(0, 1.05, 0);
            this.controls.enableDamping = true;
            this.controls.dampingFactor = 0.06;
            this.controls.minDistance = 1.45;
            this.controls.maxDistance = 6.2;
            this.controls.maxPolarAngle = Math.PI / 2 + 0.06;
            this.controls.update();

            window.addEventListener("resize", () => this.onResize());
            this.animate();
            this.bootstrapCampusRig();
        }

        bootstrapCampusRig() {
            this.showLoader(true, "Loading Campus Avatar…");
            this.loader.load(
                CAMPUS_CLIPS.idle,
                (gltf) => {
                    this.campusRoot = gltf.scene;
                    this.campusRoot.traverse((child) => {
                        if (child.isMesh) {
                            child.castShadow = true;
                            child.receiveShadow = true;
                        }
                        if (child.isBone && child.name === "mixamorig:Head") {
                            this.campusHeadBone = child;
                            this.campusHeadBaseQuat = child.quaternion.clone();
                        }
                        if (child.isBone && child.name === "mixamorig:Neck") {
                            this.campusNeckBone = child;
                            this.campusNeckBaseQuat = child.quaternion.clone();
                        }
                    });

                    this.scene.add(this.campusRoot);
                    this.campusMixer = new THREE.AnimationMixer(this.campusRoot);

                    if (gltf.animations && gltf.animations.length > 0) {
                        this.campusClips.idle = gltf.animations[0];
                        this.campusClips.greet = gltf.animations[0];
                        this.crossfadeCampusClip(gltf.animations[0], true, 0);
                    }

                    this.showLoader(false);
                    this.setStatus("Ready to sign");
                    // Silently preload common gesture clips so playback feels instant
                    ["hello", "please", "thanks", "yes", "sorry"].forEach((k) => {
                        this.loadCampusClip(k).catch(() => {});
                    });
                },
                undefined,
                (err) => {
                    console.error("Failed loading base avatar:", err);
                    this.showLoader(false);
                    this.setStatus("Avatar load failed — check glb/ path");
                }
            );
        }

        loadCampusClip(key) {
            if (this.campusClips[key]) {
                return Promise.resolve(this.campusClips[key]);
            }
            const url = CAMPUS_CLIPS[key];
            if (!url || url === "__PROCEDURAL_NO__") {
                return Promise.resolve(null);
            }
            return new Promise((resolve, reject) => {
                this.loader.load(
                    url,
                    (gltf) => {
                        if (gltf.animations && gltf.animations.length > 0) {
                            this.campusClips[key] = gltf.animations[0];
                            resolve(gltf.animations[0]);
                        } else {
                            resolve(null);
                        }
                    },
                    undefined,
                    reject
                );
            });
        }

        crossfadeCampusClip(clip, loop = false, fadeDuration = 0.35) {
            if (!this.campusMixer || !clip) return 0;
            const nextAction = this.campusMixer.clipAction(clip);
            nextAction.reset();
            nextAction.setEffectiveTimeScale(this.speed);
            nextAction.setEffectiveWeight(1);
            nextAction.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
            nextAction.clampWhenFinished = !loop;

            if (this.currentCampusAction && this.currentCampusAction !== nextAction) {
                nextAction.crossFadeFrom(this.currentCampusAction, fadeDuration, true);
            }
            nextAction.play();
            this.currentCampusAction = nextAction;
            return clip.duration || 1.6;
        }

        hideKinematicModels() {
            if (this.activeKinematicModel) {
                this.activeKinematicModel.visible = false;
                this.activeKinematicModel = null;
            }
            if (this.campusRoot) {
                this.campusRoot.visible = true;
            }
            this.activeRig = "campus";
        }

        loadAndPlayKinematic(key) {
            const url = KINEMATIC_CLIPS[key];
            if (!url) return Promise.resolve(1.4);

            const activate = (entry) => {
                if (this.campusRoot) this.campusRoot.visible = false;
                if (this.activeKinematicModel && this.activeKinematicModel !== entry.scene) {
                    this.activeKinematicModel.visible = false;
                }
                entry.scene.visible = true;
                this.activeKinematicModel = entry.scene;
                this.activeRig = "kinematic";

                this.kinematicMixer = new THREE.AnimationMixer(entry.scene);
                if (entry.animations.length > 0) {
                    const clip = entry.animations[0];
                    const act = this.kinematicMixer.clipAction(clip);
                    act.reset();
                    act.setEffectiveTimeScale(this.speed);
                    act.setLoop(THREE.LoopOnce, 1);
                    act.clampWhenFinished = true;
                    act.play();
                    return clip.duration || 1.8;
                }
                return 1.5;
            };

            if (this.kinematicModels[key]) {
                return Promise.resolve(activate(this.kinematicModels[key]));
            }

            this.showLoader(true, `Loading ${ACTION_LABELS[key] || key}…`);
            return new Promise((resolve) => {
                this.loader.load(
                    url,
                    (gltf) => {
                        gltf.scene.traverse((ch) => {
                            if (ch.isMesh) {
                                ch.castShadow = true;
                                ch.receiveShadow = true;
                                if (ch.material) {
                                    // Tint grey mannequin to warm stone/terracotta clay aesthetic!
                                    ch.material = new THREE.MeshStandardMaterial({
                                        color: ch.name.includes("Joint") ? 0xc85a32 : 0xe4d6c4,
                                        roughness: 0.48,
                                        metalness: 0.12,
                                    });
                                }
                            }
                        });
                        // Normalize height & ground feet neatly on pedestal
                        const box = new THREE.Box3().setFromObject(gltf.scene);
                        const height = Math.max(0.1, box.max.y - box.min.y);
                        const scale = 1.72 / height;
                        gltf.scene.scale.setScalar(scale);
                        gltf.scene.position.y = -box.min.y * scale;

                        this.scene.add(gltf.scene);
                        this.kinematicModels[key] = { scene: gltf.scene, animations: gltf.animations };
                        this.showLoader(false);
                        resolve(activate(this.kinematicModels[key]));
                    },
                    undefined,
                    () => {
                        this.showLoader(false);
                        resolve(1.2);
                    }
                );
            });
        }

        async playAction(actionKey, speakText = null) {
            const label = ACTION_LABELS[actionKey] || actionKey;
            this.setStatus(`Signing: ${label}`);

            if (speakText && this.autoSpeak) {
                this.speak(speakText, this.lang);
            }

            if (actionKey === "no") {
                this.hideKinematicModels();
                if (this.campusClips.idle) {
                    this.crossfadeCampusClip(this.campusClips.idle, true, 0.25);
                }
                this.proceduralNoTimer = 0;
                return 1.65;
            }

            if (KINEMATIC_CLIPS[actionKey]) {
                const dur = await this.loadAndPlayKinematic(actionKey);
                return dur / this.speed;
            }

            this.hideKinematicModels();
            const resolvedKey = CAMPUS_CLIPS[actionKey] ? actionKey : "greet";
            const clip = await this.loadCampusClip(resolvedKey);
            if (clip) {
                const isIdle = resolvedKey === "idle";
                const dur = this.crossfadeCampusClip(clip, isIdle, 0.35);
                return dur / this.speed;
            }
            return 1.4;
        }

        switchRig(mode) {
            if (mode === "kinematic") {
                this.playAction("thankful");
            } else {
                this.hideKinematicModels();
                this.playAction("idle");
            }
        }

        setSpeed(val) {
            this.speed = Math.max(0.5, Math.min(1.8, Number(val) || 1.1));
            if (this.currentCampusAction) {
                this.currentCampusAction.setEffectiveTimeScale(this.speed);
            }
        }

        setCameraPreset(preset) {
            if (!this.camera || !this.controls) return;
            const map = {
                front: { pos: [0.0, 1.42, 3.65], target: [0, 1.04, 0] },
                upper: { pos: [0.0, 1.48, 2.05], target: [0, 1.32, 0] },
                threeQuarter: { pos: [1.65, 1.55, 3.1], target: [0, 1.05, 0] },
                reset: { pos: [0.15, 1.48, 3.65], target: [0, 1.05, 0] },
            };
            const p = map[preset] || map.reset;
            this.camera.position.set(...p.pos);
            this.controls.target.set(...p.target);
            this.controls.update();
        }

        zoom(factor) {
            if (!this.camera || !this.controls) return;
            const offset = new THREE.Vector3().copy(this.camera.position).sub(this.controls.target);
            offset.multiplyScalar(factor);
            const len = offset.length();
            if (len >= this.controls.minDistance && len <= this.controls.maxDistance) {
                this.camera.position.copy(this.controls.target).add(offset);
            }
        }

        signSentence(text, options = {}) {
            const raw = (text || "").trim();
            if (!raw) return;

            this.queueToken += 1;
            const myToken = this.queueToken;
            this.queue = [];
            this.queueHistory = [];

            const normalized = raw.toLowerCase().replace(/thank you/g, "thank_you");
            const words = normalized.split(/\s+/).filter(Boolean);

            words.forEach((word) => {
                const clean = word.replace(/[^a-z_]/g, "");
                const mapped = WORD_TO_ACTION[clean];
                if (mapped) {
                    this.queue.push({
                        type: "action",
                        action: mapped,
                        word: clean === "thank_you" ? "thank you" : clean,
                        status: "pending",
                    });
                } else if (clean) {
                    this.queue.push({
                        type: "speech",
                        word: word,
                        status: "pending",
                    });
                }
            });

            if (this.queue.length === 0) return;

            this.isQueueRunning = true;
            this.queueHistory = this.queue.map((item) => ({ ...item }));
            this.onQueueUpdate(this.queueHistory, -1);

            const step = async (idx) => {
                if (myToken !== this.queueToken) return;
                if (idx >= this.queueHistory.length) {
                    this.isQueueRunning = false;
                    this.onQueueUpdate(this.queueHistory, -1);
                    setTimeout(() => {
                        if (myToken === this.queueToken) {
                            this.hideKinematicModels();
                            if (this.campusClips.idle) {
                                this.crossfadeCampusClip(this.campusClips.idle, true, 0.5);
                            }
                            this.setStatus("Sequence complete · Ready");
                        }
                    }, 900);
                    return;
                }

                this.queueHistory.forEach((item, i) => {
                    item.status = i < idx ? "done" : i === idx ? "active" : "pending";
                });
                this.onQueueUpdate(this.queueHistory, idx);

                const item = this.queueHistory[idx];
                let waitMs = 1100;
                if (item.type === "action") {
                    const durSec = await this.playAction(item.action, options.speakPerWord === false ? null : item.word);
                    waitMs = Math.max(950, Math.min(3400, durSec * 780));
                } else {
                    this.setStatus(`Caption: "${item.word}"`);
                    if (this.autoSpeak && options.speakPerWord !== false) {
                        this.speak(item.word, this.lang);
                    }
                    waitMs = Math.max(700, item.word.length * 85);
                }

                setTimeout(() => step(idx + 1), waitMs);
            };

            if (options.speakFullSentence && this.autoSpeak) {
                this.speak(raw, this.lang);
            }
            step(0);
        }

        async speak(text, lang = "en") {
            const clean = (text || "").trim();
            if (!clean) return;

            // Stop previous playback
            if (this.currentAudio) {
                this.currentAudio.pause();
                this.currentAudio = null;
            }
            if ("speechSynthesis" in window) {
                window.speechSynthesis.cancel();
            }

            // Try unified backend TTS first (Amazon Polly -> gTTS) when available
            try {
                const res = await fetch("/api/tts", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ text: clean, lang }),
                });
                if (res.ok) {
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    const audio = new Audio(url);
                    this.currentAudio = audio;
                    audio.onended = () => URL.revokeObjectURL(url);
                    await audio.play();
                    return;
                }
            } catch (e) {
                // Static hosting or offline — fall through cleanly to Web Speech API
            }

            if ("speechSynthesis" in window) {
                const utter = new SpeechSynthesisUtterance(clean);
                const hasHindi = /[\u0900-\u097F]/.test(clean) || lang === "hi";
                utter.lang = hasHindi ? "hi-IN" : "en-IN";
                utter.rate = 0.98;
                window.speechSynthesis.speak(utter);
            }
        }

        setStatus(msg) {
            if (this.statusEl) this.statusEl.textContent = msg;
            this.onStatusChange(msg);
        }

        showLoader(show, msg = "Loading 3D asset…") {
            if (!this.loaderEl) return;
            const span = this.loaderEl.querySelector("span");
            if (span) span.textContent = msg;
            this.loaderEl.classList.toggle("active", Boolean(show));
        }

        onResize() {
            if (!this.canvas || !this.renderer || !this.camera) return;
            const parent = this.canvas.parentElement;
            const w = parent.clientWidth || 640;
            const h = parent.clientHeight || 390;
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(w, h);
        }

        animate() {
            requestAnimationFrame(() => this.animate());
            if (!this.clock) return;
            const delta = this.clock.getDelta();

            if (this.activeRig === "campus" && this.campusMixer) {
                this.campusMixer.update(delta);
            } else if (this.activeRig === "kinematic" && this.kinematicMixer) {
                this.kinematicMixer.update(delta);
            }

            // Procedural "No" head-shake layered cleanly on top of idle posture
            if (this.proceduralNoTimer >= 0 && this.campusHeadBone) {
                this.proceduralNoTimer += delta;
                const dur = 1.5;
                if (this.proceduralNoTimer < dur) {
                    const p = this.proceduralNoTimer / dur;
                    const env = Math.sin(p * Math.PI);
                    const yaw = Math.sin(this.proceduralNoTimer * 14) * 0.34 * env;
                    const qDelta = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
                    this.campusHeadBone.quaternion.multiply(qDelta);
                } else {
                    this.proceduralNoTimer = -1;
                }
            }

            if (this.controls) this.controls.update();
            if (this.renderer && this.scene && this.camera) {
                this.renderer.render(this.scene, this.camera);
            }
        }
    }

    global.SignAvatarEngine = SignAvatarEngine;
})(window);
