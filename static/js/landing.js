/**
 * SignLink Campus — Landing Page Interactive 3D & Motion Engine
 *
 * 1. Three.js daylight 21-landmark MediaPipe 3D hand constellation + campus rings
 *    (warm ceramic terracotta, botanical teal, brushed brass — ZERO dark/navy theme).
 * 2. GSAP + ScrollTrigger choreography (masked hero reveal, scrubbed 3D camera
 *    and hand constellation motion, staggered section reveals, animated counters).
 * 3. Live /api/health & /api/aws/status probe to reflect real backend status.
 * 4. Fails gracefully if WebGL or CDNs are unavailable so all text stays visible.
 */

(function () {
    "use strict";

    // ---------------- Scroll Progress Bar & Sticky Nav ----------------
    const progressEl = document.getElementById("scrollProgress");
    const navEl = document.getElementById("siteNav");

    function updateChrome() {
        const scrollTop = window.scrollY || document.documentElement.scrollTop;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        if (progressEl) {
            progressEl.style.width = `${Math.min(100, (scrollTop / maxScroll) * 100)}%`;
        }
        if (navEl) {
            navEl.classList.toggle("scrolled", scrollTop > 36);
        }
    }
    window.addEventListener("scroll", updateChrome, { passive: true });
    updateChrome();

    // ---------------- Scroll-Linked State for Three.js ----------------
    const scrollState = { progress: 0 };
    const mouseState = { x: 0, y: 0, targetX: 0, targetY: 0 };

    window.addEventListener("pointermove", (e) => {
        mouseState.targetX = (e.clientX / window.innerWidth - 0.5) * 2;
        mouseState.targetY = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });

    // ---------------- Three.js Daylight 21-Landmark Hand Constellation ----------------
    function initHeroScene() {
        if (typeof THREE === "undefined") return;
        const canvas = document.getElementById("hero-canvas");
        if (!canvas) return;

        let renderer;
        try {
            renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: true,
                alpha: true,
                powerPreference: "high-performance",
            });
        } catch (err) {
            console.warn("WebGL unavailable, skipping 3D hero scene.", err);
            return;
        }

        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(window.innerWidth, window.innerHeight);
        if (renderer.outputEncoding !== undefined) {
            renderer.outputEncoding = THREE.sRGBEncoding;
        }

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
        camera.position.set(0, 0.25, 8.4);

        // Warm studio daylight lighting
        const hemiLight = new THREE.HemisphereLight(0xfffaf2, 0xe2d4c2, 1.05);
        hemiLight.position.set(0, 12, 0);
        scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight(0xfff0dc, 1.25);
        keyLight.position.set(6, 7, 6);
        scene.add(keyLight);

        const rimLight = new THREE.DirectionalLight(0xc2e6e0, 0.85);
        rimLight.position.set(-6, 2, -4);
        scene.add(rimLight);

        // Root group shifted right on desktop so left editorial copy stays airy
        const world = new THREE.Group();
        scene.add(world);

        function positionWorldForViewport() {
            const isNarrow = window.innerWidth < 920;
            world.position.set(isNarrow ? 0 : 2.35, isNarrow ? 0.9 : 0.15, isNarrow ? -1.4 : 0);
            world.scale.setScalar(isNarrow ? 0.72 : 1.0);
        }
        positionWorldForViewport();

        // Approximate 3D MediaPipe 21 Hand Landmarks (graceful open welcoming hand)
        const landmarks = [
            [0.00, -1.75, 0.00], // 0  wrist
            [-0.58, -1.35, 0.18], // 1  thumb cmc
            [-1.02, -0.82, 0.30], // 2  thumb mcp
            [-1.34, -0.34, 0.34], // 3  thumb ip
            [-1.58,  0.10, 0.36], // 4  thumb tip
            [-0.56, -0.38, 0.04], // 5  index mcp
            [-0.72,  0.34, 0.02], // 6  index pip
            [-0.81,  0.90, 0.05], // 7  index dip
            [-0.86,  1.42, 0.09], // 8  index tip
            [-0.08, -0.28, 0.00], // 9  middle mcp
            [-0.12,  0.54, -0.02], // 10 middle pip
            [-0.14,  1.18, 0.01], // 11 middle dip
            [-0.15,  1.72, 0.04], // 12 middle tip
            [0.39, -0.38, -0.04], // 13 ring mcp
            [0.48,  0.38, -0.06], // 14 ring pip
            [0.54,  0.98, -0.02], // 15 ring dip
            [0.58,  1.48, 0.02], // 16 ring tip
            [0.82, -0.62, -0.08], // 17 pinky mcp
            [1.04, -0.02, -0.06], // 18 pinky pip
            [1.18,  0.46, -0.01], // 19 pinky dip
            [1.28,  0.90, 0.05], // 20 pinky tip
        ];

        const connections = [
            [0, 1], [1, 2], [2, 3], [3, 4],
            [0, 5], [5, 6], [6, 7], [7, 8],
            [5, 9], [9, 10], [10, 11], [11, 12],
            [9, 13], [13, 14], [14, 15], [15, 16],
            [13, 17], [17, 18], [18, 19], [19, 20],
            [0, 17],
        ];

        const fingertipSet = new Set([4, 8, 12, 16, 20]);

        const matTerracotta = new THREE.MeshPhysicalMaterial({
            color: 0xc85a32,
            roughness: 0.28,
            metalness: 0.08,
            clearcoat: 0.45,
            clearcoatRoughness: 0.22,
        });
        const matTeal = new THREE.MeshPhysicalMaterial({
            color: 0x1f6f66,
            roughness: 0.30,
            metalness: 0.14,
            clearcoat: 0.4,
        });
        const matBrass = new THREE.MeshStandardMaterial({
            color: 0xd99b43,
            roughness: 0.32,
            metalness: 0.55,
        });
        const matBone = new THREE.MeshStandardMaterial({
            color: 0x6c8e88,
            roughness: 0.42,
            metalness: 0.25,
            transparent: true,
            opacity: 0.72,
        });

        const handGroup = new THREE.Group();
        world.add(handGroup);

        const jointMeshes = [];
        const baseVectors = landmarks.map((p) => new THREE.Vector3(p[0], p[1], p[2]));

        baseVectors.forEach((vec, idx) => {
            const isTip = fingertipSet.has(idx);
            const isWrist = idx === 0;
            const radius = isWrist ? 0.165 : isTip ? 0.135 : 0.095;
            const mat = isTip ? matTerracotta : isWrist ? matBrass : matTeal;
            const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 28, 28), mat);
            sphere.position.copy(vec);
            handGroup.add(sphere);
            jointMeshes.push({ mesh: sphere, base: vec.clone(), idx });

            if (isTip || isWrist) {
                const halo = new THREE.Mesh(
                    new THREE.TorusGeometry(radius + 0.085, 0.014, 12, 36),
                    isWrist ? matBrass : matTerracotta
                );
                halo.position.copy(vec);
                halo.rotation.x = Math.PI * 0.15;
                sphere.add(halo);
                halo.position.set(0, 0, 0);
            }
        });

        // Smooth cylindrical bone links
        const boneUnitGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 14);
        const boneLinks = connections.map(([a, b]) => {
            const mesh = new THREE.Mesh(boneUnitGeo, matBone);
            handGroup.add(mesh);
            return { mesh, a, b };
        });

        const upVec = new THREE.Vector3(0, 1, 0);
        const tmpDir = new THREE.Vector3();
        function updateBones() {
            boneLinks.forEach(({ mesh, a, b }) => {
                const pa = jointMeshes[a].mesh.position;
                const pb = jointMeshes[b].mesh.position;
                tmpDir.subVectors(pb, pa);
                const len = tmpDir.length();
                mesh.scale.set(1, Math.max(len, 0.001), 1);
                mesh.position.addVectors(pa, pb).multiplyScalar(0.5);
                mesh.quaternion.setFromUnitVectors(upVec, tmpDir.normalize());
            });
        }
        updateBones();

        // Warm translucent architectural glass halo rings representing 2-way campus signal
        const ringGroup = new THREE.Group();
        world.add(ringGroup);

        const outerRing = new THREE.Mesh(
            new THREE.TorusGeometry(2.65, 0.018, 16, 128),
            new THREE.MeshStandardMaterial({
                color: 0xc85a32,
                roughness: 0.35,
                metalness: 0.3,
                transparent: true,
                opacity: 0.32,
            })
        );
        outerRing.rotation.set(1.15, 0.25, 0.1);
        ringGroup.add(outerRing);

        const innerRing = new THREE.Mesh(
            new THREE.TorusGeometry(2.15, 0.014, 16, 128),
            new THREE.MeshStandardMaterial({
                color: 0x1f6f66,
                roughness: 0.35,
                metalness: 0.3,
                transparent: true,
                opacity: 0.38,
            })
        );
        innerRing.rotation.set(-0.95, 0.45, 0.3);
        ringGroup.add(innerRing);

        // 4 orbiting campus nodes (Lecture Hall, Library, Hostel/Mess, Admin Desk)
        const orbiterColors = [0xc85a32, 0x1f6f66, 0xc9821e, 0x4a443e];
        const orbiters = orbiterColors.map((col, idx) => {
            const g = new THREE.OctahedronGeometry(0.11, 1);
            const m = new THREE.MeshPhysicalMaterial({
                color: col,
                roughness: 0.24,
                metalness: 0.1,
                clearcoat: 0.6,
            });
            const mesh = new THREE.Mesh(g, m);
            ringGroup.add(mesh);
            return { mesh, angle: (idx / 4) * Math.PI * 2, radius: idx % 2 === 0 ? 2.65 : 2.15, ring: idx % 2 === 0 ? outerRing : innerRing };
        });

        // Subtle warm paper backdrop floating beads
        const moteCount = 46;
        const moteGeo = new THREE.BufferGeometry();
        const motePos = new Float32Array(moteCount * 3);
        for (let i = 0; i < moteCount; i++) {
            motePos[i * 3] = (Math.random() - 0.5) * 14;
            motePos[i * 3 + 1] = (Math.random() - 0.5) * 9;
            motePos[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1.5;
        }
        moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
        const moteMat = new THREE.PointsMaterial({
            color: 0xc88255,
            size: 0.065,
            transparent: true,
            opacity: 0.38,
        });
        const motes = new THREE.Points(moteGeo, moteMat);
        scene.add(motes);

        const clock = new THREE.Clock();

        function renderLoop() {
            requestAnimationFrame(renderLoop);
            const t = clock.getElapsedTime();

            // Smooth mouse follow
            mouseState.x += (mouseState.targetX - mouseState.x) * 0.05;
            mouseState.y += (mouseState.targetY - mouseState.y) * 0.05;

            const p = scrollState.progress;

            // Gentle living breathing motion on the 21 hand landmarks
            const spread = 1 + p * 0.18;
            for (let i = 0; i < jointMeshes.length; i++) {
                const item = jointMeshes[i];
                const wave = Math.sin(t * 1.45 + item.idx * 0.38) * 0.045;
                item.mesh.position.set(
                    item.base.x * spread,
                    item.base.y * spread + wave,
                    item.base.z + Math.cos(t * 1.1 + item.idx * 0.5) * 0.05
                );
            }
            updateBones();

            // Graceful scroll choreography + subtle cursor tilt
            handGroup.rotation.y = Math.sin(t * 0.38) * 0.22 + mouseState.x * 0.28 + p * Math.PI * 0.9;
            handGroup.rotation.x = Math.cos(t * 0.28) * 0.08 + mouseState.y * 0.16 - p * 0.25;
            handGroup.rotation.z = Math.sin(t * 0.25) * 0.05;

            outerRing.rotation.z = t * 0.16 + p * 1.4;
            innerRing.rotation.z = -t * 0.21 - p * 1.1;

            orbiters.forEach((orb, idx) => {
                const a = orb.angle + t * (0.28 + idx * 0.04) + p * 2.2;
                const local = new THREE.Vector3(Math.cos(a) * orb.radius, Math.sin(a) * orb.radius, 0);
                local.applyEuler(orb.ring.rotation);
                orb.mesh.position.copy(local);
                orb.mesh.rotation.y = t * 0.9;
            });

            motes.rotation.y = t * 0.025 + mouseState.x * 0.05;
            motes.position.y = -p * 1.2;

            // Fade constellation smoothly downward so lower sections stay crisp and airy
            const shiftX = window.innerWidth < 920 ? 0 : 2.35 - p * 1.8;
            world.position.x += (shiftX - world.position.x) * 0.06;
            world.position.y += ((window.innerWidth < 920 ? 0.9 : 0.15) - p * 1.1 - world.position.y) * 0.06;

            camera.position.z = 8.4 + p * 1.8;
            renderer.render(scene, camera);
        }

        renderLoop();

        window.addEventListener("resize", () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
            positionWorldForViewport();
        });
    }

    // ---------------- GSAP + ScrollTrigger Animations ----------------
    function initGSAP() {
        if (typeof gsap === "undefined") return;
        if (typeof ScrollTrigger !== "undefined") {
            gsap.registerPlugin(ScrollTrigger);
            ScrollTrigger.create({
                trigger: document.body,
                start: "top top",
                end: "bottom bottom",
                onUpdate: (self) => {
                    scrollState.progress = self.progress;
                },
            });
        }

        // Hero entrance (safe: uses immediateRender:true only once GSAP is present)
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.from(".hero .eyebrow", { y: 18, opacity: 0, duration: 0.65 })
            .from(".hero-title .line-inner", { yPercent: 112, duration: 0.85, stagger: 0.11 }, "-=0.35")
            .from(".hero-subtitle", { y: 20, opacity: 0, duration: 0.7 }, "-=0.5")
            .from(".hero-actions .btn", { y: 16, opacity: 0, duration: 0.55, stagger: 0.1 }, "-=0.45")
            .from(".hero-proof-row", { opacity: 0, y: 12, duration: 0.55 }, "-=0.35")
            .from(".hero-stage-card", { y: 28, opacity: 0, scale: 0.97, duration: 0.8 }, "-=0.7");

        if (typeof ScrollTrigger === "undefined") return;

        // Animated counters
        document.querySelectorAll("[data-count]").forEach((el) => {
            const target = Number(el.getAttribute("data-count"));
            const prefix = el.getAttribute("data-prefix") || "";
            const suffix = el.getAttribute("data-suffix") || "";
            const obj = { val: 0 };
            ScrollTrigger.create({
                trigger: el,
                start: "top 88%",
                once: true,
                onEnter: () => {
                    gsap.to(obj, {
                        val: target,
                        duration: 1.2,
                        ease: "power2.out",
                        onUpdate: () => {
                            el.textContent = `${prefix}${Math.round(obj.val)}${suffix}`;
                        },
                    });
                },
            });
        });

        // Staggered reveal batches
        [
            ".metric-card",
            ".bridge-card",
            ".zone-card",
            ".aws-tile",
            ".vocab-card",
        ].forEach((selector) => {
            const nodes = document.querySelectorAll(selector);
            if (!nodes.length) return;
            gsap.from(nodes, {
                y: 26,
                opacity: 0,
                duration: 0.7,
                stagger: 0.08,
                ease: "power2.out",
                clearProps: "transform",
                scrollTrigger: {
                    trigger: nodes[0].parentElement,
                    start: "top 84%",
                    once: true,
                },
            });
        });

        gsap.from(".studio-preview", {
            y: 34,
            opacity: 0,
            duration: 0.85,
            ease: "power3.out",
            scrollTrigger: {
                trigger: ".studio-preview",
                start: "top 84%",
                once: true,
            },
        });
    }

    // ---------------- Probe Live Backend / AWS Status ----------------
    async function probeServerStatus() {
        const badge = document.getElementById("awsLiveStatus");
        const detail = document.getElementById("awsLiveDetail");
        if (!badge || !detail) return;

        try {
            const res = await fetch("/api/aws/status", { cache: "no-store" });
            if (!res.ok) throw new Error("Static host");
            const data = await res.json();
            const liveAny =
                data.services?.dynamodb?.configured ||
                data.services?.s3?.configured ||
                data.services?.polly?.configured;

            badge.textContent = liveAny
                ? `Connected · AWS ${data.region}`
                : "Local FastAPI Live · AWS Free-Tier Ready";
            detail.textContent = data.architecture_note || "";
        } catch (err) {
            badge.textContent = "Edge Static Preview · Zero-Backend Mode";
            detail.textContent = "Deploy static/ to S3 + CloudFront, or run python app.py locally for live PyTorch BiLSTM webcam detection.";
        }
    }

    initHeroScene();
    initGSAP();
    probeServerStatus();
})();
