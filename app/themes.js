// --- THEMES: Presets waehlen, Farben anpassen, eigene Themes erstellen ---

const BUILTIN_THEMES = [
    { id: 'inferno', name: 'Inferno Red', accent: '#ff0000', dark: '#050000' },
    { id: 'ember', name: 'Ember Orange', accent: '#ff7a1a', dark: '#060300' },
    { id: 'toxic', name: 'Toxic Green', accent: '#2bff88', dark: '#020604' },
    { id: 'cyber', name: 'Cyber Blue', accent: '#22b8ff', dark: '#02060a' },
    { id: 'violet', name: 'Royal Violet', accent: '#b56bff', dark: '#070310' },
    { id: 'rose', name: 'Neon Rose', accent: '#ff4fa3', dark: '#080207' }
];

// Mischwerte fuer die dunklen Flaechen (0 = Hintergrund, 1 = Akzentfarbe)
const THEME_TOKENS = {
    '--t-050000': 0,
    '--t-0a0000': 0.02,
    '--t-0d0000': 0.032,
    '--t-110000': 0.048,
    '--t-120000': 0.052,
    '--t-140000': 0.06,
    '--t-150000': 0.064,
    '--t-1a0000': 0.084,
    '--t-1c0000': 0.092,
    '--t-200': 0.116,
    '--t-240000': 0.124,
    '--t-250000': 0.128,
    '--t-2a0000': 0.148,
    '--t-300': 0.184,
    '--t-3a0000': 0.212,
    '--t-400000': 0.236,
    '--t-400': 0.252,
    '--t-4a0000': 0.276,
    '--t-500': 0.32,
    '--t-6a0000': 0.404,
    '--t-7a0000': 0.468,
    '--t-800000': 0.492,
    '--t-800': 0.524
};

let customThemes = [];
let activeThemeId = 'inferno';
let editingThemeId = null;
let themePreviewDirty = false;
let liveAccent = { r: 255, g: 0, b: 0 };

function isHexColor(value) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function normalizeHex(value, fallback) {
    return isHexColor(value) ? value.trim().toLowerCase() : fallback;
}

function hexToRgb(hex) {
    const clean = normalizeHex(hex, '#ff0000').slice(1);
    return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16)
    };
}

function mixRgb(a, b, t) {
    return {
        r: Math.round(a.r + (b.r - a.r) * t),
        g: Math.round(a.g + (b.g - a.g) * t),
        b: Math.round(a.b + (b.b - a.b) * t)
    };
}

function rgbToHex(c) {
    const part = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + part(c.r) + part(c.g) + part(c.b);
}

function allThemes() {
    return BUILTIN_THEMES.concat(customThemes);
}

function findTheme(id) {
    return allThemes().find(theme => theme.id === id) || null;
}

function uniqueThemeName(name, ignoreId) {
    const base = (name || 'My Theme').trim().slice(0, 28) || 'My Theme';
    const used = new Set(allThemes()
        .filter(theme => theme.id !== ignoreId)
        .map(theme => theme.name.toLowerCase()));
    if (!used.has(base.toLowerCase())) return base;
    let n = 2;
    while (true) {
        const suffix = ' ' + n;
        const candidate = base.slice(0, 28 - suffix.length) + suffix;
        if (!used.has(candidate.toLowerCase())) return candidate;
        n++;
    }
}

function applyThemeValues(accentValue, darkValue) {
    const accent = hexToRgb(normalizeHex(accentValue, '#ff0000'));
    const dark = hexToRgb(normalizeHex(darkValue, '#050000'));
    const rootStyle = document.documentElement.style;
    const mix = t => rgbToHex(mixRgb(dark, accent, t));

    rootStyle.setProperty('--red', rgbToHex(accent));
    rootStyle.setProperty('--red-rgb', accent.r + ', ' + accent.g + ', ' + accent.b);
    rootStyle.setProperty('--dark', rgbToHex(dark));
    rootStyle.setProperty('--dark-rgb', dark.r + ', ' + dark.g + ', ' + dark.b);
    rootStyle.setProperty('--dark-red', mix(0.492));
    rootStyle.setProperty('--glow', '0 0 20px rgba(' + accent.r + ', ' + accent.g + ', ' + accent.b + ', 0.6)');
    Object.keys(THEME_TOKENS).forEach(token => {
        rootStyle.setProperty(token, mix(THEME_TOKENS[token]));
    });

    const light = mixRgb(accent, { r: 255, g: 255, b: 255 }, 0.416);
    const light2 = mixRgb(accent, { r: 255, g: 255, b: 255 }, 0.267);
    rootStyle.setProperty('--t-light-accent', rgbToHex(light));
    rootStyle.setProperty('--t-light-accent-2', rgbToHex(light2));
    rootStyle.setProperty('--red-light-rgb', light2.r + ', ' + light2.g + ', ' + light2.b);
    if (document.body) document.body.style.backgroundColor = rgbToHex(dark);

    liveAccent = { ...accent };
    if (typeof currentColor !== 'undefined' && currentColor && typeof currentColor === 'object') {
        currentColor = { ...accent };
    }
}

function applyActiveTheme() {
    const theme = findTheme(activeThemeId) || BUILTIN_THEMES[0];
    applyThemeValues(theme.accent, theme.dark);
}

function updateThemePreview() {
    const nameEl = document.getElementById('theme-preview-name');
    const nameInput = document.getElementById('theme-name-input');
    if (nameEl) nameEl.textContent = ((nameInput && nameInput.value) || '').trim() || t('theme.my');
}

function renderThemeList() {
    const box = document.getElementById('theme-list');
    if (!box) return;
    box.innerHTML = '';
    allThemes().forEach(theme => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'theme-card' + (theme.id === activeThemeId ? ' active' : '');
        card.onclick = () => selectTheme(theme.id);

        const swatch = document.createElement('span');
        swatch.className = 'theme-swatch';
        swatch.style.background = 'linear-gradient(135deg, ' + theme.accent + ' 0 50%, ' + theme.dark + ' 50% 100%)';

        const label = document.createElement('span');
        label.textContent = theme.name;

        card.appendChild(swatch);
        card.appendChild(label);

        if (!BUILTIN_THEMES.some(item => item.id === theme.id)) {
            const tag = document.createElement('span');
            tag.className = 'theme-tag';
            tag.textContent = t('theme.custom');
            card.appendChild(tag);
        }
        box.appendChild(card);
    });
}

function loadThemeEditor(theme) {
    const nameInput = document.getElementById('theme-name-input');
    const accentInput = document.getElementById('theme-accent-input');
    const darkInput = document.getElementById('theme-dark-input');
    const saveBtn = document.getElementById('theme-save-btn');
    const deleteBtn = document.getElementById('theme-delete-btn');
    if (!nameInput || !accentInput || !darkInput) return;

    const isCustom = customThemes.some(item => item.id === theme.id);
    editingThemeId = isCustom ? theme.id : null;
    nameInput.value = theme.name;
    accentInput.value = normalizeHex(theme.accent, '#ff0000');
    darkInput.value = normalizeHex(theme.dark, '#050000');
    if (saveBtn) saveBtn.textContent = isCustom ? t('theme.save_changes') : t('settings.save_new_theme');
    if (deleteBtn) deleteBtn.style.display = isCustom ? 'inline-block' : 'none';
    themePreviewDirty = false;
    updateThemePreview();
}

async function persistThemeSettings() {
    try {
        await callApi('save_theme', activeThemeId, customThemes);
    } catch (e) { /* Einstellungen werden beim naechsten Mal wieder geladen */ }
}

function selectTheme(id) {
    const theme = findTheme(id);
    if (!theme) return;
    activeThemeId = theme.id;
    themePreviewDirty = false;
    applyThemeValues(theme.accent, theme.dark);
    loadThemeEditor(theme);
    renderThemeList();
    persistThemeSettings();
}

function newThemeEditor() {
    const base = findTheme(activeThemeId) || BUILTIN_THEMES[0];
    const nameInput = document.getElementById('theme-name-input');
    const accentInput = document.getElementById('theme-accent-input');
    const darkInput = document.getElementById('theme-dark-input');
    const saveBtn = document.getElementById('theme-save-btn');
    const deleteBtn = document.getElementById('theme-delete-btn');
    if (!nameInput || !accentInput || !darkInput) return;

    editingThemeId = null;
    themePreviewDirty = false;
    nameInput.value = uniqueThemeName(t('theme.my'), null);
    accentInput.value = base.accent;
    darkInput.value = base.dark;
    if (saveBtn) saveBtn.textContent = t('theme.create');
    if (deleteBtn) deleteBtn.style.display = 'none';
    updateThemePreview();
}

function onThemeEditorInput() {
    const accentInput = document.getElementById('theme-accent-input');
    const darkInput = document.getElementById('theme-dark-input');
    if (!accentInput || !darkInput) return;
    themePreviewDirty = true;
    applyThemeValues(accentInput.value, darkInput.value);
    updateThemePreview();
}

async function saveThemeEditor() {
    const nameInput = document.getElementById('theme-name-input');
    const accentInput = document.getElementById('theme-accent-input');
    const darkInput = document.getElementById('theme-dark-input');
    if (!nameInput || !accentInput || !darkInput) return;

    const accent = normalizeHex(accentInput.value, '#ff0000');
    const dark = normalizeHex(darkInput.value, '#050000');
    const rawName = (nameInput.value || '').trim() || t('theme.my');
    let target = editingThemeId ? customThemes.find(item => item.id === editingThemeId) : null;

    if (target) {
        target.name = uniqueThemeName(rawName, target.id);
        target.accent = accent;
        target.dark = dark;
        activeThemeId = target.id;
    } else {
        const id = 'custom-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        target = { id: id, name: uniqueThemeName(rawName, null), accent: accent, dark: dark };
        customThemes.push(target);
        activeThemeId = id;
        editingThemeId = id;
    }

    themePreviewDirty = false;
    applyThemeValues(target.accent, target.dark);
    loadThemeEditor(target);
    renderThemeList();
    await persistThemeSettings();
}

async function deleteEditingTheme() {
    if (!editingThemeId) return;
    const theme = customThemes.find(item => item.id === editingThemeId);
    if (!theme) return;
    if (!confirm(t('theme.delete_confirm', { name: theme.name }))) return;

    customThemes = customThemes.filter(item => item.id !== editingThemeId);
    editingThemeId = null;
    if (activeThemeId === theme.id) activeThemeId = BUILTIN_THEMES[0].id;
    themePreviewDirty = false;
    const next = findTheme(activeThemeId) || BUILTIN_THEMES[0];
    applyThemeValues(next.accent, next.dark);
    loadThemeEditor(next);
    renderThemeList();
    await persistThemeSettings();
}

function cancelThemePreview() {
    if (!themePreviewDirty) return;
    themePreviewDirty = false;
    const theme = findTheme(activeThemeId) || BUILTIN_THEMES[0];
    applyThemeValues(theme.accent, theme.dark);
}

function refreshThemeSettings() {
    if (themePreviewDirty) cancelThemePreview();
    if (!findTheme(activeThemeId)) activeThemeId = BUILTIN_THEMES[0].id;
    const theme = findTheme(activeThemeId);
    loadThemeEditor(theme);
    renderThemeList();
}

async function initThemes() {
    let cfg = null;
    try { cfg = await callApi('load_config'); } catch (e) { cfg = null; }
    if (cfg && typeof cfg === 'object') {
        if (Array.isArray(cfg.custom_themes)) {
            customThemes = cfg.custom_themes
                .filter(item => item && typeof item === 'object' && typeof item.id === 'string' && item.id && typeof item.name === 'string')
                .map(item => ({
                    id: String(item.id).slice(0, 64),
                    name: String(item.name).trim().slice(0, 28) || 'My Theme',
                    accent: normalizeHex(item.accent, '#ff0000'),
                    dark: normalizeHex(item.dark, '#050000')
                }))
                .filter(item => !BUILTIN_THEMES.some(builtin => builtin.id === item.id));
        }
        if (typeof cfg.theme_id === 'string') activeThemeId = cfg.theme_id;
    }
    if (!findTheme(activeThemeId)) activeThemeId = BUILTIN_THEMES[0].id;
    applyActiveTheme();
    refreshThemeSettings();
}

window.InfernoTheme = {
    accentRgb: () => ({ ...liveAccent }),
    apply: () => applyActiveTheme(),
    refreshSettings: () => refreshThemeSettings(),
    cancelPreview: () => cancelThemePreview(),
    getActiveId: () => activeThemeId
};

window.addEventListener('language-changed', () => {
    if (findTheme(activeThemeId)) refreshThemeSettings();
});

window.addEventListener('pywebviewready', () => { initThemes(); });
