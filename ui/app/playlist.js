let filteredPlaylist = [];
let currentFavTracks = [];
let homeActiveTracks = []; // Songs aus Home/Genre-Ansicht: bestimmen "Next" und "Previous"
let sidebarTracks = []; // Songs, die gerade in der Seitenleiste stehen
let sidebarAlbumScope = null; // { title, kind, tracks } wenn nur das aktuelle Album oder die aktuelle Liste angezeigt wird

function sidebarPathKey(path) { return String(path || '').replace(/\\/g, '/'); }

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

function setPlaylistLoading(isLoading) {
    const loader = document.getElementById('playlist-loader');
    const overlay = document.getElementById('library-loading');
    const sidebar = document.getElementById('sidebar');
    if (isLoading) {
        if (loader) loader.style.display = 'block';
        if (overlay) overlay.classList.add('show');
        if (sidebar) sidebar.classList.add('loading-active');
    } else {
        if (loader) loader.style.display = 'none';
        if (overlay) overlay.classList.remove('show');
        if (sidebar) sidebar.classList.remove('loading-active');
    }
}

function getActivePlaylist() {
    if (typeof isViewingFavourite !== 'undefined' && isViewingFavourite) return currentFavTracks;
    if (homeActiveTracks.length > 0) return homeActiveTracks;
    if (filteredPlaylist.length > 0) return filteredPlaylist;
    return playlist;
}

function refreshPlaylist() {
    setPlaylistLoading(true);
    callApi('scan_folder').then(files => {
        if (Array.isArray(files)) {
            renderPlaylist(files);
            const searchInput = document.getElementById('search-input');
            if (searchInput && searchInput.value) applySearchFilter(searchInput.value);
        }
        setPlaylistLoading(false);
    });
}

window.addEventListener('pywebviewready', async () => {
    setPlaylistLoading(true);
    const files = await callApi('scan_folder');
    if (Array.isArray(files)) renderPlaylist(files);
    setPlaylistLoading(false);
});

function renderSidebarItems(tracks, mode) {
    sidebarTracks = tracks || [];
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.toggle('scope-active', mode === 'album');
    const container = document.getElementById('playlist');
    if (!container) return;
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
    window.dispatchEvent(new Event('library-updated'));
}

function refreshSidebarAlbumScope() {
    if (!sidebarAlbumScope) return;
    const byPath = new Map();
    playlist.forEach(t => byPath.set(sidebarPathKey(t.path), t));
    sidebarAlbumScope.tracks = (sidebarAlbumScope.tracks || [])
        .map(t => byPath.get(sidebarPathKey(t.path)) || t);
}

function setSidebarAlbumScope(tracks, title, updateActive, kind) {
    if (!tracks || tracks.length === 0) return;
    sidebarAlbumScope = { title: title || '', kind: kind || 'Album', tracks: tracks.slice() };
    if (updateActive !== false) homeActiveTracks = sidebarAlbumScope.tracks.slice();
    renderSidebarItems(sidebarAlbumScope.tracks, 'album');
    setSidebarAlbumLabel(sidebarAlbumScope.title, sidebarAlbumScope.kind);
}

function clearSidebarAlbumScope() {
    sidebarAlbumScope = null;
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.remove('scope-active');
    setSidebarAlbumLabel('');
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
    const key = sidebarPathKey(path);
    document.querySelectorAll('.playlist-item').forEach(el => {
        const active = el.dataset && el.dataset.path === key;
        el.classList.toggle('active', active);
        if (active) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
}

// Klick in der Seitenleiste
function selectTrackFromSidebar(i) {
    selectTrack(i);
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
    if (typeof isViewingFavourite !== 'undefined' && isViewingFavourite) return;
    if (!Array.isArray(playlist)) return;
    if (sidebarAlbumScope) {
        renderSidebarItems(sidebarAlbumScope.tracks, 'album');
        setSidebarAlbumLabel(sidebarAlbumScope.title, sidebarAlbumScope.kind);
    } else {
        renderSidebarItems(playlist, 'library');
    }
});

function showPlaylistContextMenu(event, index) {
    event.preventDefault();
    event.stopPropagation();
    const old = document.querySelector('.fav-selector');
    if (old) old.remove();

    const item = playlist[index];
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
