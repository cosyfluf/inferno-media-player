let filteredPlaylist = [];
let currentFavTracks = [];
let homeActiveTracks = []; // Songs aus Home/Genre-Ansicht: bestimmen "Next" und "Previous"
let sidebarTracks = []; // Songs, die gerade in der Seitenleiste stehen
let sidebarAlbumScope = null; // { title, kind, tracks } wenn nur das aktuelle Album oder die aktuelle Liste angezeigt wird
let currentSidebarTrackPath = null;
let focusModeActive = false;
let sidebarHiddenBeforeFocus = false;

function sidebarPathKey(path) { return String(path || '').replace(/\\/g, '/'); }

// Sortierung der Seitenleiste (wird im Browser gespeichert)
const SIDEBAR_SORT_KEY = 'inferno_sidebar_sort';
let sidebarSort = 'name';
try { sidebarSort = localStorage.getItem(SIDEBAR_SORT_KEY) || 'name'; } catch (e) {}

function sortSidebarTracks(tracks) {
    const list = (tracks || []).slice();
    const byName = (a, b) => String(a.name || a.filename || '').localeCompare(
        String(b.name || b.filename || ''), undefined, { sensitivity: 'base', numeric: true });
    const byText = (field) => (a, b) => String(a[field] || '').localeCompare(
        String(b[field] || ''), undefined, { sensitivity: 'base' }) || byName(a, b);
    if (sidebarSort === 'artist') return list.sort(byText('artist'));
    if (sidebarSort === 'album') return list.sort(byText('album'));
    if (sidebarSort === 'date_desc' || sidebarSort === 'date_asc') {
        const dir = sidebarSort === 'date_desc' ? -1 : 1;
        return list.sort((a, b) => ((Number(a.modified) || 0) - (Number(b.modified) || 0)) * dir || byName(a, b));
    }
    if (sidebarSort === 'duration_desc' || sidebarSort === 'duration_asc') {
        const dir = sidebarSort === 'duration_desc' ? -1 : 1;
        return list.sort((a, b) => ((Number(a.duration) || 0) - (Number(b.duration) || 0)) * dir || byName(a, b));
    }
    return list.sort(byName);
}

function setSidebarSort(value) {
    sidebarSort = value || 'name';
    try { localStorage.setItem(SIDEBAR_SORT_KEY, sidebarSort); } catch (e) {}
    rerenderSidebar();
}

function rerenderSidebar() {
    if (typeof isViewingFavourite !== 'undefined' && isViewingFavourite && typeof renderFavouriteTracks === 'function') {
        currentFavTracks = sortSidebarTracks(currentFavTracks);
        sidebarTracks = currentFavTracks;
        renderFavouriteTracks(currentFavTracks, currentFavId);
        return;
    }
    if (sidebarAlbumScope) {
        renderSidebarItems(sidebarAlbumScope.tracks, 'album');
        setSidebarAlbumLabel(sidebarAlbumScope.title, sidebarAlbumScope.kind);
    } else {
        renderSidebarItems(playlist, 'library');
    }
}

// Prueft, ob die Seitenleiste genau diese Liste zeigt (nur andere Reihenfolge).
function sidebarMatchesList(list) {
    if (!Array.isArray(list) || list.length === 0 || sidebarTracks.length !== list.length) return false;
    const keys = new Set(sidebarTracks.map(t => sidebarPathKey(t.path)));
    return list.every(t => keys.has(sidebarPathKey(t.path)));
}

function sidebarAttr(text) {
    return String(text || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function setSidebarAlbumLabel(title, kind) {
    const label = document.getElementById('sidebar-album-label');
    const head = document.getElementById('sidebar-scope-head');
    if (!label) return;
    if (title) {
        const kindName = t('kind.' + String(kind || 'Album').toLowerCase());
        label.textContent = String(kindName || kind || 'Album').toUpperCase() + ' \u00b7 ' + title;
        if (head) head.style.display = 'flex';
        else label.style.display = 'block';
    } else {
        label.textContent = '';
        if (head) head.style.display = 'none';
        else label.style.display = 'none';
    }
}

let loadingEtaTimer = null;

function formatLoadingEta(seconds) {
    if (seconds < 60) return Math.max(1, Math.round(seconds)) + ' s';
    return Math.round(seconds / 60) + ' min';
}

function updateLoadingEta(progress) {
    const el = document.getElementById('library-loading-eta');
    if (!el) return;
    if (!progress || !progress.running) {
        el.textContent = '';
        return;
    }
    const total = Number(progress.total) || 0;
    const remaining = Number(progress.remaining) || 0;
    if (total <= 0) {
        el.textContent = t('loader.eta_searching');
        return;
    }
    if (remaining <= 0) {
        el.textContent = t('loader.eta_finishing');
        return;
    }
    let text = t('loader.eta_remaining', { remaining: remaining, total: total });
    if (progress.eta !== null && progress.eta !== undefined) {
        text += ' \u00b7 ' + t('loader.eta_time', { time: formatLoadingEta(progress.eta) });
    }
    el.textContent = text;
}

async function pollLoadingEta() {
    const progress = await callApi('get_scan_progress');
    updateLoadingEta(progress);
}

function setPlaylistLoading(isLoading) {
    const loader = document.getElementById('playlist-loader');
    const overlay = document.getElementById('library-loading');
    const eta = document.getElementById('library-loading-eta');
    if (loader) loader.style.display = 'none';
    if (overlay) overlay.classList.toggle('show', !!isLoading);
    if (isLoading) {
        if (eta) eta.textContent = '';
        pollLoadingEta();
        if (!loadingEtaTimer) loadingEtaTimer = setInterval(pollLoadingEta, 500);
    } else {
        if (loadingEtaTimer) {
            clearInterval(loadingEtaTimer);
            loadingEtaTimer = null;
        }
        if (eta) eta.textContent = '';
    }
}

function getActivePlaylist() {
    if (typeof isViewingFavourite !== 'undefined' && isViewingFavourite) return currentFavTracks;
    if (homeActiveTracks.length > 0) {
        return sidebarMatchesList(homeActiveTracks) ? sidebarTracks : homeActiveTracks;
    }
    if (filteredPlaylist.length > 0) return filteredPlaylist;
    if (sidebarTracks.length > 0) return sidebarTracks;
    return playlist;
}

function refreshPlaylist(options) {
    const silent = options === true || (options && options.silent);
    if (!silent) setPlaylistLoading(true);
    return callApi('scan_folder').then(files => {
        if (Array.isArray(files)) {
            renderPlaylist(files);
            const searchInput = document.getElementById('search-input');
            if (searchInput && searchInput.value) applySearchFilter(searchInput.value);
        }
        if (!silent) setPlaylistLoading(false);
        return files;
    }).catch(() => {
        if (!silent) setPlaylistLoading(false);
    });
}

window.addEventListener('pywebviewready', async () => {
    const sortSelect = document.getElementById('sidebar-sort');
    if (sortSelect) sortSelect.value = sidebarSort;
    updateFocusModeButton();
    setPlaylistLoading(true);
    const files = await callApi('scan_folder');
    if (Array.isArray(files)) renderPlaylist(files);
    setPlaylistLoading(false);
});

function renderSidebarItems(tracks, mode) {
    sidebarTracks = sortSidebarTracks(tracks || []);
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.toggle('scope-active', mode === 'album');
    const container = document.getElementById('playlist');
    if (!container) return;
    const scrollTop = container.scrollTop;
    container.innerHTML = sidebarTracks.map((f, i) => {
        const coverSrc = f.cover && f.cover !== "" ? f.cover : 'alt.png';
        const escapedPath = String(f.path || '').replace(/\\/g, '\\\\');
        const dataPath = sidebarAttr(sidebarPathKey(f.path));
        const itemId = mode === 'album' ? `albumitem-${i}` : `item-${i}`;
        const click = mode === 'album' ? `selectSidebarAlbumTrack(${i})` : `selectTrackFromSidebar(${i})`;
        const ctx = mode === 'album' ? '' : ` oncontextmenu="showPlaylistContextMenu(event, ${i})"`;
        return `
        <div class="playlist-item" id="${itemId}" data-path="${dataPath}" onclick="${click}"${ctx}>
            <img class="pl-cover-mini" loading="lazy" src="${coverSrc}" onerror="this.src='alt.png'">
            <div class="pl-text-container">
                <div class="pl-title">${f.name || f.filename}</div>
                <div class="pl-artist">${f.artist || t('browse.unknown_artist')}</div>
            </div>
            <svg class="add-to-fav-btn" viewBox="0 0 24 24" onclick="showFavSelector(event, '${escapedPath}')">
                <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
            </svg>
        </div>
        `;
    }).join('');
    container.scrollTop = scrollTop;
    filteredPlaylist = [];
    const searchInput = document.getElementById('search-input');
    if (searchInput && searchInput.value) applySearchFilter(searchInput.value);
}

function renderPlaylist(files) {
    if (!Array.isArray(files)) return;
    playlist = files;
    if (sidebarAlbumScope) {
        refreshSidebarAlbumScope();
        homeActiveTracks = sidebarAlbumScope.tracks.slice();
        renderSidebarItems(sidebarAlbumScope.tracks, 'album');
        setSidebarAlbumLabel(sidebarAlbumScope.title, sidebarAlbumScope.kind);
    } else {
        renderSidebarItems(playlist, 'library');
        setSidebarAlbumLabel('');
    }
    renderNowAlbumPanel();
    window.dispatchEvent(new Event('library-updated'));
}

// --- RECHTE LISTE: Songs des aktuellen Albums ---

function nowAlbumScope() {
    if (typeof isViewingFavourite !== 'undefined' && isViewingFavourite) return null;
    if (!sidebarAlbumScope) return null;
    if (String(sidebarAlbumScope.kind || '').toLowerCase() !== 'album') return null;
    return sidebarAlbumScope;
}

function renderNowAlbumPanel() {
    const panel = document.getElementById('now-album-panel');
    const list = document.getElementById('now-album-list');
    const titleEl = document.getElementById('now-album-title');
    const subEl = document.getElementById('now-album-sub');
    if (!panel || !list) return;
    const scope = nowAlbumScope();
    if (!scope || !Array.isArray(scope.tracks) || scope.tracks.length === 0) {
        panel.classList.remove('show');
        list.innerHTML = '';
        return;
    }

    const activeKey = currentSidebarTrackPath ? sidebarPathKey(currentSidebarTrackPath) : '';
    if (titleEl) titleEl.textContent = scope.title || t('kind.album');
    if (subEl) {
        const artist = (scope.tracks[0] && scope.tracks[0].artist) ? scope.tracks[0].artist : '';
        subEl.textContent = (artist ? artist + ' | ' : '') + t('home.songs_count', { n: scope.tracks.length });
    }

    list.innerHTML = scope.tracks.map((tr, i) => {
        const cover = tr.cover && tr.cover !== '' ? tr.cover : 'alt.png';
        const active = activeKey && sidebarPathKey(tr.path) === activeKey;
        const dur = tr.duration ? fmt(tr.duration) : '';
        return `
        <div class="now-album-item${active ? ' active' : ''}" data-path="${sidebarAttr(sidebarPathKey(tr.path))}" onclick="selectNowAlbumTrack(${i})">
            <div class="now-album-thumb">
                <img src="${cover}" onerror="this.onerror=null;this.src='alt.png'" alt="">
                <span class="now-album-play"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>
            </div>
            <div class="now-album-text">
                <div class="now-album-name">${sidebarAttr(tr.name || tr.filename || '')}</div>
                <div class="now-album-artist">${sidebarAttr(tr.artist || t('browse.unknown_artist'))}</div>
            </div>
            <span class="now-album-dur">${dur}</span>
        </div>`;
    }).join('');
    panel.classList.add('show');
}

function updateNowAlbumPanelActive(path) {
    const key = sidebarPathKey(path);
    document.querySelectorAll('#now-album-list .now-album-item').forEach(el => {
        const active = el.dataset && el.dataset.path === key;
        el.classList.toggle('active', active);
        if (active) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
}

function selectNowAlbumTrack(i) {
    const scope = nowAlbumScope();
    if (!scope) return;
    const track = scope.tracks[i];
    if (!track) return;
    const globalIdx = playlist.findIndex(t => sidebarPathKey(t.path) === sidebarPathKey(track.path));
    if (globalIdx >= 0) {
        selectTrack(globalIdx);
    } else {
        playTrackByPath(track.path);
        markActiveSidebarTrack(track.path);
    }
}

// --- VOLLBILD: Seitenleiste und rechte Liste einklappen ---

function updateFocusModeButton() {
    const btn = document.getElementById('cover-fullscreen-btn');
    const icon = document.getElementById('cover-fullscreen-icon');
    if (btn) btn.title = focusModeActive ? t('player.exit_fullscreen') : t('player.fullscreen');
    if (icon) icon.setAttribute('d', focusModeActive
        ? 'M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z'
        : 'M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z');
}

function setFocusMode(active) {
    focusModeActive = !!active;
    const sidebar = document.getElementById('sidebar');
    const arrow = document.getElementById('sidebar-toggle');
    if (focusModeActive) {
        sidebarHiddenBeforeFocus = sidebar ? sidebar.classList.contains('hidden') : true;
        if (sidebar) sidebar.classList.add('hidden');
        if (arrow) arrow.classList.add('collapsed');
        document.body.classList.add('focus-mode');
    } else {
        document.body.classList.remove('focus-mode');
        if (!sidebarHiddenBeforeFocus) {
            if (sidebar) sidebar.classList.remove('hidden');
            if (arrow) arrow.classList.remove('collapsed');
        }
    }
    updateFocusModeButton();
}

function toggleFocusMode() {
    setFocusMode(!focusModeActive);
}

function refreshSidebarAlbumScope() {
    if (!sidebarAlbumScope) return;
    const byPath = new Map();
    playlist.forEach(t => byPath.set(sidebarPathKey(t.path), t));
    sidebarAlbumScope.tracks = (sidebarAlbumScope.tracks || [])
        .map(t => {
            const fresh = byPath.get(sidebarPathKey(t.path));
            if (!fresh) return t;
            // Cover der aktuellen Album-Ansicht behalten (z. B. eigenes Album-Cover).
            return Object.assign({}, fresh, { cover: t.cover || fresh.cover });
        });
}

function setSidebarAlbumScope(tracks, title, updateActive, kind) {
    if (!tracks || tracks.length === 0) return;
    sidebarAlbumScope = { title: title || '', kind: kind || 'Album', tracks: tracks.slice() };
    if (updateActive !== false) homeActiveTracks = sidebarAlbumScope.tracks.slice();
    renderSidebarItems(sidebarAlbumScope.tracks, 'album');
    setSidebarAlbumLabel(sidebarAlbumScope.title, sidebarAlbumScope.kind);
    renderNowAlbumPanel();
}

function clearSidebarAlbumScope() {
    sidebarAlbumScope = null;
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.remove('scope-active');
    setSidebarAlbumLabel('');
    renderNowAlbumPanel();
}

function sidebarContainsTrack(track) {
    if (!sidebarAlbumScope || !track) return false;
    const key = sidebarPathKey(track.path);
    return sidebarAlbumScope.tracks.some(t => sidebarPathKey(t.path) === key);
}

function scopeSidebarToTrackAlbum(track) {
    if (!track) return;
    const album = String(track.album || '').trim();
    const artist = String(track.artist || '').trim();
    if (!album || album.toLowerCase() === 'unknown album') {
        clearSidebarAlbumScope();
        renderSidebarItems(playlist, 'library');
        return;
    }
    const albumKey = album.toLowerCase();
    const artistKey = artist.toLowerCase();
    let matches = playlist.filter(t =>
        String(t.album || '').trim().toLowerCase() === albumKey &&
        String(t.artist || '').trim().toLowerCase() === artistKey);
    if (matches.length === 0) {
        matches = playlist.filter(t => String(t.album || '').trim().toLowerCase() === albumKey);
    }
    if (matches.length === 0) matches = [track];
    setSidebarAlbumScope(matches, album, true, 'Album');
}

function markActiveSidebarTrack(path) {
    currentSidebarTrackPath = path || null;
    const key = sidebarPathKey(path);
    document.querySelectorAll('.playlist-item').forEach(el => {
        const active = el.dataset && el.dataset.path === key;
        el.classList.toggle('active', active);
        if (active) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    updateNowAlbumPanelActive(path);
}

// Klick in der Seitenleiste
function selectTrackFromSidebar(i) {
    const track = sidebarTracks[i];
    if (!track) return;
    const globalIdx = playlist.findIndex(t => sidebarPathKey(t.path) === sidebarPathKey(track.path));
    if (globalIdx >= 0) {
        selectTrack(globalIdx);
    } else {
        playTrackByPath(track.path);
        markActiveSidebarTrack(track.path);
    }
}

function selectSidebarAlbumTrack(i) {
    const track = sidebarTracks[i];
    if (!track) return;
    const globalIdx = playlist.findIndex(t => sidebarPathKey(t.path) === sidebarPathKey(track.path));
    if (globalIdx >= 0) {
        selectTrack(globalIdx);
    } else {
        playTrackByPath(track.path);
        markActiveSidebarTrack(track.path);
    }
}

function applySearchFilter(term) {
    const t = term.toLowerCase().trim();
    filteredPlaylist = [];
    if (!t) {
        document.querySelectorAll('.playlist-item').forEach(item => item.style.display = "flex");
        return;
    }
    document.querySelectorAll('#playlist .playlist-item').forEach((item, i) => {
        const title = item.querySelector('.pl-title').innerText.toLowerCase();
        const artist = item.querySelector('.pl-artist').innerText.toLowerCase();
        const match = title.includes(t) || artist.includes(t);
        item.style.display = match ? "flex" : "none";
        if (match && sidebarTracks[i]) filteredPlaylist.push(sidebarTracks[i]);
    });
}

window.addEventListener('pywebviewready', () => {
    const volumeSlider = document.getElementById('volume-slider');
    if (volumeSlider) {
        // Lautstaerke laeuft ueber Master-Gain (app/audiofx.js)
        if (typeof setMasterVolume === 'function') setMasterVolume(volumeSlider.value);
        else {
            audio.volume = volumeSlider.value;
            video.volume = volumeSlider.value;
        }
    }

    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            applySearchFilter(e.target.value);
        });
    }
});

window.addEventListener('language-changed', () => {
    updateFocusModeButton();
    if (typeof isViewingFavourite !== 'undefined' && isViewingFavourite) return;
    if (!Array.isArray(playlist)) return;
    if (sidebarAlbumScope) {
        renderSidebarItems(sidebarAlbumScope.tracks, 'album');
        setSidebarAlbumLabel(sidebarAlbumScope.title, sidebarAlbumScope.kind);
    } else {
        renderSidebarItems(playlist, 'library');
    }
    renderNowAlbumPanel();
});

function showPlaylistContextMenu(event, index) {
    event.preventDefault();
    event.stopPropagation();
    const old = document.querySelector('.fav-selector');
    if (old) old.remove();

    const item = sidebarTracks[index] || playlist[index];
    if (!item) return;

    const menu = document.createElement('div');
    menu.className = 'fav-selector';
    menu.style.left = event.clientX + "px";
    menu.style.top = event.clientY + "px";

    const folderItem = document.createElement('div');
    folderItem.className = 'menu-item';
    folderItem.innerText = t('sidebar.show_in_folder');
    folderItem.onclick = (e) => {
        e.stopPropagation();
        showInFolder(item.path);
        menu.remove();
    };

    menu.appendChild(folderItem);
    document.body.appendChild(menu);

    setTimeout(() => {
        window.onclick = (e) => {
            if (e && e.target && menu.contains(e.target)) return;
            menu.remove();
            window.onclick = null;
        };
    }, 100);
}
