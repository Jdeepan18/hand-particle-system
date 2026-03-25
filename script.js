// ─────────────────────────────────────────────
// 3D Hand-Controlled Particle System
// Three.js + MediaPipe Hands
// ─────────────────────────────────────────────

(() => {
  "use strict";

  // ─── Config ──────────────────────────────────
  const CONFIG = {
    particleCount: 3000,
    forceRadius: 3.0,
    forceStrength: 0.04,
    mode: "mirror",          // "attract" | "repel" | "swirl" | "mirror"
    damping: 0.96,
    returnSpeed: 0.008,
    mirrorLerp: 0.06,        // How fast particles converge to hand shape
    mirrorSpread: 0.12,      // Noise around hand skeleton points
  };

  // ─── DOM References ──────────────────────────
  const video = document.getElementById("webcam");
  const canvasEl = document.getElementById("canvas");
  const loadingScreen = document.getElementById("loading-screen");
  const statusIndicator = document.getElementById("status-indicator");
  const statusText = document.getElementById("status-text");
  const fpsDisplay = document.getElementById("fps");
  const particleCountLabel = document.getElementById("particle-count-label");
  const radiusLabel = document.getElementById("radius-label");
  const strengthLabel = document.getElementById("strength-label");

  // ─── Three.js Setup ──────────────────────────
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x000000, 0.06);

  const camera = new THREE.PerspectiveCamera(
    75,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );
  camera.position.z = 6;

  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: true,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(0x000000, 0);

  // ─── Hand Skeleton Definition ────────────────
  // MediaPipe hand landmark connections forming the skeleton
  const HAND_CONNECTIONS = [
    // Thumb
    [0, 1], [1, 2], [2, 3], [3, 4],
    // Index finger
    [0, 5], [5, 6], [6, 7], [7, 8],
    // Middle finger
    [5, 9], [9, 10], [10, 11], [11, 12],
    // Ring finger
    [9, 13], [13, 14], [14, 15], [15, 16],
    // Pinky
    [13, 17], [17, 18], [18, 19], [19, 20],
    // Palm base
    [0, 17],
  ];

  // Per-finger color assignments (hue values) for a rainbow hand
  const LANDMARK_FINGER = new Uint8Array(21);
  // 0 = palm/wrist, 1 = thumb, 2 = index, 3 = middle, 4 = ring, 5 = pinky
  LANDMARK_FINGER[0] = 0;
  [1, 2, 3, 4].forEach(i => LANDMARK_FINGER[i] = 1);
  [5, 6, 7, 8].forEach(i => LANDMARK_FINGER[i] = 2);
  [9, 10, 11, 12].forEach(i => LANDMARK_FINGER[i] = 3);
  [13, 14, 15, 16].forEach(i => LANDMARK_FINGER[i] = 4);
  [17, 18, 19, 20].forEach(i => LANDMARK_FINGER[i] = 5);

  const FINGER_COLORS = [
    [0.7, 0.5, 1.0],   // Palm — lavender
    [1.0, 0.3, 0.4],   // Thumb — coral
    [1.0, 0.6, 0.2],   // Index — amber
    [0.3, 1.0, 0.5],   // Middle — green
    [0.2, 0.6, 1.0],   // Ring — blue
    [0.8, 0.3, 1.0],   // Pinky — purple
  ];

  // ─── Particle System ────────────────────────
  let particleCount = CONFIG.particleCount;
  let geometry, material, particles;
  let velocities;
  let originalPositions;
  let colorArray;
  let targetPositions;       // For mirror mode
  let particleAssignments;   // Which skeleton segment each particle belongs to
  let particleFingerIds;     // Which finger color to use

  function createParticles(count) {
    if (particles) {
      scene.remove(particles);
      geometry.dispose();
      material.dispose();
    }

    particleCount = count;
    geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    colorArray = new Float32Array(particleCount * 3);
    velocities = new Float32Array(particleCount * 3);
    originalPositions = new Float32Array(particleCount * 3);
    targetPositions = new Float32Array(particleCount * 3);
    particleAssignments = new Uint16Array(particleCount);
    particleFingerIds = new Uint8Array(particleCount);

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;

      // Distribute in a sphere
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 2.5 + Math.random() * 2;

      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = (Math.random() - 0.5) * 3;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      originalPositions[i3] = x;
      originalPositions[i3 + 1] = y;
      originalPositions[i3 + 2] = z;

      targetPositions[i3] = x;
      targetPositions[i3 + 1] = y;
      targetPositions[i3 + 2] = z;

      velocities[i3] = 0;
      velocities[i3 + 1] = 0;
      velocities[i3 + 2] = 0;

      // Pre-assign each particle to a skeleton segment
      particleAssignments[i] = i % HAND_CONNECTIONS.length;

      // Base color: cool purple-blue
      const t = Math.random();
      colorArray[i3] = 0.3 + t * 0.4;
      colorArray[i3 + 1] = 0.15 + t * 0.2;
      colorArray[i3 + 2] = 0.8 + t * 0.2;
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colorArray, 3));

    material = new THREE.PointsMaterial({
      size: 0.025,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    particles = new THREE.Points(geometry, material);
    scene.add(particles);
  }

  createParticles(CONFIG.particleCount);

  // ─── Hand Tracking State ─────────────────────
  let handX = 0;
  let handY = 0;
  let handDetected = false;
  let smoothHandX = 0;
  let smoothHandY = 0;

  // All 21 landmarks in scene-space (smoothed)
  const landmarksScene = new Array(21);
  const landmarksSmooth = new Array(21);
  for (let i = 0; i < 21; i++) {
    landmarksScene[i] = { x: 0, y: 0, z: 0 };
    landmarksSmooth[i] = { x: 0, y: 0, z: 0 };
  }

  // ─── Mouse / Touch Fallback ──────────────────
  let mouseActive = false;
  let mouseX = 0;
  let mouseY = 0;

  function onPointerMove(e) {
    const x = e.clientX || (e.touches && e.touches[0].clientX) || 0;
    const y = e.clientY || (e.touches && e.touches[0].clientY) || 0;
    mouseX = ((x / window.innerWidth) - 0.5) * -12;
    mouseY = ((y / window.innerHeight) - 0.5) * -10;
    mouseActive = true;
    handX = mouseX;
    handY = mouseY;
    handDetected = true;

    // For mirror mode, simulate a simple open-hand at mouse position
    simulateHandAtPosition(mouseX, mouseY);
  }

  function onPointerLeave() {
    mouseActive = false;
    handDetected = false;
  }

  // Generates a synthetic 21-landmark hand at a position (for mouse fallback)
  function simulateHandAtPosition(cx, cy) {
    const scale = 1.2;
    // Approximate open hand landmark offsets from center (normalized)
    const offsets = [
      [0, 0.8],      // 0  Wrist
      [-0.5, 0.4],   // 1  Thumb CMC
      [-0.8, 0.1],   // 2  Thumb MCP
      [-1.0, -0.2],  // 3  Thumb IP
      [-1.1, -0.5],  // 4  Thumb tip
      [-0.3, -0.2],  // 5  Index MCP
      [-0.35, -0.7], // 6  Index PIP
      [-0.35, -1.0], // 7  Index DIP
      [-0.35, -1.3], // 8  Index tip
      [-0.1, -0.25], // 9  Middle MCP
      [-0.1, -0.8],  // 10 Middle PIP
      [-0.1, -1.1],  // 11 Middle DIP
      [-0.1, -1.4],  // 12 Middle tip
      [0.1, -0.2],   // 13 Ring MCP
      [0.12, -0.7],  // 14 Ring PIP
      [0.12, -1.0],  // 15 Ring DIP
      [0.12, -1.25], // 16 Ring tip
      [0.3, -0.1],   // 17 Pinky MCP
      [0.35, -0.55], // 18 Pinky PIP
      [0.35, -0.8],  // 19 Pinky DIP
      [0.35, -1.0],  // 20 Pinky tip
    ];
    for (let i = 0; i < 21; i++) {
      landmarksScene[i].x = cx + offsets[i][0] * scale;
      landmarksScene[i].y = cy + offsets[i][1] * scale;
      landmarksScene[i].z = 0;
    }
  }

  canvasEl.addEventListener("mousemove", onPointerMove);
  canvasEl.addEventListener("touchmove", (e) => { e.preventDefault(); onPointerMove(e); }, { passive: false });
  canvasEl.addEventListener("mouseleave", onPointerLeave);
  canvasEl.addEventListener("touchend", onPointerLeave);

  // ─── MediaPipe Hands Setup ───────────────────
  function initHandTracking() {
    setStatus("connecting", "Loading hand tracking model…");

    let hands;
    try {
      hands = new Hands({
        locateFile: (file) =>
          `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`,
      });
    } catch (err) {
      console.error("Failed to create Hands instance:", err);
      enableMouseFallback("Hand model failed to load — using mouse");
      return;
    }

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });

    hands.onResults((results) => {
      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const landmarks = results.multiHandLandmarks[0];

        // Convert all 21 landmarks to scene coordinates
        for (let i = 0; i < 21; i++) {
          const lm = landmarks[i];
          // Mirror X, scale to scene dimensions
          landmarksScene[i].x = -(lm.x - 0.5) * 12;
          landmarksScene[i].y = -(lm.y - 0.5) * 10;
          landmarksScene[i].z = -(lm.z) * 4; // MediaPipe z is relative depth
        }

        // Palm center (landmark 9) for force-based modes
        const palm = landmarks[9];
        handX = -(palm.x - 0.5) * 12;
        handY = -(palm.y - 0.5) * 10;

        handDetected = true;
        mouseActive = false; // Camera takes priority

        if (statusIndicator.className !== "connected") {
          setStatus("connected", "Hand detected ✓");
        }
      } else {
        if (!mouseActive) {
          handDetected = false;
        }
        if (statusIndicator.className !== "connecting" && !mouseActive) {
          setStatus("connecting", "Searching for hand…");
        }
      }
    });

    // Use getUserMedia directly — bypass the MediaPipe Camera utility
    // which has known issues on some platforms.
    navigator.mediaDevices
      .getUserMedia({ video: { width: 640, height: 480, facingMode: "user" } })
      .then((stream) => {
        video.srcObject = stream;
        video.setAttribute("playsinline", "");
        video.setAttribute("autoplay", "");

        video.onloadedmetadata = () => {
          video.play();
          console.log("Camera stream active:", video.videoWidth, "x", video.videoHeight);
          loadingScreen.classList.add("hidden");
          setStatus("connecting", "Camera active — show your hand");

          // Manual frame loop — send video frames to MediaPipe Hands
          let processing = false;
          async function processFrame() {
            if (!processing && video.readyState >= 2) {
              processing = true;
              try {
                await hands.send({ image: video });
              } catch (e) {
                // Intermittent frame errors are normal, ignore
              }
              processing = false;
            }
            requestAnimationFrame(processFrame);
          }
          requestAnimationFrame(processFrame);
        };
      })
      .catch((err) => {
        console.error("getUserMedia error:", err.name, err.message);
        enableMouseFallback("Camera: " + err.message + " — use mouse instead");
      });
  }

  function enableMouseFallback(msg) {
    loadingScreen.classList.add("hidden");
    setStatus("connecting", msg);
    console.log("Mouse/touch fallback active");
  }

  // ─── Status Helper ───────────────────────────
  function setStatus(state, text) {
    statusIndicator.className = state;
    statusText.textContent = text;
  }

  // ─── Compute Mirror Targets ──────────────────
  // Build a dense set of target points along the hand skeleton,
  // then assign each particle a target position with some noise.
  function computeMirrorTargets() {
    // First smooth the landmarks
    const sm = 0.25;
    for (let i = 0; i < 21; i++) {
      landmarksSmooth[i].x += (landmarksScene[i].x - landmarksSmooth[i].x) * sm;
      landmarksSmooth[i].y += (landmarksScene[i].y - landmarksSmooth[i].y) * sm;
      landmarksSmooth[i].z += (landmarksScene[i].z - landmarksSmooth[i].z) * sm;
    }

    // Build skeleton sample points along each connection
    // More particles per segment = denser coverage
    const particlesPerSegment = Math.floor(particleCount / HAND_CONNECTIONS.length);
    const spread = CONFIG.mirrorSpread;

    for (let seg = 0; seg < HAND_CONNECTIONS.length; seg++) {
      const [a, b] = HAND_CONNECTIONS[seg];
      const la = landmarksSmooth[a];
      const lb = landmarksSmooth[b];

      // Determine finger color for this segment
      const fingerA = LANDMARK_FINGER[a];
      const fingerB = LANDMARK_FINGER[b];

      const startIdx = seg * particlesPerSegment;
      const endIdx = (seg === HAND_CONNECTIONS.length - 1)
        ? particleCount
        : (seg + 1) * particlesPerSegment;

      for (let i = startIdx; i < endIdx; i++) {
        const i3 = i * 3;
        // Random interpolation along the segment
        const t = Math.random();

        // Linearly interpolate between the two landmarks
        const tx = la.x + (lb.x - la.x) * t;
        const ty = la.y + (lb.y - la.y) * t;
        const tz = la.z + (lb.z - la.z) * t;

        // Add gaussian-ish noise for natural look
        const noiseX = (Math.random() - 0.5) * 2 * spread;
        const noiseY = (Math.random() - 0.5) * 2 * spread;
        const noiseZ = (Math.random() - 0.5) * 2 * spread * 0.5;

        targetPositions[i3] = tx + noiseX;
        targetPositions[i3 + 1] = ty + noiseY;
        targetPositions[i3 + 2] = tz + noiseZ;

        // Blend finger color for this particle
        const finger = Math.random() < 0.5 ? fingerA : fingerB;
        particleFingerIds[i] = finger;
      }
    }
  }

  // ─── Animation Loop ──────────────────────────
  let lastTime = performance.now();
  let frameCount = 0;
  let fpsTimer = 0;
  let time = 0;

  function animate(now) {
    requestAnimationFrame(animate);

    const delta = (now - lastTime) / 1000;
    lastTime = now;
    time += delta;

    // FPS counter
    frameCount++;
    fpsTimer += delta;
    if (fpsTimer >= 0.5) {
      fpsDisplay.textContent = Math.round(frameCount / fpsTimer) + " FPS";
      frameCount = 0;
      fpsTimer = 0;
    }

    // Smooth hand position (for force modes)
    const smoothing = 0.15;
    smoothHandX += (handX - smoothHandX) * smoothing;
    smoothHandY += (handY - smoothHandY) * smoothing;

    const positions = particles.geometry.attributes.position.array;
    const colors = particles.geometry.attributes.color.array;
    const radius = CONFIG.forceRadius;
    const strength = CONFIG.forceStrength;
    const mode = CONFIG.mode;
    const damping = CONFIG.damping;
    const returnSpeed = CONFIG.returnSpeed;

    // ─── Mirror Mode ─────────────────────────
    if (mode === "mirror") {
      if (handDetected) {
        computeMirrorTargets();
      }

      const lerp = CONFIG.mirrorLerp;
      for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;

        if (handDetected) {
          // Move toward hand shape target
          const dx = targetPositions[i3] - positions[i3];
          const dy = targetPositions[i3 + 1] - positions[i3 + 1];
          const dz = targetPositions[i3 + 2] - positions[i3 + 2];

          velocities[i3] += dx * lerp;
          velocities[i3 + 1] += dy * lerp;
          velocities[i3 + 2] += dz * lerp;

          // Finger-based color
          const fc = FINGER_COLORS[particleFingerIds[i]];
          colors[i3] += (fc[0] - colors[i3]) * 0.08;
          colors[i3 + 1] += (fc[1] - colors[i3 + 1]) * 0.08;
          colors[i3 + 2] += (fc[2] - colors[i3 + 2]) * 0.08;
        } else {
          // Return to original sphere positions
          positions[i3] += (originalPositions[i3] - positions[i3]) * returnSpeed;
          positions[i3 + 1] += (originalPositions[i3 + 1] - positions[i3 + 1]) * returnSpeed;
          positions[i3 + 2] += (originalPositions[i3 + 2] - positions[i3 + 2]) * returnSpeed;

          // Fade back to base color
          const t = (i % 100) / 100;
          colors[i3] += (0.3 + t * 0.4 - colors[i3]) * 0.02;
          colors[i3 + 1] += (0.15 + t * 0.2 - colors[i3 + 1]) * 0.02;
          colors[i3 + 2] += (0.8 + t * 0.2 - colors[i3 + 2]) * 0.02;
        }

        // Apply velocity + heavy damping for tight shape
        positions[i3] += velocities[i3];
        positions[i3 + 1] += velocities[i3 + 1];
        positions[i3 + 2] += velocities[i3 + 2];

        velocities[i3] *= 0.82;
        velocities[i3 + 1] *= 0.82;
        velocities[i3 + 2] *= 0.82;
      }
    }
    // ─── Force-Based Modes ───────────────────
    else {
      for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;

        if (handDetected) {
          const dx = smoothHandX - positions[i3];
          const dy = smoothHandY - positions[i3 + 1];
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < radius && dist > 0.01) {
            const force = (1 - dist / radius) * strength;
            const nx = dx / dist;
            const ny = dy / dist;

            switch (mode) {
              case "attract":
                velocities[i3] += nx * force;
                velocities[i3 + 1] += ny * force;
                break;
              case "repel":
                velocities[i3] -= nx * force * 1.5;
                velocities[i3 + 1] -= ny * force * 1.5;
                break;
              case "swirl":
                velocities[i3] += (-ny * force + nx * force * 0.3);
                velocities[i3 + 1] += (nx * force + ny * force * 0.3);
                break;
            }

            // Proximity color
            const proximity = 1 - dist / radius;
            const hueShift = (time * 0.5 + proximity * 2) % 1;
            colors[i3] = 0.3 + proximity * 0.7;
            colors[i3 + 1] = 0.1 + hueShift * 0.3;
            colors[i3 + 2] = 1.0 - proximity * 0.4;
          } else {
            const t = Math.random();
            colors[i3] += (0.3 + t * 0.4 - colors[i3]) * 0.01;
            colors[i3 + 1] += (0.15 + t * 0.2 - colors[i3 + 1]) * 0.01;
            colors[i3 + 2] += (0.8 + t * 0.2 - colors[i3 + 2]) * 0.01;
          }
        }

        // Apply velocity
        positions[i3] += velocities[i3];
        positions[i3 + 1] += velocities[i3 + 1];
        positions[i3 + 2] += velocities[i3 + 2];

        velocities[i3] *= damping;
        velocities[i3 + 1] *= damping;
        velocities[i3 + 2] *= damping;

        // Return to origin
        positions[i3] += (originalPositions[i3] - positions[i3]) * returnSpeed;
        positions[i3 + 1] += (originalPositions[i3 + 1] - positions[i3 + 1]) * returnSpeed;
        positions[i3 + 2] += (originalPositions[i3 + 2] - positions[i3 + 2]) * returnSpeed;
      }
    }

    particles.geometry.attributes.position.needsUpdate = true;
    particles.geometry.attributes.color.needsUpdate = true;

    // Subtle rotation (skip in mirror mode for stability)
    if (mode !== "mirror") {
      particles.rotation.y += 0.001;
      particles.rotation.x = Math.sin(time * 0.3) * 0.05;
    } else {
      // Gently settle rotation back to zero
      particles.rotation.y *= 0.98;
      particles.rotation.x *= 0.98;
    }

    renderer.render(scene, camera);
  }

  // ─── UI Controls ─────────────────────────────
  document.querySelectorAll(".toggle-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".toggle-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      CONFIG.mode = btn.dataset.mode;
    });
  });

  document.getElementById("particle-slider").addEventListener("input", (e) => {
    const count = parseInt(e.target.value);
    particleCountLabel.textContent = count;
    createParticles(count);
  });

  document.getElementById("radius-slider").addEventListener("input", (e) => {
    CONFIG.forceRadius = parseFloat(e.target.value);
    radiusLabel.textContent = CONFIG.forceRadius.toFixed(1);
  });

  document.getElementById("strength-slider").addEventListener("input", (e) => {
    CONFIG.forceStrength = parseFloat(e.target.value);
    strengthLabel.textContent = CONFIG.forceStrength.toFixed(2);
  });

  // ─── Window Resize ──────────────────────────
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ─── Boot ───────────────────────────────────
  initHandTracking();
  requestAnimationFrame(animate);

})();
