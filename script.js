
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const W = canvas.width;
const H = canvas.height;

const levels = {
    1: {
        name: "THE CLOUD DOCK",
        targets: [60],
        tolerance: 4,
        fogSpeed: 0.65,
        timeLimit: 0
    },
    2: {
        name: "THE SPLIT ALTITUDE",
        targets: [35, 72],
        tolerance: 3,
        fogSpeed: 1.35,
        timeLimit: 100
    }
};

let level = 1;
let gameState = "menu";

let elevation = 20;
let temperature = 0;
let cable = 100;
let visibility = 100;

let laneIndex = 0;
let elapsed = 0;
let boilReady = false;
let measurement = null;

let message = "";
let messageTimer = 0;
let particles = [];
let clouds = [];
let held = {};

let lastTime = 0;
let time = 0;
let audio = null;

const getLevel = () => levels[level];

function sound(freq, duration = 0.15, type = "sine") {
    try {
        if (!audio) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) audio = new AC();
        }

        if (!audio) return;
        if (audio.state === "suspended") audio.resume();

        const oscillator = audio.createOscillator();
        const gain = audio.createGain();

        oscillator.type = type;
        oscillator.frequency.value = freq;

        gain.gain.setValueAtTime(0.07, audio.currentTime);
        gain.gain.exponentialRampToValueAtTime(
            0.001,
            audio.currentTime + duration
        );

        oscillator.connect(gain);
        gain.connect(audio.destination);

        oscillator.start();
        oscillator.stop(audio.currentTime + duration);
    } catch (e) {}
}

function resetLevel() {
    elevation = 20;
    temperature = 0;
    cable = 100;
    visibility = 100;

    laneIndex = 0;
    elapsed = 0;
    boilReady = false;
    measurement = null;

    message = "";
    messageTimer = 0;
    particles = [];
    held = {};

    gameState = "playing";
    sound(300, 0.3);
}

function startGame(n) {
    level = n;
    resetLevel();
}

function restart() {
    if (gameState === "menu") {
        startGame(1);
    } else if (gameState === "won" && level === 1) {
        startGame(2);
    } else {
        resetLevel();
    }
}

function showMessage(msg) {
    message = msg;
    messageTimer = 2.5;
}

function currentTarget() {
    return getLevel().targets[laneIndex];
}

// Boil the hypsometer tube.
function boil() {
    if (gameState !== "playing") return;
    if (boilReady) return;

    temperature = Math.min(100, temperature + 5);

    if (temperature >= 100) {
        boilReady = true;
        showMessage("BAROMETRIC TUBE READY!");
        sound(650, 0.3);
    }
}

// Measure the current elevation.
function measure() {
    if (gameState !== "playing") return;
    if (measurement) return;

    if (!boilReady) {
        showMessage("BOIL THE BAROMETRIC TUBE FIRST!");
        sound(130, 0.2);
        return;
    }

    if (visibility < 20) {
        showMessage("TARGET OBSCURED BY FOG!");
        sound(100, 0.3);
        return;
    }

    const target = currentTarget();
    const difference = Math.abs(elevation - target);

    if (difference <= getLevel().tolerance) {
        measurement = {
            success: true,
            timer: 1.5
        };

        showMessage("ELEVATION VERIFIED!");
        sound(520, 0.4);
    } else {
        measurement = {
            success: false,
            timer: 1.5
        };

        cable -= 18 + difference * 0.6;
        showMessage("MEASUREMENT ERROR! CABLE STRAIN!");
        sound(90, 0.5, "sawtooth");
    }

    boilReady = false;
    temperature = 35;
}

// Raise and lower the winch.
function moveWinch(direction, dt) {
    if (gameState !== "playing" || measurement) return;

    const speed = level === 1 ? 17 : 24;

    elevation += direction * speed * dt;

    elevation = Math.max(0, Math.min(100, elevation));

    cable -= (level === 1 ? 1.2 : 2.4) * dt;

    if (elevation <= 1 || elevation >= 99) {
        cable -= 4 * dt;
    }
}

function update(dt) {
    time += dt;

    if (gameState !== "playing") return;

    elapsed += dt;

    // Fog slowly covers the distant indicators.
    visibility -= getLevel().fogSpeed * dt;
    visibility = Math.max(0, visibility);

    // Temperature rises while E is held.
    if (held.e && !boilReady && !measurement) {
        temperature = Math.min(100, temperature + 40 * dt);

        if (temperature >= 100) {
            boilReady = true;
            showMessage("TUBE BOILED! READY TO MEASURE.");
            sound(650, 0.3);
        }
    } else if (!boilReady && !measurement) {
        temperature = Math.max(0, temperature - 9 * dt);
    }

    // Winch movement.
    if (held.w || held.ArrowUp) {
        moveWinch(1, dt);
    }

    if (held.s || held.ArrowDown) {
        moveWinch(-1, dt);
    }

    // Natural cable recovery when stationary.
    if (!held.w && !held.s &&
        !held.ArrowUp && !held.ArrowDown) {
        cable = Math.min(100, cable + 2 * dt);
    }

    if (measurement) {
        measurement.timer -= dt;

        if (measurement.timer <= 0) {
            if (measurement.success) {
                nextLane();
            } else {
                measurement = null;
            }
        }
    }

    if (messageTimer > 0) {
        messageTimer -= dt;
    }

    // Floating dust particles.
    if (Math.random() < 0.1) {
        particles.push({
            x: Math.random() * W,
            y: 100 + Math.random() * 450,
            size: Math.random() * 3 + 1,
            speed: Math.random() * 12 + 5
        });
    }

    particles.forEach(p => {
        p.x -= p.speed * dt;
        p.y += Math.sin(time * 2 + p.x) * dt * 3;
    });

    particles = particles.filter(p => p.x > -10);

    // Floating clouds.
    clouds.forEach(c => {
        c.x -= c.speed * dt;

        if (c.x < -150) {
            c.x = W + 100;
            c.y = 100 + Math.random() * 400;
        }
    });

    // Level 2 countdown.
    if (level === 2 && elapsed >= getLevel().timeLimit) {
        gameState = "lost";
        showMessage("EXPEDITION TIME EXPIRED!");
        sound(80, 1, "sawtooth");
    }

    if (visibility <= 0) {
        gameState = "lost";
        showMessage("FOG HAS CONSUMED THE DOCK!");
        sound(60, 1, "sawtooth");
    }

    if (cable <= 0) {
        cable = 0;
        gameState = "lost";
        showMessage("WINCH CABLE SNAPPED!");
        sound(55, 1, "sawtooth");
    }
}

function nextLane() {
    laneIndex++;
    measurement = null;
    elevation = 20;
    temperature = 0;
    boilReady = false;

    if (laneIndex >= getLevel().targets.length) {
        gameState = "won";
        sound(750, 0.7);
    } else {
        showMessage("SECOND SHAFT DETECTED!");
    }
}

// Basic drawing helpers.
function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
}

function txt(str, x, y, size = 15, color = "#ffffff", align = "left") {
    ctx.font = `${size}px Courier New`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(str, x, y);
    ctx.textAlign = "left";
}

function line(x1, y1, x2, y2, color, width = 2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
}

function drawCloud(x, y, scale = 1, color = "#d6e3e5") {
    ctx.fillStyle = color;
    ctx.beginPath();

    ctx.arc(x, y, 35 * scale, 0, Math.PI * 2);
    ctx.arc(x + 40 * scale, y - 20 * scale, 42 * scale, 0, Math.PI * 2);
    ctx.arc(x + 85 * scale, y, 35 * scale, 0, Math.PI * 2);
    ctx.arc(x + 45 * scale, y + 10 * scale, 35 * scale, 0, Math.PI * 2);

    ctx.fill();
}

function drawWhale() {
    // Distant sky whale.
    ctx.save();
    ctx.globalAlpha = 0.45;

    ctx.fillStyle = "#405c6d";
    ctx.beginPath();
    ctx.ellipse(760, 125 + Math.sin(time) * 8, 100, 37, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Tail.
    ctx.beginPath();
    ctx.moveTo(670, 125);
    ctx.lineTo(620, 90);
    ctx.lineTo(635, 145);
    ctx.fill();

    // Fin.
    ctx.beginPath();
    ctx.moveTo(770, 150);
    ctx.lineTo(800, 185);
    ctx.lineTo(830, 145);
    ctx.fill();

    ctx.fillStyle = "#dce8e5";
    ctx.beginPath();
    ctx.arc(825, 115, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

function drawBackground() {
    // Sky gradient.
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#42677f");
    sky.addColorStop(0.55, "#83a9b5");
    sky.addColorStop(1, "#c2d1cd");

    rect(0, 0, W, H, sky);

    // Sun.
    const glow = ctx.createRadialGradient(160, 120, 10, 160, 120, 140);
    glow.addColorStop(0, "rgba(255,239,181,0.6)");
    glow.addColorStop(1, "rgba(255,239,181,0)");

    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 350, 300);

    // Distant clouds.
    drawCloud(100, 175, 1.1);
    drawCloud(430, 130, 0.8);
    drawCloud(850, 260, 1.3);
    drawWhale();

    // Cloud docks.
    rect(0, 570, W, 50, "#46545a");
    rect(0, 560, W, 12, "#a78c68");

    // Dock planks.
    for (let i = 0; i < 20; i++) {
        line(i * 55, 575, i * 55, 620, "#69777a", 2);
    }

    // Dock support columns.
    rect(40, 570, 22, 50, "#594b3b");
    rect(930, 570, 22, 50, "#594b3b");

    // Floating particles.
    particles.forEach(p => {
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
    });
}

function drawShafts() {
    const count = getLevel().targets.length;

    for (let i = 0; i < count; i++) {
        const x = count === 1 ? 400 : 275 + i * 450;
        const top = 180;
        const bottom = 555;
        const width = 100;

        // Shaft structure.
        rect(x, top, width, bottom - top, "rgba(28,48,58,0.8)");

        ctx.strokeStyle = "#526f79";
        ctx.lineWidth = 6;
        ctx.strokeRect(x, top, width, bottom - top);

        // Measurement scale.
        for (let j = 0; j <= 10; j++) {
            const y = bottom - j * 34;

            line(x, y, x + 14, y, "#b9d2d0", 2);
            txt(`${j * 10}`, x + 18, y + 4, 9, "#c2d7d7");
        }

        const target = getLevel().targets[i];
        const targetY = bottom - target * 3.4;

        // Target indicator.
        if (visibility > 20) {
            line(x - 12, targetY, x + width + 12, targetY, "#e8d18c", 3);
            txt(`TARGET ${target}`, x + width / 2, targetY - 9, 11, "#fff1b0", "center");
        } else {
            txt("???", x + width / 2, targetY, 20, "#7b8182", "center");
        }

        // Current elevation marker.
        if (i === laneIndex) {
            const currentY = bottom - elevation * 3.4;

            rect(x + 10, currentY - 7, width - 20, 14, "#df9b51");
            txt("YOU", x + width / 2, currentY - 13, 10, "#ffffff", "center");
        }

        txt(`SHAFT ${i + 1}`, x + width / 2, 165, 12, "#e5f1e9", "center");
    }
}

function drawWinch() {
    const x = 500;
    const y = 110;

    // Winch frame.
    rect(405, 90, 190, 55, "#394e54");
    ctx.strokeStyle = "#b0c2b9";
    ctx.lineWidth = 3;
    ctx.strokeRect(405, 90, 190, 55);

    // Winch wheel.
    ctx.beginPath();
    ctx.arc(x, y + 28, 23, 0, Math.PI * 2);
    ctx.fillStyle = "#7e8c82";
    ctx.fill();
    ctx.strokeStyle = "#d0bd92";
    ctx.stroke();

    // Wheel spokes.
    for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + time * 0.4;

        line(
            x, y + 28,
            x + Math.cos(a) * 20,
            y + 28 + Math.sin(a) * 20,
            "#e0d0a9", 2
        );
    }

    // Tether cable.
    const cableX = 500;
    const cableLength = 150 + (100 - elevation) * 2.2;

    line(
        cableX, 145,
        cableX + 8, 145 + cableLength,
        cable > 30 ? "#d2c6a4" : "#d94c42",
        4
    );

    // Harpoon hook.
    const hookY = Math.min(550, 145 + cableLength);

    ctx.strokeStyle = "#d9d6c5";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cableX + 8, hookY);
    ctx.lineTo(cableX + 23, hookY + 12);
    ctx.lineTo(cableX + 23, hookY + 25);
    ctx.arc(cableX + 10, hookY + 25, 13, 0, Math.PI);
    ctx.stroke();

    txt("WINCH-TETHER ASSEMBLY", x, 75, 11, "#e5e6d4", "center");
}

function drawMachine() {
    // Machine panel.
    rect(35, 385, 210, 165, "#34494e");

    ctx.strokeStyle = "#b4c4b6";
    ctx.lineWidth = 2;
    ctx.strokeRect(35, 385, 210, 165);

    txt("BAROMETRIC TUBE", 140, 408, 12, "#e1d5ad", "center");

    // Tube.
    rect(113, 425, 55, 75, "#1e333a");
    ctx.strokeStyle = "#bdc7b8";
    ctx.strokeRect(113, 425, 55, 75);

    // Boiling fluid.
    const fluidHeight = 65 * temperature / 100;
    rect(118, 495 - fluidHeight, 45, fluidHeight, "#d9a45c");

    // Bubbles.
    if (held.e && temperature > 20) {
        for (let i = 0; i < 5; i++) {
            const bx = 120 + Math.random() * 38;
            const by = 493 - Math.random() * Math.max(8, fluidHeight);

            ctx.beginPath();
            ctx.arc(bx, by, 2 + Math.random() * 3, 0, Math.PI * 2);
            ctx.strokeStyle = "#fff1c8";
            ctx.stroke();
        }
    }

    txt(`${Math.floor(temperature)}°C`, 140, 520, 13, "#ffffff", "center");

    // Status.
    txt(
        boilReady ? "READY" : "HEATING",
        140, 540, 10,
        boilReady ? "#9cffb6" : "#e6bd82",
        "center"
    );

    // Boil button.
    rect(65, 430, 35, 35, "#9b7144");
    txt("E", 82, 453, 17, "#ffffff", "center");

    // Measurement button.
    rect(180, 430, 48, 35, "#527b77");
    txt("READ", 204, 453, 11, "#ffffff", "center");
}

function drawHUD() {
    rect(15, 12, 970, 65, "rgba(20,39,48,0.92)");
    ctx.strokeStyle = "#b0c0b2";
    ctx.strokeRect(15, 12, 970, 65);

    txt(`LEVEL 0${level}`, 32, 38, 16, "#f0d6a0");
    txt(getLevel().name, 32, 60, 10, "#c4d6d2");

    // Cable gauge.
    txt("CABLE", 335, 32, 10, "#ffffff");
    rect(335, 42, 140, 13, "#26363b");
    rect(335, 42, 140 * cable / 100, 13,
        cable < 30 ? "#d84b42" : "#d2a65f");

    // Visibility gauge.
    txt("VISIBILITY", 520, 32, 10, "#ffffff");
    rect(520, 42, 140, 13, "#26363b");
    rect(520, 42, 140 * visibility / 100, 13,
        visibility < 30 ? "#d84b42" : "#91c6d0");

    // Elevation.
    txt("ALTITUDE", 700, 32, 10, "#ffffff");
    txt(`${Math.floor(elevation)} m`, 700, 58, 19, "#f3dca7");

    if (level === 2) {
        txt(
            `TIME ${Math.ceil(Math.max(0, getLevel().timeLimit - elapsed))}s`,
            930, 48, 12, "#f0c9a2", "right"
        );
    }
}

function drawFog() {
    // Fog opacity increases as visibility decreases.
    const opacity = 1 - visibility / 100;

    ctx.fillStyle = `rgba(220,235,235,${opacity * 0.78})`;
    ctx.fillRect(0, 100, W, 460);

    // Moving fog banks.
    ctx.globalAlpha = opacity * 0.55;

    clouds.forEach(c => {
        drawCloud(c.x, c.y, c.scale, "#e3ece9");
    });

    ctx.globalAlpha = 1;
}

function drawInstructions() {
    txt(
        `TARGET: ${currentTarget()} m`,
        35, 350, 14, "#fff0c8"
    );

    txt(
        `SHAFT: ${laneIndex + 1}/${getLevel().targets.length}`,
        35, 370, 11, "#d2e4df"
    );

    if (messageTimer > 0) {
        txt(message, 500, 165, 17, "#fff1bd", "center");
    }

    // On-screen controls.
    rect(755, 405, 190, 140, "rgba(29,48,54,0.95)");
    ctx.strokeStyle = "#b2c3b5";
    ctx.strokeRect(755, 405, 190, 140);

    txt("WINCH CONTROL", 850, 428, 12, "#f0d6a0", "center");

    rect(790, 445, 50, 35, "#647c79");
    rect(860, 445, 50, 35, "#647c79");

    txt("UP", 815, 468, 13, "#ffffff", "center");
    txt("DOWN", 885, 468, 11, "#ffffff", "center");

    txt("HOLD E TO BOIL", 850, 505, 11, "#d9c49c", "center");
    txt("SPACE TO MEASURE", 850, 526, 11, "#d9c49c", "center");
}

function overlay(title, subtitle, buttonText) {
    rect(0, 0, W, H, "rgba(10,24,32,0.86)");

    txt(title, 500, 250, 34, "#d8c28f", "center");
    txt(subtitle, 500, 292, 14, "#d5e2de", "center");

    rect(375, 340, 250, 50, "#45676b");
    ctx.strokeStyle = "#c5d4ba";
    ctx.strokeRect(375, 340, 250, 50);

    txt(buttonText, 500, 371, 15, "#ffffff", "center");
}

function draw() {
    drawBackground();
    drawShafts();
    drawWinch();
    drawMachine();
    drawHUD();
    drawInstructions();

    // Fog is drawn over the environment.
    drawFog();

    // Keep important HUD elements visible over the fog.
    drawHUD();
    drawInstructions();

    if (gameState === "menu") {
        overlay(
            "HARPOON HYPSOMETER",
            "THE CLOUD DOCKS ARE DISAPPEARING. FIND YOUR ALTITUDE.",
            "START EXPEDITION"
        );
    }

    if (gameState === "won") {
        if (level === 1) {
            overlay(
                "ALTITUDE VERIFIED",
                "THE FIRST DOCK IS SECURE. A SECOND SHAFT AWAITS.",
                "ENTER LEVEL 2"
            );
        } else {
            overlay(
                "EXPEDITION COMPLETE",
                "BOTH ALTITUDES MEASURED. THE SKY IS YOURS.",
                "PLAY AGAIN"
            );
        }
    }

    if (gameState === "lost") {
        let title = "EXPEDITION FAILED";
        let subtitle = "THE CLOUDS HAVE CLAIMED THE DOCK.";

        if (cable <= 0) {
            title = "CABLE SNAPPED";
            subtitle = "THE HARPOON HAS LOST ITS TETHER.";
        } else if (visibility <= 0) {
            title = "VISIBILITY LOST";
            subtitle = "THE DOCK HAS VANISHED INTO THE FOG.";
        } else if (level === 2 && elapsed >= getLevel().timeLimit) {
            subtitle = "THE EXPEDITION TIME HAS EXPIRED.";
        }

        overlay(title, subtitle, "RESTART");
    }
}

function loop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.04);
    lastTime = timestamp;

    update(dt);
    draw();

    requestAnimationFrame(loop);
}

// Keyboard controls.
document.addEventListener("keydown", e => {
    const key = e.key.toLowerCase();

    if (["arrowup", "arrowdown", " "].includes(key)) {
        e.preventDefault();
    }

    if (key === "r") {
        restart();
        return;
    }

    if (gameState !== "playing") {
        if (key === "enter") {
            if (gameState === "menu") startGame(1);
            else if (gameState === "won" && level === 1) startGame(2);
            else startGame(1);
        }
        return;
    }

    if (key === "w" || key === "arrowup") held.w = true;
    if (key === "s" || key === "arrowdown") held.s = true;

    if (key === "e") held.e = true;

    if (e.code === "Space" && !e.repeat) {
        measure();
    }
});

document.addEventListener("keyup", e => {
    const key = e.key.toLowerCase();

    if (key === "w" || key === "arrowup") held.w = false;
    if (key === "s" || key === "arrowdown") held.s = false;
    if (key === "e") held.e = false;
});

window.addEventListener("blur", () => {
    held = {};
});

// Mouse controls.
canvas.addEventListener("click", e => {
    const bounds = canvas.getBoundingClientRect();

    const x = (e.clientX - bounds.left) * W / bounds.width;
    const y = (e.clientY - bounds.top) * H / bounds.height;

    if (gameState !== "playing") {
        if (x >= 350 && x <= 650 && y >= 320 && y <= 410) {
            if (gameState === "menu") startGame(1);
            else if (gameState === "won" && level === 1) startGame(2);
            else startGame(1);
        }
        return;
    }

    // Boil button.
    if (x >= 60 && x <= 105 && y >= 425 && y <= 470) {
        boil();
    }

    // Measure button.
    if (x >= 175 && x <= 235 && y >= 425 && y <= 470) {
        measure();
    }

    // Winch up.
    if (x >= 785 && x <= 845 && y >= 440 && y <= 485) {
        moveWinch(1, 0.5);
    }

    // Winch down.
    if (x >= 855 && x <= 915 && y >= 440 && y <= 485) {
        moveWinch(-1, 0.5);
    }
});

// Mouse hold for boiling.
canvas.addEventListener("mousedown", e => {
    const bounds = canvas.getBoundingClientRect();
    const x = (e.clientX - bounds.left) * W / bounds.width;
    const y = (e.clientY - bounds.top) * H / bounds.height;

    if (gameState === "playing" &&
        x >= 60 && x <= 105 &&
        y >= 425 && y <= 470) {
        held.e = true;
    }
});

window.addEventListener("mouseup", () => {
    held.e = false;
});

for (let i = 0; i < 9; i++) {
    clouds.push({
        x: Math.random() * W,
        y: 100 + Math.random() * 400,
        speed: 5 + Math.random() * 15,
        scale: 0.4 + Math.random() * 0.7
    });
}

requestAnimationFrame(loop);
