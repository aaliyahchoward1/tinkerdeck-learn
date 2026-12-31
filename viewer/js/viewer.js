// TinkerDeck Learn - 3D Circuit Viewer
// Phase 2: Interactive drag-and-drop component placement
// Phase 3: Validation and wire visualization

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1f2e);
scene.fog = new THREE.Fog(0x1a1f2e, 100, 500);

const canvas = document.getElementById('canvas');
const camera = new THREE.PerspectiveCamera(60, canvas.clientWidth / canvas.clientHeight, 0.1, 1000);
camera.position.set(30, 25, 30);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

// Orbit controls
const controls = new THREE.OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.autoRotate = true;
controls.autoRotateSpeed = 2;
controls.minDistance = 20;
controls.maxDistance = 100;

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
directionalLight.position.set(50, 50, 50);
directionalLight.castShadow = true;
directionalLight.shadow.mapSize.width = 2048;
directionalLight.shadow.mapSize.height = 2048;
directionalLight.shadow.camera.far = 500;
directionalLight.shadow.camera.left = -100;
directionalLight.shadow.camera.right = 100;
directionalLight.shadow.camera.top = 100;
directionalLight.shadow.camera.bottom = -100;
scene.add(directionalLight);

// Soft fill light from the opposite side to lift shadow contrast
const fillLight = new THREE.DirectionalLight(0xaaccff, 0.25);
fillLight.position.set(-40, 20, -30);
scene.add(fillLight);

// Grid
const gridHelper = new THREE.GridHelper(60, 60, 0x2d3748, 0x1a202c);
gridHelper.position.y = -0.5;
scene.add(gridHelper);

// Drag and drop system
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let draggingObject = null;
let draggingPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let draggingOffset = new THREE.Vector3();
let draggingStartY = 0;
const dragPoint = new THREE.Vector3();

// Ambient auto-rotate stops the first time the user touches the view at
// all (orbit or drag) — fighting a constantly-spinning camera while also
// trying to manually orbit or place a part is the main reason mobile users
// find the view hard to control.
function stopAutoRotateOnInteraction() {
    if (controls.autoRotate) {
        controls.autoRotate = false;
        const btn = document.getElementById('autorotate-toggle');
        if (btn) btn.classList.remove('active');
    }
}

function toggleAutoRotate() {
    controls.autoRotate = !controls.autoRotate;
    const btn = document.getElementById('autorotate-toggle');
    if (btn) btn.classList.toggle('active', controls.autoRotate);
}

// Track whether the pointer moved enough to count as a drag vs. a click/tap
let mouseDownPos = null;

// Shared pointer-down logic for both mouse and touch: disables orbit
// controls and grabs a component if the pointer landed on one, otherwise
// leaves orbit controls alone so OrbitControls handles the gesture itself.
function dragPointerDown(clientX, clientY) {
    stopAutoRotateOnInteraction();
    mouseDownPos = { x: clientX, y: clientY };

    const rect = canvas.getBoundingClientRect();
    mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    // Only check draggable objects (components, not breadboard/arduino base)
    if (currentScene) {
        const allObjects = [];
        currentScene.traverse((obj) => {
            if (obj.userData.draggable) {
                allObjects.push(obj);
            }
        });

        const intersects = raycaster.intersectObjects(allObjects, true);
        if (intersects.length > 0) {
            // Find the top-level draggable group
            let obj = intersects[0].object;
            while (obj.parent && !obj.userData.draggable) {
                obj = obj.parent;
            }

            if (obj.userData.draggable) {
                draggingObject = obj;
                controls.enableRotate = false;

                // Calculate offset from drag point to object center
                raycaster.ray.intersectPlane(draggingPlane, dragPoint);
                draggingOffset.copy(draggingObject.position).sub(dragPoint);
                draggingStartY = draggingObject.position.y;

                // Visual feedback
                draggingObject.userData.originalScale = draggingObject.scale.clone();
                draggingObject.scale.multiplyScalar(1.1);
            }
        }
    }
}

function dragPointerMove(clientX, clientY) {
    if (!draggingObject) return;

    const rect = canvas.getBoundingClientRect();
    mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    raycaster.ray.intersectPlane(draggingPlane, dragPoint);

    // Snap to grid (0.5 unit increments on XZ plane). Y stays fixed at the
    // height the object was grabbed at — only X/Z follow the cursor, offset
    // by where on the object it was grabbed (draggingOffset.x/z).
    const snapped = new THREE.Vector3(
        Math.round(dragPoint.x * 2) / 2 + draggingOffset.x,
        draggingStartY,
        Math.round(dragPoint.z * 2) / 2 + draggingOffset.z
    );

    draggingObject.position.copy(snapped);
}

function dragPointerUp(clientX, clientY) {
    if (!draggingObject) return;

    const wasClick = mouseDownPos &&
        Math.abs(clientX - mouseDownPos.x) < 4 &&
        Math.abs(clientY - mouseDownPos.y) < 4;

    controls.enableRotate = true;

    // Restore scale
    if (draggingObject.userData.originalScale) {
        draggingObject.scale.copy(draggingObject.userData.originalScale);
    }

    // A click/tap (no drag movement) on a polarized part flips it 180°
    if (wasClick && draggingObject.userData.requiresOrientation) {
        draggingObject.rotation.y += Math.PI;
    }

    validatePositions();
    draggingObject = null;
}

canvas.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return; // left mouse button only
    dragPointerDown(event.clientX, event.clientY);
});
canvas.addEventListener('mousemove', (event) => {
    dragPointerMove(event.clientX, event.clientY);
});
canvas.addEventListener('mouseup', (event) => {
    dragPointerUp(event.clientX, event.clientY);
});

// Touch: a one-finger touch that starts on a component drags it (and, via
// dragPointerDown, disables orbit so the two gestures don't fight). A
// one-finger touch that starts elsewhere, or any two-finger touch, is left
// alone so OrbitControls' own touch handling (rotate / pinch-zoom-and-pan)
// runs normally. OrbitControls already calls preventDefault() on these
// events itself, so the page doesn't scroll underneath either gesture.
canvas.addEventListener('touchstart', (event) => {
    if (event.touches.length !== 1) return;
    const t = event.touches[0];
    dragPointerDown(t.clientX, t.clientY);
});
canvas.addEventListener('touchmove', (event) => {
    if (!draggingObject || event.touches.length !== 1) return;
    const t = event.touches[0];
    dragPointerMove(t.clientX, t.clientY);
});
canvas.addEventListener('touchend', (event) => {
    const t = event.changedTouches[0];
    if (t) dragPointerUp(t.clientX, t.clientY);
});

// Breadboard electrical model: which holes are the same node.
// Matches createBreadboard()'s hole layout below.
const BB_COLS = 56;
const BB_INNER_WIDTH = 16.2;
const BB_INNER_DEPTH = 5.6;
const BB_RAIL_OFFSET = 3.7;
const BB_HOLE_Y = 0.41;

function buildColumnHoles(colX, half) {
    const rowsPerHalf = 5;
    const holes = [];
    for (let r = 0; r < rowsPerHalf; r++) {
        const z = half === 'bottom'
            ? -BB_INNER_DEPTH / 2 + (r / 9) * BB_INNER_DEPTH
            : (BB_INNER_DEPTH / 2) - ((rowsPerHalf - 1 - r) / 9) * BB_INNER_DEPTH;
        holes.push(new THREE.Vector3(colX, BB_HOLE_Y, z));
    }
    return holes;
}

function buildRailHoles(z) {
    const holes = [];
    const colSpacing = BB_INNER_WIDTH / (BB_COLS - 1);
    for (let c = 0; c < BB_COLS; c++) {
        holes.push(new THREE.Vector3(-BB_INNER_WIDTH / 2 + c * colSpacing, BB_HOLE_Y, z));
    }
    return holes;
}

// Given a point in the breadboard's LOCAL space, return the electrical
// node (group of holes that are all the same connection) under it, or
// null if the point isn't over any hole region.
function getBreadboardNode(localX, localZ) {
    const halfW = BB_INNER_WIDTH / 2;
    if (localX < -halfW - 0.3 || localX > halfW + 0.3) return null;

    const colSpacing = BB_INNER_WIDTH / (BB_COLS - 1);
    const col = Math.round((localX + halfW) / colSpacing);
    if (col < 0 || col >= BB_COLS) return null;
    const colX = -halfW + col * colSpacing;

    const railTolerance = 0.6;
    if (Math.abs(localZ - BB_RAIL_OFFSET) < railTolerance) {
        return { label: 'Power rail (+) — one connection, full length', holes: buildRailHoles(BB_RAIL_OFFSET) };
    }
    if (Math.abs(localZ + BB_RAIL_OFFSET) < railTolerance) {
        return { label: 'Power rail (−) — one connection, full length', holes: buildRailHoles(-BB_RAIL_OFFSET) };
    }

    const halfD = BB_INNER_DEPTH / 2;
    if (localZ < -halfD - 0.3 || localZ > halfD + 0.3) return null;

    const half = localZ >= 0 ? 'top' : 'bottom';
    return {
        label: `Column ${col + 1}, ${half} half — these 5 holes are one connection`,
        holes: buildColumnHoles(colX, half)
    };
}

// Reusable pool of highlight markers for the hovered node (avoids
// allocating new meshes every mousemove)
const MAX_HIGHLIGHT_MARKERS = BB_COLS;
const connectionHighlightMarkers = [];
for (let i = 0; i < MAX_HIGHLIGHT_MARKERS; i++) {
    const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.2, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.9 })
    );
    marker.visible = false;
    scene.add(marker);
    connectionHighlightMarkers.push(marker);
}

let connectionsEnabled = false;
const connectionPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BB_HOLE_Y);
const connectionPoint = new THREE.Vector3();
const connectionMouse = new THREE.Vector2();
const connectionRaycaster = new THREE.Raycaster();

function hideConnectionHighlight() {
    connectionHighlightMarkers.forEach(m => m.visible = false);
    const info = document.getElementById('connection-info');
    if (info) info.textContent = '';
}

function toggleConnections() {
    connectionsEnabled = !connectionsEnabled;
    const btn = document.getElementById('connections-toggle');
    if (btn) btn.classList.toggle('active', connectionsEnabled);
    if (!connectionsEnabled) hideConnectionHighlight();
}

function updateConnectionHighlight(clientX, clientY) {
    if (!connectionsEnabled || !currentScene) return;

    let breadboard = null;
    currentScene.traverse((obj) => {
        if (obj.userData.isBreadboard) breadboard = obj;
    });
    if (!breadboard) return;

    const rect = canvas.getBoundingClientRect();
    connectionMouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    connectionMouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    connectionRaycaster.setFromCamera(connectionMouse, camera);
    if (!connectionRaycaster.ray.intersectPlane(connectionPlane, connectionPoint)) {
        hideConnectionHighlight();
        return;
    }

    const localX = connectionPoint.x - breadboard.position.x;
    const localZ = connectionPoint.z - breadboard.position.z;
    const node = getBreadboardNode(localX, localZ);

    if (!node) {
        hideConnectionHighlight();
        return;
    }

    node.holes.forEach((hole, i) => {
        const marker = connectionHighlightMarkers[i];
        marker.position.set(
            breadboard.position.x + hole.x,
            breadboard.position.y + hole.y + 0.05,
            breadboard.position.z + hole.z
        );
        marker.visible = true;
    });
    for (let i = node.holes.length; i < connectionHighlightMarkers.length; i++) {
        connectionHighlightMarkers[i].visible = false;
    }

    const info = document.getElementById('connection-info');
    if (info) info.textContent = node.label;
}

canvas.addEventListener('mousemove', (event) => {
    updateConnectionHighlight(event.clientX, event.clientY);
});

// Touch has no hover, so while "Holes" mode is on, a one-finger touch that
// isn't dragging a component shows the connection under it instead.
canvas.addEventListener('touchmove', (event) => {
    if (draggingObject || event.touches.length !== 1) return;
    const t = event.touches[0];
    updateConnectionHighlight(t.clientX, t.clientY);
});

let currentLesson = 1;
let currentScene = null;
let wireLines = [];
let validationOverlays = [];
let hintOverlays = [];
let hintsEnabled = false;

// Tolerance for position matching. Components snap to a 0.5-unit grid,
// so this must be tighter than one grid cell (0.5) — otherwise landing
// one hole over from the correct one would still validate as correct,
// which defeats the point of teaching precise hole placement.
const POSITION_TOLERANCE = 0.3;

// Component connection points and correct positions per lesson
const correctPositions = {
    1: { // Lesson 1: Blink
        'led': { pos: new THREE.Vector3(8, 2, -2), name: 'Red LED', rot: 0 },
        'resistor': { pos: new THREE.Vector3(8, 2, 2), name: '220Ω Resistor' }
    },
    2: { // Lesson 2: Button Input
        'led': { pos: new THREE.Vector3(6, 2, 2), name: 'Red LED', rot: 0 },
        'resistor': { pos: new THREE.Vector3(8, 2, 2), name: '220Ω Resistor' },
        'button': { pos: new THREE.Vector3(10, 1, -2), name: 'Button' },
        'pulldown': { pos: new THREE.Vector3(8, 2, -2), name: '10kΩ Pull-down' }
    },
    3: { // Lesson 3: Sensor
        'led': { pos: new THREE.Vector3(8, 2, 2), name: 'Orange LED', rot: 0 },
        'sensor': { pos: new THREE.Vector3(4, 2, -2), name: 'Analog Sensor' }
    },
    4: { // Lesson 4: LCD Display
        'lcd': { pos: new THREE.Vector3(0, 3, 0), name: 'LCD Display' }
    }
};

// Keep an angle in [0, 2π) so rotation comparisons don't need to
// special-case negative values or multiples wrapping around.
function normalizeAngle(angle) {
    const twoPi = Math.PI * 2;
    return ((angle % twoPi) + twoPi) % twoPi;
}

function orientationMatches(obj, targetRot) {
    if (targetRot === undefined) return true;
    const diff = Math.abs(normalizeAngle(obj.rotation.y) - normalizeAngle(targetRot));
    return diff < 0.3 || diff > Math.PI * 2 - 0.3;
}

// Component type identification
function getComponentType(obj) {
    if (!obj.userData) return null;
    if (obj.userData.componentType) return obj.userData.componentType;

    // Try to identify by structure
    const children = obj.children ? obj.children.length : 0;
    const hasSphericalBulb = obj.children && obj.children.some(c => c.geometry && c.geometry.type === 'SphereGeometry');

    return null;
}

// Validate component positions
function validatePositions() {
    const lesson = lessons[currentLesson];
    const correct = correctPositions[currentLesson];
    if (!correct) return;

    // Clear previous validation
    validationOverlays.forEach(overlay => scene.remove(overlay));
    validationOverlays = [];

    // Check each component
    currentScene.traverse((obj) => {
        if (!obj.userData.draggable || obj === currentScene) return;

        let validationState = 'unknown';
        const objPos = obj.position;

        // Check against correct positions
        for (const [key, data] of Object.entries(correct)) {
            const expectedPos = data.pos;
            const distance = objPos.distanceTo(expectedPos);

            if (distance < POSITION_TOLERANCE) {
                if (orientationMatches(obj, data.rot)) {
                    validationState = 'correct';
                    addValidationOverlay(obj, 'correct');
                } else {
                    validationState = 'wrong-orientation';
                    addValidationOverlay(obj, 'wrong-orientation');
                }
                break;
            } else if (distance < POSITION_TOLERANCE * 3) {
                validationState = 'close';
            }
        }

        if (validationState === 'unknown' || validationState === 'close') {
            addValidationOverlay(obj, 'incorrect');
        }

        obj.userData.validationState = validationState;
    });

    drawWires();
    updateValidationUI();
    updateHints();
}

// Ghost outlines showing where each remaining component should go
function updateHints() {
    hintOverlays.forEach(h => scene.remove(h));
    hintOverlays = [];

    if (!hintsEnabled || !currentScene) return;

    const correct = correctPositions[currentLesson];
    if (!correct) return;

    Object.entries(correct).forEach(([type, data]) => {
        let alreadyCorrect = false;
        currentScene.traverse((obj) => {
            if (obj.userData.componentType === type && obj.userData.validationState === 'correct') {
                alreadyCorrect = true;
            }
        });
        if (alreadyCorrect) return;

        const ghost = new THREE.Mesh(
            new THREE.BoxGeometry(1.2, 1.2, 1.2),
            new THREE.MeshBasicMaterial({
                color: 0x38bdf8,
                wireframe: true,
                transparent: true,
                opacity: 0.4
            })
        );
        ghost.position.copy(data.pos);
        scene.add(ghost);
        hintOverlays.push(ghost);
    });
}

function toggleHints() {
    hintsEnabled = !hintsEnabled;
    const btn = document.getElementById('hint-toggle');
    if (btn) btn.classList.toggle('active', hintsEnabled);
    updateHints();
}

function resetLesson() {
    loadLesson(currentLesson);
}

// Add visual overlay for validation
function addValidationOverlay(obj, state) {
    const outlineColor = state === 'correct' ? 0x00ff00
        : state === 'wrong-orientation' ? 0xffaa00
        : 0xff4444;

    // Create a bounding box for the object
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const outlineGeometry = new THREE.BoxGeometry(size.x, size.y, size.z);
    const outlineMaterial = new THREE.MeshBasicMaterial({
        color: outlineColor,
        wireframe: true,
        transparent: true,
        opacity: 0.5,
        side: THREE.BackSide
    });

    const outline = new THREE.Mesh(outlineGeometry, outlineMaterial);
    outline.position.copy(center);

    scene.add(outline);
    validationOverlays.push(outline);
}

// Update validation status UI
function updateValidationUI() {
    let correct = 0;
    let total = 0;
    let wrongOrientation = 0;

    currentScene.traverse((obj) => {
        if (!obj.userData.draggable) return;
        total++;
        if (obj.userData.validationState === 'correct') correct++;
        if (obj.userData.validationState === 'wrong-orientation') wrongOrientation++;
    });

    const validationDiv = document.getElementById('validation-status');
    if (validationDiv) {
        const allCorrect = total > 0 && correct === total;
        validationDiv.innerHTML = `
            <div class="validation-panel">
                <strong>✓ Validation: ${correct}/${total} correct</strong>
                ${allCorrect ? '<span class="all-correct"> — All correct! ✨</span>' : ''}
                ${wrongOrientation > 0 ? `<div class="orientation-note">🔶 Right spot, wrong way around — click it to flip</div>` : ''}
            </div>
        `;

        if (allCorrect && !completedLessons.has(currentLesson)) {
            completedLessons.add(currentLesson);
            saveProgress();
        }
    }

    updateProgressUI();
}

// Per-browser lesson completion, persisted in localStorage. No account or
// backend involved -- progress lives only on this device, which matches the
// no-sign-up positioning.
const PROGRESS_KEY = 'tinkerdeck-progress';

function loadProgress() {
    try {
        const raw = localStorage.getItem(PROGRESS_KEY);
        return raw ? new Set(JSON.parse(raw)) : new Set();
    } catch (e) {
        return new Set();
    }
}

function saveProgress() {
    try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify([...completedLessons]));
    } catch (e) {
        // localStorage unavailable (private browsing, blocked storage) -- progress just won't persist
    }
}

let completedLessons = loadProgress();

function updateProgressUI() {
    const total = Object.keys(lessons).length;
    const summary = document.getElementById('progress-summary');
    if (summary) {
        summary.innerHTML = `<strong>${completedLessons.size}/${total}</strong> lessons complete`;
    }

    document.querySelectorAll('.lesson-nav button').forEach((btn, idx) => {
        const lessonNum = idx + 1;
        const isDone = completedLessons.has(lessonNum);
        btn.classList.toggle('completed', isDone);
        const label = lessons[lessonNum].title;
        btn.innerHTML = isDone ? `<span class="check">✓</span>${label}` : label;
    });
}

// Draw wires between components
function drawWires() {
    wireLines.forEach(line => scene.remove(line));
    wireLines = [];

    const lesson = lessons[currentLesson];

    // Lesson-specific wire definitions (from and to component types)
    const wireMaps = {
        1: [
            // Lesson 1: Blink - simple LED circuit
            ['arduino', 'resistor', 0xffa500], // Orange: power line
            ['resistor', 'led', 0xff0000]      // Red: LED connection
        ],
        2: [
            // Lesson 2: Button - more complex
            ['button', 'led', 0x00ff00],       // Green: button to LED
            ['resistor', 'led', 0xff0000]      // Red: current limiting
        ],
        3: [
            // Lesson 3: Sensor
            ['sensor', 'led', 0xffff00]        // Yellow: sensor to LED
        ],
        4: [
            // Lesson 4: LCD
            ['arduino', 'lcd', 0x00ccff]       // Cyan: I2C connection
        ]
    };

    const wires = wireMaps[currentLesson] || [];

    // Find components and draw wires between them
    currentScene.traverse((fromObj) => {
        if (!fromObj.userData.draggable) return;

        wires.forEach(([fromType, toType, color]) => {
            currentScene.traverse((toObj) => {
                if (!toObj.userData.draggable || fromObj === toObj) return;

                // Rough type matching - in practice would use component IDs
                const fromMatch = fromObj.userData.validationState === 'correct';
                const toMatch = toObj.userData.validationState === 'correct';

                if (fromMatch && toMatch) {
                    const line = new THREE.Line(
                        new THREE.BufferGeometry().setFromPoints([
                            fromObj.position.clone(),
                            toObj.position.clone()
                        ]),
                        new THREE.LineBasicMaterial({
                            color,
                            linewidth: 2,
                            transparent: true,
                            opacity: 0.6
                        })
                    );
                    scene.add(line);
                    wireLines.push(line);
                }
            });
        });
    });
}

// Component models (simple geometries for now)
function createArduino() {
    const group = new THREE.Group();

    // Main board (blue PCB)
    const board = new THREE.Mesh(
        new THREE.BoxGeometry(7, 0.3, 5.4),
        new THREE.MeshStandardMaterial({ color: 0x1a5a96 })
    );
    board.castShadow = true;
    board.receiveShadow = true;
    group.add(board);

    // USB port
    const usb = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.5, 1),
        new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.6, roughness: 0.4 })
    );
    usb.position.set(-3.3, 0.35, -2.3);
    usb.castShadow = true;
    group.add(usb);

    // Power jack
    const jack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.35, 0.35, 0.6, 12),
        new THREE.MeshStandardMaterial({ color: 0x111111 })
    );
    jack.rotation.z = Math.PI / 2;
    jack.position.set(-3.3, 0.3, 1.8);
    jack.castShadow = true;
    group.add(jack);

    // Pin headers (digital row + analog row)
    const pinMaterial = new THREE.MeshStandardMaterial({ color: 0xc0c0c0, metalness: 0.8 });
    for (let i = 0; i < 14; i++) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5), pinMaterial);
        pin.position.set(-3 + i * 0.5, 0.25, -2.5);
        pin.castShadow = true;
        group.add(pin);
    }
    for (let i = 0; i < 6; i++) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5), pinMaterial);
        pin.position.set(-1 + i * 0.5, 0.25, 2.5);
        pin.castShadow = true;
        group.add(pin);
    }

    group.position.y = 1;
    return group;
}

function createBreadboard() {
    const group = new THREE.Group();
    group.userData.isBreadboard = true;

    // Main body (beige) — widened to fit the power rails outside the
    // terminal-strip area, same as a real breadboard's layout
    const body = new THREE.Mesh(
        new THREE.BoxGeometry(17, 0.8, 9.5),
        new THREE.MeshStandardMaterial({ color: 0xf5deb3 })
    );
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Center divider groove — marks the gap between the top and bottom
    // terminal-strip halves, which are NOT electrically connected
    const divider = new THREE.Mesh(
        new THREE.BoxGeometry(16.5, 0.05, 0.15),
        new THREE.MeshStandardMaterial({ color: 0xc9b88a })
    );
    divider.position.y = 0.41;
    group.add(divider);

    // Terminal strip holes (two 5-row halves). Each column of 5 holes is
    // one electrical node; neighboring columns are NOT connected.
    const holeGeometry = new THREE.CylinderGeometry(0.04, 0.04, 0.1, 6);
    const holeMaterial = new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.9 });
    const holes = new THREE.InstancedMesh(holeGeometry, holeMaterial, BB_COLS * 10);
    const dummy = new THREE.Object3D();
    let holeIndex = 0;
    for (let r = 0; r < 10; r++) {
        for (let c = 0; c < BB_COLS; c++) {
            dummy.position.set(
                -BB_INNER_WIDTH / 2 + (c / (BB_COLS - 1)) * BB_INNER_WIDTH,
                BB_HOLE_Y,
                -BB_INNER_DEPTH / 2 + (r / 9) * BB_INNER_DEPTH
            );
            dummy.updateMatrix();
            holes.setMatrixAt(holeIndex++, dummy.matrix);
        }
    }
    holes.instanceMatrix.needsUpdate = true;
    group.add(holes);

    // Power rails: each one runs the FULL length of the board as a
    // single electrical node, unlike the terminal strip's short columns.
    // Real breadboards print these red (+) and blue (−) so the polarity
    // is visible at a glance — we match that convention.
    const railGeometry = new THREE.CylinderGeometry(0.045, 0.045, 0.1, 6);
    const plusMaterial = new THREE.MeshStandardMaterial({ color: 0xdd4444, roughness: 0.7 });
    const minusMaterial = new THREE.MeshStandardMaterial({ color: 0x4477dd, roughness: 0.7 });

    [[BB_RAIL_OFFSET, plusMaterial], [-BB_RAIL_OFFSET, minusMaterial]].forEach(([z, material]) => {
        const rail = new THREE.InstancedMesh(railGeometry, material, BB_COLS);
        for (let c = 0; c < BB_COLS; c++) {
            dummy.position.set(
                -BB_INNER_WIDTH / 2 + (c / (BB_COLS - 1)) * BB_INNER_WIDTH,
                BB_HOLE_Y,
                z
            );
            dummy.updateMatrix();
            rail.setMatrixAt(c, dummy.matrix);
        }
        rail.instanceMatrix.needsUpdate = true;
        group.add(rail);
    });

    // Printed rail stripes (the red/blue lines real breadboards have)
    const stripeGeometry = new THREE.BoxGeometry(16.6, 0.02, 0.3);
    const plusStripe = new THREE.Mesh(stripeGeometry, new THREE.MeshStandardMaterial({ color: 0xcc3333 }));
    plusStripe.position.set(0, 0.405, BB_RAIL_OFFSET);
    group.add(plusStripe);
    const minusStripe = new THREE.Mesh(stripeGeometry, new THREE.MeshStandardMaterial({ color: 0x3355cc }));
    minusStripe.position.set(0, 0.405, -BB_RAIL_OFFSET);
    group.add(minusStripe);

    return group;
}

function createLED(color = 0xff0000) {
    const group = new THREE.Group();
    group.userData.draggable = true;
    group.userData.componentType = 'led';
    group.userData.requiresOrientation = true;

    // LED bulb (dome)
    const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.35, 20, 20),
        new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.45,
            metalness: 0.2,
            roughness: 0.3
        })
    );
    bulb.position.y = 0.4;
    bulb.castShadow = true;
    group.add(bulb);

    // Glossy highlight
    const highlight = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
    );
    highlight.position.set(0.12, 0.55, 0.15);
    group.add(highlight);

    // Leads — deliberately different lengths, matching the real-world
    // polarity cue: the long leg is the anode (+), the short leg is the
    // cathode (−). Both leads start at the same point near the bulb base.
    const leadMaterial = new THREE.MeshStandardMaterial({ color: 0x8b7500 });
    const lead1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2), leadMaterial);
    lead1.position.y = -1.5;
    lead1.castShadow = true;
    group.add(lead1);

    const lead2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8), leadMaterial);
    lead2.position.x = 0.3;
    lead2.position.y = -0.8;
    lead2.castShadow = true;
    group.add(lead2);

    return group;
}

function createResistor() {
    const group = new THREE.Group();
    group.userData.draggable = true;
    group.userData.componentType = 'resistor';

    // Body (beige cylinder)
    const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.15, 1.2),
        new THREE.MeshStandardMaterial({ color: 0xe8c4a0 })
    );
    body.rotation.z = Math.PI / 2;
    body.castShadow = true;
    group.add(body);

    // Color bands
    const bandMaterial = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
    for (let i = 0; i < 3; i++) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08), bandMaterial);
        band.rotation.z = Math.PI / 2;
        band.position.x = -0.3 + i * 0.3;
        group.add(band);
    }

    // Leads
    const leadMaterial = new THREE.MeshStandardMaterial({ color: 0xc0c0c0 });
    const lead1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6), leadMaterial);
    lead1.rotation.z = Math.PI / 2;
    lead1.position.x = -0.8;
    lead1.castShadow = true;
    group.add(lead1);

    const lead2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6), leadMaterial);
    lead2.rotation.z = Math.PI / 2;
    lead2.position.x = 0.8;
    lead2.castShadow = true;
    group.add(lead2);

    return group;
}

function createButton() {
    const group = new THREE.Group();
    group.userData.draggable = true;
    group.userData.componentType = 'button';

    // Main button (black square)
    const button = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.6, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x1a1a1a })
    );
    button.position.y = 0.5;
    button.castShadow = true;
    group.add(button);

    // Top button (raised)
    const top = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, 0.2, 0.8),
        new THREE.MeshStandardMaterial({ color: 0x333333 })
    );
    top.position.y = 0.7;
    top.castShadow = true;
    group.add(top);

    // Leads
    const leadMaterial = new THREE.MeshStandardMaterial({ color: 0xc0c0c0 });
    const positions = [[-0.4, -0.2, -0.4], [0.4, -0.2, -0.4], [-0.4, -0.2, 0.4], [0.4, -0.2, 0.4]];
    positions.forEach(pos => {
        const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.8), leadMaterial);
        lead.position.set(...pos);
        lead.position.y -= 0.4;
        lead.castShadow = true;
        group.add(lead);
    });

    return group;
}

// Lesson data
const lessons = {
    1: {
        title: "Lesson 1: Blink",
        components: [
            { name: "Arduino Uno", pins: "Pin 13" },
            { name: "220Ω Resistor", pins: "Current limiting" },
            { name: "Red LED", pins: "Pin 13 → GND" },
            { name: "Breadboard", pins: "830 holes" }
        ],
        connections: [
            "Arduino Pin 13 → 220Ω resistor",
            "Resistor → LED+ (long leg)",
            "LED- (short leg) → GND"
        ],
        scene: createLesson1Scene
    },
    2: {
        title: "Lesson 2: Button Input",
        components: [
            { name: "Arduino Uno", pins: "Pin 2, 13" },
            { name: "Tactile Button", pins: "Pin 2" },
            { name: "10kΩ Resistor", pins: "Pull-down" },
            { name: "Red LED", pins: "Pin 13" },
            { name: "220Ω Resistor", pins: "Current limiting" }
        ],
        connections: [
            "Button leg → Pin 2",
            "Button leg → +5V",
            "10kΩ resistor → GND (pull-down)",
            "LED+, resistor, GND circuit"
        ],
        scene: createLesson2Scene
    },
    3: {
        title: "Lesson 3: Sensor",
        components: [
            { name: "Arduino Uno", pins: "A0, Pin 5" },
            { name: "Analog Sensor", pins: "A0" },
            { name: "LED + PWM", pins: "Pin 5" }
        ],
        connections: [
            "Sensor → Pin A0 (analog)",
            "LED PWM → Pin 5"
        ],
        scene: createLesson3Scene
    },
    4: {
        title: "Lesson 4: LCD Display",
        components: [
            { name: "Arduino Uno", pins: "A4, A5" },
            { name: "16x2 LCD", pins: "I2C (0x27)" },
            { name: "I2C Module", pins: "SDA/SCL" }
        ],
        connections: [
            "LCD GND → Arduino GND",
            "LCD VCC → Arduino +5V",
            "LCD SDA → Arduino A4",
            "LCD SCL → Arduino A5"
        ],
        scene: createLesson4Scene
    }
};

// Scene builders
// Draggable pieces start off their target in a staging row so there's
// an actual puzzle to solve, instead of spawning already correct.
function placeAtStaging(obj, index) {
    obj.position.set(18, 2, -7 + index * 5);
}

function createLesson1Scene() {
    const group = new THREE.Group();

    const arduino = createArduino();
    arduino.position.set(-8, 0, 0);
    group.add(arduino);

    const breadboard = createBreadboard();
    breadboard.position.set(8, 0, 0);
    group.add(breadboard);

    const led = createLED(0xff0000);
    placeAtStaging(led, 0);
    group.add(led);

    const resistor = createResistor();
    placeAtStaging(resistor, 1);
    group.add(resistor);

    return group;
}

function createLesson2Scene() {
    const group = new THREE.Group();

    const arduino = createArduino();
    arduino.position.set(-8, 0, 0);
    group.add(arduino);

    const breadboard = createBreadboard();
    breadboard.position.set(8, 0, 0);
    group.add(breadboard);

    const led = createLED(0xff0000);
    placeAtStaging(led, 0);
    group.add(led);

    const resistor = createResistor();
    placeAtStaging(resistor, 1);
    group.add(resistor);

    const button = createButton();
    placeAtStaging(button, 2);
    button.userData.componentType = 'button';
    group.add(button);

    const pullDown = createResistor();
    placeAtStaging(pullDown, 3);
    pullDown.userData.componentType = 'pulldown';
    group.add(pullDown);

    return group;
}

function createLesson3Scene() {
    const group = new THREE.Group();

    const arduino = createArduino();
    arduino.position.set(-8, 0, 0);
    group.add(arduino);

    const breadboard = createBreadboard();
    breadboard.position.set(8, 0, 0);
    group.add(breadboard);

    const led = createLED(0xff6600);
    placeAtStaging(led, 0);
    group.add(led);

    // Sensor representation
    const sensor = new THREE.Mesh(
        new THREE.SphereGeometry(0.4, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x9933ff })
    );
    placeAtStaging(sensor, 1);
    sensor.castShadow = true;
    sensor.userData.draggable = true;
    sensor.userData.componentType = 'sensor';
    group.add(sensor);

    return group;
}

function createLesson4Scene() {
    const group = new THREE.Group();

    const arduino = createArduino();
    arduino.position.set(-10, 0, 0);
    group.add(arduino);

    const breadboard = createBreadboard();
    breadboard.position.set(8, 0, 0);
    group.add(breadboard);

    // LCD display (rectangle)
    const lcdGroup = new THREE.Group();
    lcdGroup.userData.draggable = true;
    lcdGroup.userData.componentType = 'lcd';
    placeAtStaging(lcdGroup, 0);

    const lcdBody = new THREE.Mesh(
        new THREE.BoxGeometry(8, 0.5, 5),
        new THREE.MeshStandardMaterial({ color: 0x333333 })
    );
    lcdBody.castShadow = true;
    lcdGroup.add(lcdBody);

    // LCD screen (dark display area)
    const screen = new THREE.Mesh(
        new THREE.BoxGeometry(7, 0.2, 4),
        new THREE.MeshStandardMaterial({ color: 0x001a00, emissiveIntensity: 0.1 })
    );
    screen.position.set(0, 0.2, 0);
    lcdGroup.add(screen);

    group.add(lcdGroup);

    return group;
}

function loadLesson(lessonNum) {
    currentLesson = lessonNum;
    const lesson = lessons[lessonNum];

    // Update sidebar
    document.getElementById('lesson-title').textContent = lesson.title;

    // Update components list
    const componentList = document.getElementById('component-list');
    componentList.innerHTML = lesson.components
        .map(c => `<li><strong>${c.name}</strong><br>${c.pins}</li>`)
        .join('');

    // Update connections list
    const connectionList = document.getElementById('connection-list');
    connectionList.innerHTML = lesson.connections
        .map(c => `<li>${c}</li>`)
        .join('');

    // Update scene
    if (currentScene) {
        scene.remove(currentScene);
    }
    currentScene = lesson.scene();
    scene.add(currentScene);

    // Update button states
    document.querySelectorAll('.lesson-nav button').forEach((btn, idx) => {
        btn.classList.toggle('active', idx + 1 === lessonNum);
    });

    // Reset camera view
    controls.reset();
    camera.position.set(30, 25, 30);
    camera.lookAt(0, 0, 0);

    // Keep the URL shareable/bookmarkable
    const params = new URLSearchParams(window.location.search);
    params.set('lesson', lessonNum);
    history.replaceState(null, '', '?' + params.toString());

    // Initial validation
    validatePositions();
}

function copyLessonLink() {
    const url = window.location.origin + window.location.pathname + '?lesson=' + currentLesson;
    const btn = document.getElementById('copy-link');

    navigator.clipboard.writeText(url).then(() => {
        if (btn) {
            const original = btn.textContent;
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = original; }, 1500);
        }
    }).catch(() => {
        if (btn) btn.textContent = 'Copy failed';
    });
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
}

// Handle window resize
window.addEventListener('resize', () => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
});

// Initialize — honor ?lesson=N from a shared link, default to Lesson 1
const requestedLesson = parseInt(new URLSearchParams(window.location.search).get('lesson'), 10);
const initialLesson = lessons[requestedLesson] ? requestedLesson : 1;
loadLesson(initialLesson);
animate();
