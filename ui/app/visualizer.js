let isVisualizerEnabled = true; // on by default

let isDynamicColorEnabled = true; // Global state for dynamic colors
let currentThemeColor = { r: 255, g: 0, b: 0 }; // Default Inferno Red

// --- TOGGLE VISUAL ---
function toggleVisualizer(isEnabled) {
    isVisualizerEnabled = isEnabled;
    const canvas = document.getElementById('visualizer');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (!isEnabled) {
        if (visRaf) { cancelAnimationFrame(visRaf); visRaf = null; }
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else {
        draw();
    }
}
// --- VISUAL ---
function setupVisualizer(elem) {
    if (!audioCtx) return;
    // EQ und Master vorbereiten (app/audiofx.js)
    if (typeof ensureAudioGraph === 'function') ensureAudioGraph();
    if (!analyser) {
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        // Falls audiofx.js fehlt: direkt mit dem Ausgang verbinden, damit Ton hörbar bleibt
        if (typeof ensureAudioGraph !== 'function') {
            try {
                analyser.connect(audioCtx.destination);
                analyser._infernoDirectOut = true;
            } catch (e) {}
        }
        draw();
    }
    const target = typeof getEqInput === 'function' ? getEqInput() : analyser;
    try {
        if (elem === audio && !sourceAudio) {
            sourceAudio = audioCtx.createMediaElementSource(audio);
            sourceAudio.connect(target);
        } else if (elem === video && !sourceVideo) {
            sourceVideo = audioCtx.createMediaElementSource(video);
            sourceVideo.connect(target);
        }
    } catch(e) {}
}

// --- VISUALIZER: AURORA WELLE ---
// Eine weiche, gespiegelte Welle mit Glanzkante, Spiegelung und Funken.
// Die Farbe kommt aus currentColor (dynamische Cover-Farbe).

let visRaf = null;
let visPhase = 0;
let visSmooth = [];
let visParticles = [];
let visLevel = 0;
let visPeak = 0.5;

function visRgba(color, alpha) {
    return 'rgba(' + (color.r | 0) + ',' + (color.g | 0) + ',' + (color.b | 0) + ',' + alpha + ')';
}

// Helle Variante der Cover-Farbe (für die Glanzkante)
function visLighten(color, amount) {
    return {
        r: Math.min(255, Math.round(color.r + (255 - color.r) * amount)),
        g: Math.min(255, Math.round(color.g + (255 - color.g) * amount)),
        b: Math.min(255, Math.round(color.b + (255 - color.b) * amount))
    };
}

function visDarker(color, factor) {
    return {
        r: Math.round(color.r * factor),
        g: Math.round(color.g * factor),
        b: Math.round(color.b * factor)
    };
}

// Startet genau eine Animations-Schleife
function draw() {
    if (visRaf || !isVisualizerEnabled) return;
    const tick = function () {
        visRaf = requestAnimationFrame(tick);
        renderVisualizerFrame();
    };
    visRaf = requestAnimationFrame(tick);
}

// Weiche Linie durch alle Punkte (quadratische Zwischenschritte, keine Ecken)
function visLinePath(ctx, xs, ys) {
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < xs.length - 1; i++) {
        const mx = (xs[i] + xs[i + 1]) / 2;
        const my = (ys[i] + ys[i + 1]) / 2;
        ctx.quadraticCurveTo(xs[i], ys[i], mx, my);
    }
    ctx.lineTo(xs[xs.length - 1], ys[ys.length - 1]);
}

// Gleiche weiche Linie, aber unten zur Grundlinie geschlossen (für die Fläche)
function visWavePath(ctx, xs, ys, baseY) {
    ctx.beginPath();
    ctx.moveTo(xs[0], baseY);
    ctx.lineTo(xs[0], ys[0]);
    for (let i = 1; i < xs.length - 1; i++) {
        const mx = (xs[i] + xs[i + 1]) / 2;
        const my = (ys[i] + ys[i + 1]) / 2;
        ctx.quadraticCurveTo(xs[i], ys[i], mx, my);
    }
    ctx.lineTo(xs[xs.length - 1], ys[ys.length - 1]);
    ctx.lineTo(xs[xs.length - 1], baseY);
    ctx.closePath();
}

function renderVisualizerFrame() {
    const canvas = document.getElementById('visualizer');
    if (!canvas || !isVisualizerEnabled) return;
    const ctx = canvas.getContext('2d');

    // Canvas in echter Fenster-Größe zeichnen, sonst wird das Bild unscharf
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round((rect.width || 300) * dpr));
    const height = Math.max(1, Math.round((rect.height || 80) * dpr));
    if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
    }

    ctx.clearRect(0, 0, width, height);
    visPhase += 0.02;

    const theme = (typeof isDynamicColorEnabled !== 'undefined' && isDynamicColorEnabled)
        ? currentColor
        : (window.InfernoTheme ? window.InfernoTheme.accentRgb() : { r: 255, g: 0, b: 0 });
    const bright = visLighten(theme, 0.3);
    const pale = visLighten(theme, 0.68);
    const deep = visDarker(theme, 0.4);

    // --- Werte holen ---
    const points = Math.max(80, Math.min(320, Math.round(width / (4 * dpr))));
    if (visSmooth.length !== points) {
        visSmooth = new Array(points).fill(0);
        visParticles = [];
    }

    let playing = false;
    let bins = null;
    if (typeof analyser !== 'undefined' && analyser &&
        typeof current !== 'undefined' && current && !current.paused) {
        bins = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(bins);
        playing = true;
    }

    // --- Kurve bauen: Bass in die Mitte, Höhen zu den Rändern ---
    const raw = new Array(points);
    let bass = 0;
    if (playing) {
        let sum = 0;
        const lowBins = Math.min(8, bins.length);
        for (let b = 0; b < lowBins; b++) sum += bins[b] / 255;
        bass = lowBins ? sum / lowBins : 0;
    }
    for (let i = 0; i < points; i++) {
        let target = 0;
        if (playing) {
            const edge = Math.abs((i / (points - 1)) - 0.5) * 2;   // 0 Mitte, 1 Rand
            const pos = Math.pow(edge, 1.1) * (bins.length - 1) * 0.85;
            const i0 = Math.floor(pos);
            const i1 = Math.min(bins.length - 1, i0 + 1);
            const frac = pos - i0;
            // Zwischen zwei Bins überblenden: keine Sprünge
            const value = (bins[i0] * (1 - frac) + bins[i1] * frac) / 255;
            target = Math.pow(value, 1.2);
        }
        // Weich nachlaufen: schnell hoch, langsam zurück
        const prev = visSmooth[i] || 0;
        visSmooth[i] = prev + (target - prev) * (target > prev ? 0.35 : 0.1);
        const idle = 0.07 + 0.03 * Math.sin(visPhase * 1.3 + i * 0.35) +
                     0.015 * Math.sin(visPhase * 0.7 - i * 0.12);
        raw[i] = playing ? Math.max(visSmooth[i], idle * 0.5) : idle;
    }
    visLevel += (bass - visLevel) * 0.15;

    // Räumlich glätten: keine Stufen in der Kurve
    let amp = raw;
    for (let pass = 0; pass < 1; pass++) {
        const src = amp;
        const next = new Array(points);
        for (let i = 0; i < points; i++) {
            const a = src[Math.max(0, i - 1)];
            const b = src[i];
            const c = src[Math.min(points - 1, i + 1)];
            next[i] = (a + 2 * b + c) / 4;
        }
        amp = next;
    }

    // Pegel angleichen: die Welle bleibt sichtbar, auch bei leiser Musik
    let peak = 0;
    for (let i = 0; i < points; i++) if (amp[i] > peak) peak = amp[i];
    visPeak += (peak - visPeak) * 0.06;
    const gain = Math.max(0.7, Math.min(1.8, 0.82 / Math.max(0.05, visPeak)));

    const cy = height * 0.52;      // Grundlinie
    const maxH = height * 0.42;    // höchster Punkt
    const xs = [];
    const ys = [];
    const mirrorYs = [];
    for (let i = 0; i < points; i++) {
        xs.push((i / (points - 1)) * width);
        ys.push(cy - Math.min(1, amp[i] * gain) * maxH);
        mirrorYs.push(cy + (cy - ys[i]) * 0.7);
    }

    // --- Farbiger Schein hinter der Welle (Ellipse, endet vor dem Rand) ---
    ctx.save();
    ctx.translate(width / 2, cy);
    ctx.scale(width * 0.45, height * 0.5);
    const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    aura.addColorStop(0, visRgba(theme, 0.24 + 0.2 * visLevel));
    aura.addColorStop(0.6, visRgba(theme, 0.07 + 0.07 * visLevel));
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();

    // --- Fläche über der Grundlinie ---
    const topY = Math.min.apply(null, ys);
    const fill = ctx.createLinearGradient(0, topY, 0, cy);
    fill.addColorStop(0, visRgba(bright, 0.9));
    fill.addColorStop(0.3, visRgba(theme, 0.95));
    fill.addColorStop(1, visRgba(deep, 0.55));
    visWavePath(ctx, xs, ys, cy);
    ctx.fillStyle = fill;
    ctx.fill();

    // --- Spiegelung unter der Grundlinie ---
    const mirror = ctx.createLinearGradient(0, cy, 0, cy + maxH);
    mirror.addColorStop(0, visRgba(theme, 0.55));
    mirror.addColorStop(1, 'rgba(0,0,0,0)');
    visWavePath(ctx, xs, mirrorYs, cy);
    ctx.fillStyle = mirror;
    ctx.fill();

    // --- Glanzkanten oben (zwei Linien: Farbe + heller Kern) ---
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = visRgba(theme, 0.95);
    ctx.shadowBlur = (9 + 18 * visLevel) * dpr;
    ctx.strokeStyle = visRgba(bright, 0.95);
    ctx.lineWidth = Math.max(1.5, 2.6 * dpr);
    visLinePath(ctx, xs, ys);
    ctx.stroke();

    // feiner heller Kern genau auf der Kante
    ctx.shadowBlur = 0;
    ctx.strokeStyle = visRgba(pale, 0.4);
    ctx.lineWidth = Math.max(0.6, 0.8 * dpr);
    ctx.stroke();

    // --- Kante der Spiegelung ---
    ctx.shadowBlur = 0;
    ctx.strokeStyle = visRgba(theme, 0.35);
    ctx.lineWidth = Math.max(1, 1 * dpr);
    visLinePath(ctx, xs, mirrorYs);
    ctx.stroke();
    ctx.restore();

    // --- Grundlinie, in der Mitte hell ---
    const base = ctx.createLinearGradient(0, 0, width, 0);
    base.addColorStop(0, 'rgba(0,0,0,0)');
    base.addColorStop(0.5, visRgba(theme, 0.5));
    base.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = base;
    ctx.fillRect(0, cy - 0.5 * dpr, width, Math.max(1, dpr));

    // --- Funken an den Spitzen ---
    if (playing && visParticles.length < 90) {
        const spawn = Math.max(1, Math.round(points / 24));
        for (let n = 0; n < spawn; n++) {
            const i = Math.floor(Math.random() * points);
            if (amp[i] > 0.35) {
                visParticles.push({
                    x: xs[i], y: ys[i],
                    vx: (Math.random() - 0.5) * 0.5 * dpr,
                    vy: -(0.35 + Math.random() * 0.7) * dpr,
                    life: 1,
                    size: (0.8 + Math.random() * 1.6) * dpr
                });
            }
        }
    }
    ctx.save();
    for (let p = visParticles.length - 1; p >= 0; p--) {
        const dot = visParticles[p];
        dot.x += dot.vx;
        dot.y += dot.vy;
        dot.vy *= 0.985;
        dot.life -= 0.012;
        if (dot.life <= 0 || dot.y < -10) {
            visParticles.splice(p, 1);
            continue;
        }
        ctx.globalAlpha = Math.max(0, dot.life * 0.75);
        ctx.fillStyle = visRgba(bright, 1);
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}
// HELPER: RGB TO HSL CONVERSION
function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;

    if (max === min) {
        h = s = 0; 
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
    }
    return { h: h * 360, s: s * 100, l: l * 100 };
}

// --- AMBIENT GLOW ---
let isAmbientGlowEnabled = false;

function toggleAmbientGlowEffect(enabled) {
    isAmbientGlowEnabled = enabled;
    const glow = document.getElementById('ambient-glow');
    if (!glow) return;
    if (enabled) {
        glow.classList.add('active');
        if (cover.style.display !== 'none' && cover.complete && cover.naturalWidth > 0) {
            getAverageColor(cover);
        }
    } else {
        glow.classList.remove('active');
    }
}

function updateAmbientGlow(color) {
    const glow = document.getElementById('ambient-glow');
    if (!glow || !isAmbientGlowEnabled) return;
    const rgb = `${color.r}, ${color.g}, ${color.b}`;
    glow.style.background = `radial-gradient(circle, rgba(${rgb},0.5) 0%, rgba(${rgb},0.15) 40%, transparent 70%)`;
    glow.classList.add('active');
}

// GET COVER COLOR
// Global state to track the current color and animation frame
let currentColor = { r: 255, g: 0, b: 0 }; 
let colorAnimationId = null;

/**
 * Smoothly transitions the --red CSS variable to a new color using JS.
 * @param {Object} target - The destination RGB values {r, g, b}.
 * @param {number} duration - Transition duration in milliseconds.
 */
function animateColorTransition(target, duration = 800) {
    const start = { ...currentColor };
    const startTime = performance.now();

    // Cancel any existing animation to prevent flickering
    if (colorAnimationId) cancelAnimationFrame(colorAnimationId);

    function update(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Cubic ease-out function to make the transition feel natural
        const ease = 1 - Math.pow(1 - progress, 3);

        // Calculate intermediate RGB values
        const r = Math.round(start.r + (target.r - start.r) * ease);
        const g = Math.round(start.g + (target.g - start.g) * ease);
        const b = Math.round(start.b + (target.b - start.b) * ease);

        // Update current state
        currentColor = { r, g, b };

        // Convert to HEX and apply to CSS variables
        const hex = "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
        document.documentElement.style.setProperty('--dynamic', hex);
        document.documentElement.style.setProperty('--dynamic-bright', hex);

        // Continue animation if not finished
        if (progress < 1) {
            colorAnimationId = requestAnimationFrame(update);
        }
    }

    colorAnimationId = requestAnimationFrame(update);
}

/**
 * Extracts the average color and triggers the smooth transition.
 */
function getAverageColor(imgElement) {
    return new Promise((resolve) => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        canvas.width = 64; 
        canvas.height = 64;
        ctx.drawImage(imgElement, 0, 0, 64, 64);

        try {
            const imageData = ctx.getImageData(0, 0, 64, 64).data;
            let r = 0, g = 0, b = 0;

            for (let i = 0; i < imageData.length; i += 4) {
                r += imageData[i];
                g += imageData[i + 1];
                b += imageData[i + 2];
            }

            const count = imageData.length / 4;
            const result = {
                r: Math.floor(r / count),
                g: Math.floor(g / count),
                b: Math.floor(b / count)
            };
            
            if (typeof isDynamicColorEnabled !== 'undefined' && isDynamicColorEnabled) {
                animateColorTransition(result);
            }
            if (typeof isAmbientGlowEnabled !== 'undefined' && isAmbientGlowEnabled) {
                updateAmbientGlow(result);
            }
            
            resolve(result);
        } catch (e) {
            const fallback = { r: 255, g: 0, b: 0 };
            if (typeof isDynamicColorEnabled !== 'undefined' && isDynamicColorEnabled) {
                animateColorTransition(fallback);
            }
            if (typeof isAmbientGlowEnabled !== 'undefined' && isAmbientGlowEnabled) {
                updateAmbientGlow(fallback);
            }
            resolve(fallback);
        }
    });
}

function toggleDynamicColor(isEnabled) {
    isDynamicColorEnabled = isEnabled;
    
    if (!isEnabled) {
        // Zurueck zur Akzentfarbe des gewaehlten Themes
        animateColorTransition(window.InfernoTheme ? window.InfernoTheme.accentRgb() : { r: 255, g: 0, b: 0 });
    } else {
        if (cover.style.display !== "none") {
            cover.onload(); 
        }
    }
}


