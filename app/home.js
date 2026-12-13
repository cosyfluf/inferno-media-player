// --- HOME VIEW: Genres, Playlists, Web Radio ---

let homeLibraryRoot = '';
let browseTracks = [];

function homeNormPath(p) { return String(p || '').replace(/\\/g, '/'); }

// Genre = oberster Ordner unter dem Bibliotheks-Ordner
function homeGenreOf(path) {
    const p = homeNormPath(path);
    const root = homeNormPath(homeLibraryRoot).replace(/\/+$/, '');
    let rel = p;
    if (root && p.toLowerCase().indexOf(root.toLowerCase() + '/') === 0) rel = p.slice(root.length + 1);
    const parts = rel.split('/').filter(Boolean);
    return parts.length > 1 ? parts[0] : 'Unsorted';
}

function homeGenres() {
    const map = new Map();
    playlist.forEach(t => {
        const name = homeGenreOf(t.path);
        if (!map.has(name)) map.set(name, { name: name, count: 0, cover: '', tracks: [] });
        const entry = map.get(name);
        entry.count++;
        entry.tracks.push(t);
        if (!entry.cover && t.cover) entry.cover = t.cover;
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function homeTile(img, title, sub, onClick) {
    const el = document.createElement('div');
    el.className = 'tile';

    const im = document.createElement('img');
    im.className = 'tile-img';
    im.loading = 'lazy';
    im.src = img || 'alt.png';
    im.onerror = function () { this.onerror = null; this.src = 'alt.png'; };

    const t = document.createElement('div');
    t.className = 'tile-title';
    t.textContent = title;
    t.title = title;

    const s = document.createElement('div');
    s.className = 'tile-sub';
    s.textContent = sub || '';

    el.appendChild(im);
    el.appendChild(t);
    el.appendChild(s);
    if (onClick) el.addEventListener('click', onClick);
    return el;
}

function homeEmpty(box, text) {
    const el = document.createElement('div');
    el.className = 'browse-empty';
    el.textContent = text;
    box.appendChild(el);
}

function renderHome() {
    const genreBox = document.getElementById('home-genres');
    const favBox = document.getElementById('home-playlists');
    const radioBox = document.getElementById('home-radio');
    if (!genreBox) return;

    const genres = homeGenres();
    const sub = document.getElementById('home-sub');
    if (sub) sub.textContent = playlist.length + ' songs in ' + genres.length + ' genres';

    genreBox.innerHTML = '';
    if (genres.length === 0) homeEmpty(genreBox, 'No songs found. Choose a folder in the menu.');
    genres.forEach(g => {
        genreBox.appendChild(homeTile(g.cover, g.name, g.count + ' songs',
            () => openBrowse(g.name, g.tracks, 'Genre')));
    });

    favBox.innerHTML = '';
    const list = (typeof favourites !== 'undefined' && favourites) ? favourites : [];
    if (list.length === 0) homeEmpty(favBox, 'No playlist yet. Create one with "+ New".');
    list.forEach(fav => {
        favBox.appendChild(homeTile(fav.image, fav.name, fav.tracks.length + ' songs',
            () => openFavouriteInHome(fav.id)));
    });

    radioBox.innerHTML = '';
    const stations = (typeof radioList !== 'undefined' && radioList) ? radioList : [];
    if (stations.length === 0) homeEmpty(radioBox, 'No station found. Add one with "+ Station".');
    stations.forEach(r => {
        const img = r.image || 'alt.png';
        radioBox.appendChild(homeTile(img, r.name, r.genre || 'Internet Radio', () => {
            homeActiveTracks = [];
            playRadio(r.url, r.name);
            closeHome();
        }));
    });
}

async function openFavouriteInHome(id) {
    const list = (typeof favourites !== 'undefined' && favourites) ? favourites : [];
    const fav = list.find(f => f.id === id);
    if (!fav) return;

    const tracks = [];
    for (const path of fav.tracks) {
        const meta = await callApi('get_metadata', path, false);
        if (meta) {
            tracks.push({
                name: meta.title, artist: meta.artist, path: path,
                cover: meta.cover, duration: meta.duration
            });
        }
    }
    openBrowse(fav.name, tracks, 'Playlist');
}

// --- BROWSE LIST ---

function openBrowse(title, tracks, kind) {
    browseTracks = tracks || [];
    homeActiveTracks = browseTracks.slice();

    document.getElementById('browse-title').textContent = title;
    document.getElementById('browse-sub').textContent = browseTracks.length + ' songs' + (kind ? ' | ' + kind : '');
    renderBrowseList();

    document.getElementById('home-view').classList.remove('open');
    document.getElementById('browse-view').classList.add('open');
}

function renderBrowseList() {
    const box = document.getElementById('browse-list');
    box.innerHTML = '';
    if (browseTracks.length === 0) {
        homeEmpty(box, 'This list is empty.');
        return;
    }
    browseTracks.forEach((track, i) => box.appendChild(browseRow(track, i)));
}

function browseRow(track, i) {
    return makeRow(track, i + 1, () => playFromBrowse(i));
}

function makeRow(track, label, onClick) {
    const row = document.createElement('div');
    row.className = 'browse-row';

    const idx = document.createElement('div');
    idx.className = 'browse-idx';
    idx.textContent = label;

    const im = document.createElement('img');
    im.loading = 'lazy';
    im.src = track.cover || 'alt.png';
    im.onerror = function () { this.onerror = null; this.src = 'alt.png'; };

    const text = document.createElement('div');
    text.className = 'browse-text';

    const name = document.createElement('div');
    name.className = 'browse-name';
    name.textContent = track.name || track.filename || 'Unknown';

    const artist = document.createElement('div');
    artist.className = 'browse-sub';
    artist.textContent = track.artist || 'Unknown Artist';

    text.appendChild(name);
    text.appendChild(artist);

    const dur = document.createElement('div');
    dur.className = 'browse-dur';
    dur.textContent = track.duration ? fmt(track.duration) : '';

    row.appendChild(idx);
    row.appendChild(im);
    row.appendChild(text);
    row.appendChild(dur);
    row.addEventListener('click', onClick);
    return row;
}

function playFromBrowse(i) {
    const track = browseTracks[i];
    if (!track) return;

    closeBrowse();
    closeHome();

    const globalIdx = playlist.findIndex(t => homeNormPath(t.path) === homeNormPath(track.path));
    if (globalIdx >= 0) selectTrack(globalIdx);
    else playTrackByPath(track.path);
}

function playAllBrowse() {
    if (browseTracks.length > 0) playFromBrowse(0);
}

function openAllSongs() {
    openBrowse('All songs', playlist, 'Library');
}

// --- VIEW SWITCHING ---

function setSidebarCollapsed(hidden) {
    const sidebar = document.getElementById('sidebar');
    const arrow = document.getElementById('sidebar-toggle');
    if (sidebar) sidebar.classList.toggle('hidden', hidden);
    if (arrow) arrow.classList.toggle('collapsed', hidden);
}

// Start mit eingeklappter Seitenleiste. Danach entscheidet nur noch der Nutzer.
setSidebarCollapsed(true);

function openHome() {
    renderHome();
    document.getElementById('browse-view').classList.remove('open');
    document.getElementById('home-view').classList.add('open');
}

function closeHome() {
    document.getElementById('home-view').classList.remove('open');
}

// Zurueck zum grossen Player
function showPlayerView() {
    document.getElementById('home-view').classList.remove('open');
    document.getElementById('browse-view').classList.remove('open');
}

// --- SUCHE auf HOME: Songs, Artists, Alben ---

let searchSongs = [];

function onHomeSearch(value) {
    const q = (value || '').trim().toLowerCase();
    const sections = document.getElementById('home-sections');
    const results = document.getElementById('home-results');
    if (!sections || !results) return;

    if (!q) {
        sections.style.display = '';
        results.style.display = 'none';
        searchSongs = [];
        return;
    }

    sections.style.display = 'none';
    results.style.display = 'block';

    // Songs
    searchSongs = playlist.filter(t =>
        (t.name || '').toLowerCase().indexOf(q) >= 0 ||
        (t.artist || '').toLowerCase().indexOf(q) >= 0 ||
        (t.album || '').toLowerCase().indexOf(q) >= 0);

    const shown = searchSongs.slice(0, 100);
    const songsBox = document.getElementById('res-songs');
    songsBox.innerHTML = '';
    if (shown.length === 0) homeEmpty(songsBox, 'No songs found.');
    shown.forEach((t, i) => songsBox.appendChild(makeRow(t, i + 1, () => playSearchSong(i))));
    document.getElementById('res-songs-meta').textContent = searchSongs.length > shown.length
        ? shown.length + ' of ' + searchSongs.length
        : String(searchSongs.length);

    // Artists
    const artists = new Map();
    playlist.forEach(t => {
        const name = (t.artist || '').trim();
        if (!name || name.toLowerCase() === 'unknown artist') return;
        if (name.toLowerCase().indexOf(q) < 0) return;
        if (!artists.has(name)) artists.set(name, { tracks: [], cover: '' });
        const entry = artists.get(name);
        entry.tracks.push(t);
        if (!entry.cover && t.cover) entry.cover = t.cover;
    });
    const artistBox = document.getElementById('res-artists');
    artistBox.innerHTML = '';
    if (artists.size === 0) homeEmpty(artistBox, 'No artist found.');
    artists.forEach((entry, name) => {
        artistBox.appendChild(homeTile(entry.cover, name, entry.tracks.length + ' songs',
            () => openBrowse(name, entry.tracks, 'Artist')));
    });
    document.getElementById('res-artists-meta').textContent = String(artists.size);

    // Alben
    const albums = new Map();
    playlist.forEach(t => {
        const name = (t.album || '').trim();
        if (!name || name.toLowerCase() === 'unknown album') return;
        if (name.toLowerCase().indexOf(q) < 0) return;
        const key = name.toLowerCase();
        if (!albums.has(key)) albums.set(key, { name: name, artist: t.artist, tracks: [], cover: '' });
        const entry = albums.get(key);
        entry.tracks.push(t);
        if (!entry.cover && t.cover) entry.cover = t.cover;
    });
    const albumBox = document.getElementById('res-albums');
    albumBox.innerHTML = '';
    if (albums.size === 0) homeEmpty(albumBox, 'No album found.');
    albums.forEach(entry => {
        albumBox.appendChild(homeTile(entry.cover, entry.name,
            (entry.artist || 'Various') + ' | ' + entry.tracks.length + ' songs',
            () => openBrowse(entry.name, entry.tracks, 'Album')));
    });
    document.getElementById('res-albums-meta').textContent = String(albums.size);
}

function playSearchSong(i) {
    const track = searchSongs[i];
    if (!track) return;
    homeActiveTracks = searchSongs.slice();
    showPlayerView();
    const globalIdx = playlist.findIndex(t => homeNormPath(t.path) === homeNormPath(track.path));
    if (globalIdx >= 0) selectTrack(globalIdx);
    else playTrackByPath(track.path);
}

function closeBrowse() {
    document.getElementById('browse-view').classList.remove('open');
    if (!document.getElementById('home-view').classList.contains('open')) openHome();
}

window.addEventListener('pywebviewready', async () => {
    const cfg = await callApi('get_config');
    if (cfg && cfg.default_path) homeLibraryRoot = cfg.default_path;

    const input = document.getElementById('home-search-input');
    if (input) input.addEventListener('input', (e) => onHomeSearch(e.target.value));

    openHome();
});

// Neu geladene Bibliothek sofort in der Startansicht zeigen
window.addEventListener('library-updated', () => {
    const home = document.getElementById('home-view');
    if (home && home.classList.contains('open')) renderHome();
});

document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('browse-view').classList.contains('open')) closeBrowse();
    else if (document.getElementById('home-view').classList.contains('open')) closeHome();
});

// --- MINI PLAYER: Leiste unten in Home und Liste ---

function miniSeek(event) {
    if (typeof current === 'undefined' || !current || !isFinite(current.duration) || !current.duration) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const pct = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    current.currentTime = pct * current.duration;
    miniSync();
}

function miniSync() {
    const bar = document.getElementById('mini-player');
    if (!bar) return;

    const overlayOpen = document.getElementById('home-view').classList.contains('open') ||
                        document.getElementById('browse-view').classList.contains('open');
    const show = overlayOpen && typeof currentMetadata !== 'undefined' && !!currentMetadata;

    if (bar.classList.contains('visible') !== show) {
        bar.classList.toggle('visible', show);
        document.body.classList.toggle('mini-active', show);
    }
    if (!show) return;

    const coverSrc = document.getElementById('cover').getAttribute('src');
    const miniCover = document.getElementById('mini-cover');
    if (coverSrc && miniCover.getAttribute('src') !== coverSrc) miniCover.setAttribute('src', coverSrc);

    document.getElementById('mini-title').textContent = document.getElementById('title').innerText || 'Unknown';
    document.getElementById('mini-artist').textContent = document.getElementById('details').innerText || '';
    document.getElementById('mini-time').textContent =
        document.getElementById('t-cur').innerText + ' / ' + document.getElementById('t-dur').innerText;
    document.getElementById('mini-fill').style.width = document.getElementById('progress-fill').style.width || '0%';

    const paused = !current || current.paused;
    document.getElementById('mini-play-icon').setAttribute('d', paused ? "M8 5v14l11-7z" : "M6 19h4V5H6v14zm8-14v14h4V5h-4z");

    const liked = document.getElementById('like-btn').classList.contains('liked');
    document.getElementById('mini-like').classList.toggle('liked', liked);
}

setInterval(miniSync, 400);

// --- ALBUM DATEN AUTOMATISCH ERGAENZEN ---

let tagPollTimer = null;

function openTagsModal() {
    document.getElementById('tags-modal').style.display = 'block';
    startTagScan();
}

function closeTagsModal() {
    document.getElementById('tags-modal').style.display = 'none';
    if (tagPollTimer) {
        clearInterval(tagPollTimer);
        tagPollTimer = null;
    }
}

async function startTagScan() {
    const status = document.getElementById('tags-status');
    const list = document.getElementById('tags-list');
    const applyBtn = document.getElementById('tags-apply-btn');
    const scanBtn = document.getElementById('tags-scan-btn');

    status.textContent = 'Searching iTunes...';
    list.innerHTML = '';
    applyBtn.style.display = 'none';
    scanBtn.disabled = true;

    await callApi('start_tag_preview');
    if (tagPollTimer) clearInterval(tagPollTimer);
    tagPollTimer = setInterval(async () => {
        const data = await callApi('get_tag_preview');
        if (!data) return;

        if (data.state === 'running') {
            status.textContent = 'Searching iTunes... ' + data.done + ' / ' + data.total + ' folders';
            return;
        }

        clearInterval(tagPollTimer);
        tagPollTimer = null;
        scanBtn.disabled = false;

        if (data.state === 'error') {
            status.textContent = 'Error: ' + (data.error || 'unknown');
            return;
        }
        renderTagSummary(data.summary || []);
    }, 800);
}

function renderTagSummary(summary) {
    const status = document.getElementById('tags-status');
    const list = document.getElementById('tags-list');
    const applyBtn = document.getElementById('tags-apply-btn');

    list.innerHTML = '';
    const found = summary.filter(item => item.found);

    if (summary.length === 0) {
        status.textContent = 'All albums are complete. Nothing to add.';
        applyBtn.style.display = 'none';
        return;
    }

    status.textContent = found.length + ' of ' + summary.length + ' folders found on iTunes.';

    summary.forEach(item => {
        const row = document.createElement('div');
        row.className = 'tags-row' + (item.found ? '' : ' muted');

        const img = document.createElement('img');
        img.loading = 'lazy';
        img.src = (item.found && item.cover) ? item.cover : 'alt.png';
        img.onerror = function () { this.onerror = null; this.src = 'alt.png'; };

        const text = document.createElement('div');
        text.className = 'tags-text';

        const name = document.createElement('div');
        name.className = 'tags-name';
        name.textContent = item.found
            ? item.album + ' \u2014 ' + item.artist
            : item.folder + (item.mixed ? ' \u2014 skipped (mixed folder)' : ' \u2014 no match');

        const sub = document.createElement('div');
        sub.className = 'tags-sub';
        sub.textContent = item.found
            ? (item.year || 'no year') + ' | ' + item.count + ' files'
            : item.count + ' files';

        text.appendChild(name);
        text.appendChild(sub);
        row.appendChild(img);
        row.appendChild(text);
        list.appendChild(row);
    });

    applyBtn.style.display = found.length > 0 ? 'inline-block' : 'none';
}

async function applyTagFixes() {
    const status = document.getElementById('tags-status');
    const applyBtn = document.getElementById('tags-apply-btn');

    if (!confirm('Write the found album data into the music files?')) return;

    applyBtn.disabled = true;
    status.textContent = 'Writing tags...';

    const result = await callApi('apply_tag_preview');

    applyBtn.disabled = false;
    applyBtn.style.display = 'none';
    document.getElementById('tags-list').innerHTML = '';

    if (result) status.textContent = result.written + ' files updated, ' + result.failed + ' failed.';

    if (typeof refreshPlaylist === 'function') refreshPlaylist();
}
