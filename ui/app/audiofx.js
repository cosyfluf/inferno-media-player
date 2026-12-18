/**
 * AUDIO FX: EQUALIZER + MASTER
 * Master und EQ wirken nur auf den Player. Der Discord-Bot hat einen eigenen Pegel.
 */

const EQ_FREQS = [60, 170, 400, 1000, 3000, 8000, 14000];
const EQ_PRESETS = {
    flat:  [0, 0, 0, 0, 0, 0, 0],
    bass:  [9, 7, 4, 0, 0, 0, 1],
    vocal: [-2, -1, 2, 5, 4, 1, -1],
    rock:  [6, 3, -1, -2, 2, 4, 5]
};
const AUDIO_SETTINGS_KEY = 'inferno_audio';

let eqInput = null;      // Eingang der EQ-Kette
let eqBands = [];        // Biquad-Filter
let masterGain = null;   // Master-Lautstaerke
let masterVolume = 1;
let eqLevels = [0, 0, 0, 0, 0, 0, 0];
let eqPreset = 'flat';   // 'flat' = Default, Presetname oder null = persoenlich
let botVolume = 1;

// Kette: Quelle -> EQ -> Analyser -> Master -> Ausgang
// Der Bot liest am Analyser ab, also vor dem Master.
function ensureAudioGraph() {
    if (!audioCtx) return;
    if (!analyser) {
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
    }
    if (!eqInput) {
        eqInput = audioCtx.createGain();
        let node = eqInput;
        eqBands = EQ_FREQS.map((freq) => {
            const band = audioCtx.createBiquadFilter();
            band.type = 'peaking';
            band.frequency.value = freq;
            band.Q.value = 1.0;
            band.gain.value = 0;
            node.connect(band);
            node = band;
            return band;
        });
        masterGain = audioCtx.createGain();
        masterGain.gain.value = masterVolume;
        node.connect(analyser);
        if (analyser._infernoDirectOut) {
            try { analyser.disconnect(audioCtx.destination); } catch (e) {}
            analyser._infernoDirectOut = false;
        }
        analyser.connect(masterGain);
        masterGain.connect(audioCtx.destination);
        applyEq();
        // Element-Lautstaerke bleibt voll, der Gain macht die Regelung
        try { audio.volume = 1; video.volume = 1; } catch (e) {}
        if (typeof draw === 'function') draw();
    }
}

function getEqInput() {
    return eqInput || analyser;
}

function applyEq() {
    eqBands.forEach((band, i) => {
        if (band) band.gain.value = eqLevels[i] || 0;
    });
    document.querySelectorAll('.eq-band').forEach((row, i) => {
        const idx = row.dataset && row.dataset.band !== undefined ? Number(row.dataset.band) : i;
        const level = eqLevels[idx];
        if (!Number.isFinite(level)) return;
        const value = row.querySelector('.eq-band-value');
        if (value) value.textContent = (level > 0 ? '+' : '') + level + 'dB';
        const input = row.querySelector('input');
        if (input && document.activeElement !== input) input.value = level;
    });
    saveAudioSettings();
}

function setEqBand(index, db) {
    eqLevels[index] = Math.max(-12, Math.min(12, Number(db) || 0));
    eqPreset = null;
    markActivePreset(null);
    applyEq();
}

function setEqPreset(name) {
    const preset = EQ_PRESETS[name];
    if (!preset) return;
    eqLevels = preset.slice();
    eqPreset = name;
    applyEq();
    markActivePreset(name);
}

function markActivePreset(name) {
    document.querySelectorAll('.eq-preset').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.preset === name);
    });
}

function toggleEqPanel(force) {
    const panel = document.getElementById('eq-panel');
    const btn = document.getElementById('eq-toggle');
    if (!panel) return;
    const open = force === undefined ? !panel.classList.contains('open') : force;
    panel.classList.toggle('open', open);
    if (btn) btn.classList.toggle('active', open);
}

function setMasterVolume(value) {
    masterVolume = Math.max(0, Math.min(1, Number(value) || 0));
    if (masterGain) {
        masterGain.gain.value = masterVolume;
        try { audio.volume = 1; video.volume = 1; } catch (e) {}
    } else {
        // Noch keine Kette da: direkt am Element regeln
        try { audio.volume = masterVolume; video.volume = masterVolume; } catch (e) {}
    }
    ['volume-slider', 'settings-volume', 'mini-volume'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.value !== String(masterVolume)) el.value = masterVolume;
    });
    saveAudioSettings();
}

function setBotVolume(value) {
    botVolume = Math.max(0, Math.min(2, Number(value) || 0));
    if (window.InfernoBot && typeof window.InfernoBot.setVolume === 'function') {
        window.InfernoBot.setVolume(botVolume);
    }
    saveAudioSettings();
}

// Wird nur im localStorage des jeweiligen Nutzers gespeichert, nicht im Repo.
function saveAudioSettings() {
    try {
        localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify({
            master: masterVolume, eq: eqLevels, preset: eqPreset, bot: botVolume
        }));
    } catch (e) {}
}

function loadAudioSettings() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY) || 'null'); } catch (e) {}
    if (saved) {
        if (Array.isArray(saved.eq) && saved.eq.length === EQ_FREQS.length) {
            eqLevels = saved.eq.map((v) => Math.max(-12, Math.min(12, Number(v) || 0)));
        }
        if (typeof saved.preset === 'string' && EQ_PRESETS[saved.preset]) {
            eqPreset = saved.preset;
        } else {
            eqPreset = null;
        }
        if (saved.bot !== undefined) botVolume = Math.max(0, Math.min(2, Number(saved.bot) || 0));
    }
    setMasterVolume(saved && saved.master !== undefined ? saved.master : 1);
    applyEq();
    markActivePreset(eqPreset);
    const botSlider = document.getElementById('bot-vol-slider');
    if (botSlider) botSlider.value = botVolume;
    setBotVolume(botVolume);
}

function buildEqUi() {
    ['eq-bands', 'settings-eq-bands'].forEach((id) => {
        const box = document.getElementById(id);
        if (!box) return;
        box.innerHTML = '';
        EQ_FREQS.forEach((freq, i) => {
            const row = document.createElement('div');
            row.className = 'eq-band';
            row.dataset.band = String(i);
            const label = freq >= 1000 ? (freq / 1000) + 'k' : freq + '';
            row.innerHTML = `
                <span class="eq-band-label">${label}</span>
                <input type="range" min="-12" max="12" step="1" value="${eqLevels[i]}">
                <span class="eq-band-value"></span>`;
            const input = row.querySelector('input');
            input.addEventListener('input', (e) => setEqBand(i, e.target.value));
            box.appendChild(row);
        });
    });
}

let audioFxInited = false;

function initAudioFx() {
    if (audioFxInited) return;
    audioFxInited = true;
    buildEqUi();

    ['volume-slider', 'settings-volume', 'mini-volume'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', (e) => setMasterVolume(e.target.value));
    });

    const botSlider = document.getElementById('bot-vol-slider');
    if (botSlider) botSlider.addEventListener('input', (e) => setBotVolume(e.target.value));

    loadAudioSettings();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAudioFx);
} else {
    initAudioFx();
}

// Der Bot kann nach dem Laden dazukommen: Pegel dann nachschicken
window.addEventListener('pywebviewready', () => {
    if (window.InfernoBot) window.InfernoBot.setVolume(botVolume);
});
