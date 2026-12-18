// --- EIGENE ALBEN: anlegen, Cover setzen, Songs per Download fuellen ---

let userAlbums = [];
let albumDraftCover = null;
let albumEditingId = null;
let albumDetailId = null;

function albumNormPath(p) { return String(p || '').replace(/\\/g, '/'); }

let albumsLoadPromise = null;

function loadUserAlbums() {
    if (!albumsLoadPromise) {
        albumsLoadPromise = (async () => {
            if (!window.pywebview || !window.pywebview.api) return;
            const list = await callApi('load_albums');
            userAlbums = Array.isArray(list) ? list : [];
        })();
    }
    return albumsLoadPromise;
}

async function saveUserAlbums() {
    if (!window.pywebview || !window.pywebview.api) return false;
    return await callApi('save_albums_list', userAlbums);
}

function findUserAlbum(id) {
    return userAlbums.find(a => a.id === id) || null;
}

// Songs eines eigenen Albums: Pfade aus albums.json, Daten aus der Bibliothek
function albumTracks(album) {
    if (!album) return [];
    const byPath = new Map();
    (typeof playlist !== 'undefined' ? playlist : []).forEach(t => byPath.set(albumNormPath(t.path), t));
    const out = [];
    const albumCover = album.cover || 'alt.png';
    (album.tracks || []).forEach(path => {
        const key = albumNormPath(path);
        const found = byPath.get(key);
        // Im Album tragen alle Songs das Cover dieses Albums.
        // Das eigene Cover der Datei bleibt in der Bibliothek erhalten.
        if (found) out.push(Object.assign({}, found, { cover: albumCover }));
        else out.push({
            name: key.split('/').pop(), artist: album.artist,
            cover: albumCover, path: path, duration: 0
        });
    });
    return out;
}

// --- ANLEGEN ---

function albumArtistNames() {
    if (typeof homeArtists === 'function') return homeArtists().map(a => a.name);
    return [];
}

function fillAlbumArtistList() {
    const list = document.getElementById('album-artist-list');
    if (!list) return;
    list.innerHTML = '';
    albumArtistNames().forEach(name => {
        const option = document.createElement('option');
        option.value = name;
        list.appendChild(option);
    });
}

function renderAlbumCoverPreview() {
    const box = document.getElementById('album-cover-preview');
    if (!box) return;
    if (albumDraftCover) {
        box.style.backgroundImage = 'url(' + albumDraftCover + ')';
        box.innerText = '';
    } else {
        box.style.backgroundImage = 'none';
        box.innerText = t('album.click_cover');
    }
}

async function chooseAlbumCover() {
    const data = await callApi('select_album_cover');
    if (!data) return;
    albumDraftCover = data;
    renderAlbumCoverPreview();
}

function openAlbumModal(albumId) {
    albumEditingId = albumId || null;
    const album = albumId ? findUserAlbum(albumId) : null;

    fillAlbumArtistList();
    document.getElementById('album-name-input').value = album ? album.name : '';
    document.getElementById('album-artist-input').value = album ? album.artist : '';
    albumDraftCover = album ? album.cover : null;
    renderAlbumCoverPreview();

    document.getElementById('album-modal-title').textContent = album ? t('album.edit') : t('album.new');
    document.getElementById('album-modal').style.display = 'block';
}

function closeAlbumModal() {
    document.getElementById('album-modal').style.display = 'none';
}

async function saveAlbumForm() {
    const name = (document.getElementById('album-name-input').value || '').trim();
    const artist = (document.getElementById('album-artist-input').value || '').trim() || 'Unknown Artist';
    if (!name) {
        alert(t('album.enter_name'));
        return;
    }

    let album = albumEditingId ? findUserAlbum(albumEditingId) : null;
    if (album) {
        album.name = name;
        album.artist = artist;
        if (albumDraftCover) album.cover = albumDraftCover;
    } else {
        album = {
            id: Date.now(),
            name: name,
            artist: artist,
            cover: albumDraftCover || 'alt.png',
            tracks: []
        };
        userAlbums.push(album);
    }

    await saveUserAlbums();
    closeAlbumModal();
    if (typeof renderHome === 'function') renderHome();
    openAlbumDetail(album.id);
}

// --- ANZEIGEN ---

function openAlbumDetail(albumId) {
    const album = findUserAlbum(albumId);
    if (!album) return;
    albumDetailId = albumId;

    const cover = document.getElementById('album-detail-cover');
    cover.src = album.cover || 'alt.png';
    cover.onerror = function () { this.onerror = null; this.src = 'alt.png'; };

    document.getElementById('album-detail-name').textContent = album.name;
    document.getElementById('album-detail-sub').textContent =
        t('album.sub', { artist: album.artist, n: albumTracks(album).length });

    const box = document.getElementById('album-detail-songs');
    box.innerHTML = '';
    const tracks = albumTracks(album);
    if (typeof setSidebarAlbumScope === 'function') {
        setSidebarAlbumScope(tracks, album.name, false);
    }
    if (tracks.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'browse-empty';
        empty.textContent = t('album.empty');
        box.appendChild(empty);
    } else {
        tracks.forEach((track, i) => box.appendChild(makeRow(track, i + 1, () => playAlbumTrack(albumId, i))));
    }

    document.getElementById('album-detail').style.display = 'block';
}

function closeAlbumDetail() {
    document.getElementById('album-detail').style.display = 'none';
    albumDetailId = null;
}

function playAlbumTrack(albumId, i) {
    const album = findUserAlbum(albumId);
    if (!album) return;
    const tracks = albumTracks(album);
    const track = tracks[i];
    if (!track) return;

    homeActiveTracks = tracks;
    if (typeof setSidebarAlbumScope === 'function') setSidebarAlbumScope(tracks, album.name);
    closeAlbumDetail();
    if (typeof showPlayerView === 'function') showPlayerView();
    if (typeof closeHome === 'function') closeHome();

    const globalIdx = playlist.findIndex(t => albumNormPath(t.path) === albumNormPath(track.path));
    if (globalIdx >= 0) {
        selectTrack(globalIdx);
    } else {
        playTrackByPath(track.path);
        if (typeof markActiveSidebarTrack === 'function') markActiveSidebarTrack(track.path);
    }
}

function addSongToAlbum() {
    if (!albumDetailId) return;
    const id = albumDetailId;
    closeAlbumDetail();
    if (typeof openDownloader === 'function') openDownloader(id);
}

async function deleteAlbum() {
    if (!albumDetailId) return;
    const album = findUserAlbum(albumDetailId);
    if (!album) return;
    if (!confirm(t('album.delete_confirm', { name: album.name }))) return;

    userAlbums = userAlbums.filter(a => a.id !== album.id);
    await saveUserAlbums();
    closeAlbumDetail();
    if (typeof renderHome === 'function') renderHome();
}

async function renameAlbum() {
    if (!albumDetailId) return;
    closeAlbumDetail();
    openAlbumModal(albumDetailId);
}

window.addEventListener('language-changed', () => {
    const modal = document.getElementById('album-modal');
    if (modal && modal.style.display === 'block') {
        document.getElementById('album-modal-title').textContent =
            albumEditingId ? t('album.edit') : t('album.new');
    }
    if (!albumDraftCover) renderAlbumCoverPreview();
    if (typeof renderHome === 'function') renderHome();
});

window.addEventListener('pywebviewready', async () => {
    await loadUserAlbums();
    if (document.getElementById('home-view') &&
        document.getElementById('home-view').classList.contains('open') &&
        typeof renderHome === 'function') {
        renderHome();
    }
});
