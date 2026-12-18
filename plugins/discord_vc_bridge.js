// --- Discord Voice Channel & Rich Presence Bridge ---
// Dieses Plugin fängt den Audio-Ausgang ab und sendet ihn live an den Discord-Bot!

console.log("Discord VC Bridge Plugin geladen!");

const BOT_API_URL = 'http://127.0.0.1:8081/update';
const BOT_WS_URL = 'ws://127.0.0.1:8081/ws';

let ws = null;
let processor = null;
let stopped = false;
let botVolume = 1.0;
let injectedUI = [];

// Der Pegel kommt aus dem EQ-Panel. Er ist unabhaengig vom Master-Regler.
window.InfernoBot = {
    setVolume: (v) => {
        const value = parseFloat(v);
        if (!isNaN(value)) botVolume = Math.max(0, Math.min(2, value));
    },
    getVolume: () => botVolume
};

function cleanupUI() {
    injectedUI.forEach(el => el.remove());
    injectedUI = [];
}

function injectCSS(css) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    injectedUI.push(style);
    window.InfernoPluginAPI.registerCleanup(() => style.remove());
}

function injectElement(parentSelector, html) {
    const parent = document.querySelector(parentSelector);
    if (!parent) return;
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const el = temp.firstElementChild;
    parent.appendChild(el);
    injectedUI.push(el);
    window.InfernoPluginAPI.registerCleanup(() => el.remove());
    return el;
}

function injectBefore(targetSelector, html) {
    const target = document.querySelector(targetSelector);
    if (!target) return;
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const el = temp.firstElementChild;
    target.parentNode.insertBefore(el, target);
    injectedUI.push(el);
    window.InfernoPluginAPI.registerCleanup(() => el.remove());
    return el;
}

setTimeout(() => {
    // Kein eigener Regler mehr in der Seitenleiste: der Bot-Pegel sitzt im EQ-Panel
    if (window.setBotVolume) window.setBotVolume(botVolume);
}, 1000);

function connectWebSocket() {
    if (stopped) return;
    ws = new WebSocket(BOT_WS_URL);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => console.log("Verbunden mit Discord Bot Audio-Stream!");
    ws.onclose = () => {
        if (stopped) return;
        console.log("Verbindung zum Bot verloren. Versuche Reconnect in 5s...");
        setTimeout(connectWebSocket, 5000);
    };
    ws.onerror = (err) => console.error("WS Error", err);
}

connectWebSocket();

window.InfernoPluginAPI.registerCleanup(() => {
    stopped = true;
    cleanupUI();
    if (ws) { ws.onclose = null; try { ws.close(); } catch(e) {} ws = null; }
    if (processor) { try { processor.disconnect(); } catch(e) {} processor = null; }
    delete window.InfernoBot;
});

function sendToDiscordBot(action, meta) {
    if (!meta) return;
    fetch(BOT_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: action, meta: meta })
    }).catch(() => {});
}

window.InfernoPluginAPI.on('onPlay', (meta) => {
    sendToDiscordBot('play', meta);
    startAudioCapture();
});

window.InfernoPluginAPI.on('onTrackChange', (meta) => {
    sendToDiscordBot('play', meta);
    startAudioCapture();
});

window.InfernoPluginAPI.on('onPause', () => {
    sendToDiscordBot('pause', window.InfernoPluginAPI.getCurrentMetadata());
});

function startAudioCapture() {
    if (processor) return;
    const audioCtx = window.InfernoPluginAPI.getAudioContext();
    const analyser = window.InfernoPluginAPI.getAnalyser();
    if (!audioCtx || !analyser) return;

    processor = audioCtx.createScriptProcessor(16384, 2, 2);
    analyser.connect(processor);
    processor.connect(audioCtx.destination);

    window.InfernoPluginAPI.registerCleanup(() => {
        if (processor) {
            try { processor.disconnect(); } catch(e) {}
            processor = null;
        }
    });

    processor.onaudioprocess = (e) => {
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const left = e.inputBuffer.getChannelData(0);
        const right = e.inputBuffer.getChannelData(1);
        const pcm = new Int16Array(left.length * 2);
        for (let i = 0; i < left.length; i++) {
            let l = left[i] * 1.2 * botVolume;
            let r = right[i] * 1.2 * botVolume;
            l = Math.max(-1, Math.min(1, l));
            r = Math.max(-1, Math.min(1, r));
            pcm[i * 2] = l < 0 ? l * 0x8000 : l * 0x7FFF;
            pcm[i * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7FFF;
        }
        ws.send(pcm.buffer);
    };
}
