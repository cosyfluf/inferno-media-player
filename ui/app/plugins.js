let _pluginCleanups = [];
let _lastPluginSnapshot = null;

function _snapshotVanillaDOM() {
    _lastPluginSnapshot = {
        controls: document.querySelector('.controls').innerHTML,
        headStyles: Array.from(document.querySelectorAll('style')).map(s => s.outerHTML),
    };
}

function _restoreVanillaDOM() {
    const controls = document.querySelector('.controls');
    if (controls && _lastPluginSnapshot) {
        controls.innerHTML = _lastPluginSnapshot.controls;
    }
    if (_lastPluginSnapshot) {
        const currentStyles = document.querySelectorAll('style');
        const currentStyleSet = new Set(Array.from(currentStyles).map(s => s.outerHTML));
        for (const oldStyle of _lastPluginSnapshot.headStyles) {
            if (!currentStyleSet.has(oldStyle)) {
                const existing = Array.from(currentStyles).find(s => s.outerHTML === oldStyle);
                if (!existing) {
                    const el = document.createElement('style');
                    el.textContent = oldStyle.replace('<style>', '').replace('</style>', '');
                    document.head.appendChild(el);
                }
            }
        }
    }
}

function runPluginCleanup() {
    _pluginCleanups.forEach(fn => {
        try { fn(); } catch(e) { console.error("Plugin cleanup error:", e); }
    });
    _pluginCleanups = [];
}

window.addEventListener('pywebviewready', async () => {
    _snapshotVanillaDOM();
    await _loadPlugins();
});

async function _loadPlugins() {
    try {
        const plugins = await callApi('get_plugins');
        if (!plugins || plugins.length === 0) {
            _restoreVanillaDOM();
            return;
        }
        plugins.forEach(plugin => {
            try {
                const wrapper = document.createElement('script');
                wrapper.setAttribute('data-plugin', plugin.name);
                wrapper.textContent = `
                    (function() {
                        try {
                            const _pluginExit = (function() {
                                ${plugin.code}
                                return function() {};
                            })();
                            if (typeof window.__pluginCleanups === 'undefined') window.__pluginCleanups = [];
                            window.__pluginCleanups.push(_pluginExit);
                            console.log("Loaded plugin: ${plugin.name}");
                        } catch(e) {
                            console.error("Error in plugin ${plugin.name}:", e);
                        }
                    })();
                `;
                document.body.appendChild(wrapper);
            } catch(e) {
                console.error("Failed to inject plugin: ${plugin.name}", e);
            }
        });
    } catch(e) {
        console.error("Could not load plugins", e);
    }
}

function reloadPlugins() {
    runPluginCleanup();
    if (window.InfernoPluginAPI && window.InfernoPluginAPI.events) {
        window.InfernoPluginAPI.events = { onPlay: [], onPause: [], onTrackChange: [] };
    }
    _restoreVanillaDOM();
    document.querySelectorAll('script[data-plugin]').forEach(s => s.remove());
    _loadPlugins();
}

async function renderPluginSettings() {
    const container = document.getElementById('plugins-list');
    if (!container) return;
    const plugins = await callApi('get_plugin_list');
    container.innerHTML = '';
    if (!plugins || plugins.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'desc-main';
        empty.textContent = (typeof t === 'function') ? t('settings.plugins_empty') : 'No plugins found.';
        container.appendChild(empty);
        return;
    }
    plugins.forEach(plugin => {
        const row = document.createElement('div');
        row.className = 'setting-block';
        const info = document.createElement('div');
        info.className = 'setting-info';
        const label = document.createElement('label');
        label.className = 'label-main';
        label.textContent = plugin.name;
        info.appendChild(label);
        const sw = document.createElement('label');
        sw.className = 'switch';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = plugin.enabled === true;
        input.onchange = () => togglePlugin(plugin.name, input.checked);
        const slider = document.createElement('span');
        slider.className = 'slider';
        sw.appendChild(input);
        sw.appendChild(slider);
        row.appendChild(info);
        row.appendChild(sw);
        container.appendChild(row);
    });
}

async function togglePlugin(name, enabled) {
    const ok = await callApi('set_plugin_enabled', name, enabled);
    if (!ok) {
        renderPluginSettings();
        return;
    }
    if (String(name).toLowerCase().endsWith('.js')) {
        reloadPlugins();
    }
}
