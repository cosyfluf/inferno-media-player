// --- HOME VIEW: Genres, Playlists, Web Radio ---

let homeLibraryRoot = '';
let browseTracks = [];
let browseTitle = '';
let browseKind = '';
let browseTitleKey = '';
let browseMode = 'tracks';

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
        if (t.cover && (!entry.cover || (t.has_cover && !entry.hasCover))) {
            entry.cover = t.cover;
            entry.hasCover = !!t.has_cover;
        }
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

// --- GRUPPEN (aus der Bibliothek gebaut, keine festen Kategorien) ---

// "Artist A, Artist B" gehoert zu Artist A. Gross/Klein zaehlt nicht.
function homeArtistName(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    const primary = text.split(',')[0].trim();
    return primary || text;
}

function homeArtists() {
    const map = new Map();
    playlist.forEach(t => {
        const name = homeArtistName(t.artist);
        if (!name || name.toLowerCase() === 'unknown artist') return;
        const key = name.toLowerCase();
        if (!map.has(key)) map.set(key, { name: name, tracks: [], cover: '', variants: new Map() });
        const entry = map.get(key);
        entry.tracks.push(t);
        entry.variants.set(name, (entry.variants.get(name) || 0) + 1);
        if (t.cover && (!entry.cover || (t.has_cover && !entry.hasCover))) {
            entry.cover = t.cover;
            entry.hasCover = !!t.has_cover;
        }
    });
    const list = Array.from(map.values());
    list.forEach(entry => {
        let bestName = entry.name;
        let bestCount = 0;
        entry.variants.forEach((count, variant) => {
            if (count > bestCount) {
                bestName = variant;
                bestCount = count;
            }
        });
        entry.name = bestName;
        delete entry.variants;
    });
    return list.sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
}

// Albumname + Haupt-Artist (vor dem Komma) ergeben den Schluessel.
// So landen Gastbeitraege im selben Album.
function homeAlbumKey(albumName, artistName) {
    const album = String(albumName || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const artist = homeArtistName(artistName).replace(/\s+/g, ' ').toLowerCase();
    return album + '|' + artist;
}

function homeAlbumDisplay(entry) {
    let bestName = entry.name;
    let bestNameCount = 0;
    entry.nameVariants.forEach((count, variant) => {
        if (count > bestNameCount) { bestName = variant; bestNameCount = count; }
    });
    entry.name = bestName;

    let bestArtist = entry.artist;
    let bestArtistCount = 0;
    entry.artistVariants.forEach((count, variant) => {
        if (count > bestArtistCount) { bestArtist = variant; bestArtistCount = count; }
    });
    entry.artist = entry.artistVariants.size > 0 ? bestArtist : '';
}

function homeAlbums() {
    const map = new Map();
    playlist.forEach(t => {
        const name = String(t.album || '').trim();
        if (!name || name.toLowerCase() === 'unknown album') return;
        const artist = homeArtistName(t.artist) || String(t.artist || '').trim();
        const key = homeAlbumKey(name, artist);
        if (!map.has(key)) map.set(key, { name: name, artist: artist, tracks: [], cover: '', nameVariants: new Map(), artistVariants: new Map() });
        const entry = map.get(key);
        entry.tracks.push(t);
        entry.nameVariants.set(name, (entry.nameVariants.get(name) || 0) + 1);
        if (artist) entry.artistVariants.set(artist, (entry.artistVariants.get(artist) || 0) + 1);
        if (t.cover && (!entry.cover || (t.has_cover && !entry.hasCover))) {
            entry.cover = t.cover;
            entry.hasCover = !!t.has_cover;
        }
    });

    // Selbst gebaute Alben dazu: Cover und Artist kommen vom Nutzer
    if (typeof userAlbums !== 'undefined' && userAlbums) {
        userAlbums.forEach(album => {
            const name = String(album.name || '').trim();
            if (!name) return;
            const artist = homeArtistName(album.artist) || String(album.artist || '').trim();
            const key = homeAlbumKey(name, artist);
            let entry = map.get(key);
            if (!entry) {
                entry = { name: name, artist: artist, tracks: [], cover: '', nameVariants: new Map(), artistVariants: new Map() };
                map.set(key, entry);
            }
            entry.userAlbumId = album.id;
            if (album.cover) entry.cover = album.cover;
            if (typeof albumTracks === 'function') {
                albumTracks(album).forEach(t => {
                    const same = entry.tracks.some(x => homeNormPath(x.path) === homeNormPath(t.path));
                    if (!same) entry.tracks.push(t);
                });
            }
        });
    }

    const list = Array.from(map.values());
    list.forEach(entry => {
        homeAlbumDisplay(entry);
        delete entry.nameVariants;
        delete entry.artistVariants;
    });
    return list.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) ||
        (a.artist || '').localeCompare(b.artist || '', undefined, { sensitivity: 'base' }));
}

// Album-Kachel: eigenes Album öffnet die Album-Ansicht, sonst die Liste
function openAlbumEntry(album) {
    if (album && album.userAlbumId && typeof openAlbumDetail === 'function') {
        openAlbumDetail(album.userAlbumId);
    } else {
        openBrowse(album.name, album.tracks, 'Album');
    }
}

const HOME_TILE_LIMIT = 30;

// Eine Sektion mit Kopfzeile. Wird nur gebaut, wenn es Inhalte gibt.
function makeBlock(title, metaText, gridClass, actionLabel, actionFn) {
    const section = document.createElement('section');
    section.className = 'home-block';

    const head = document.createElement('div');
    head.className = 'block-head';
    const h2 = document.createElement('h2');
    h2.textContent = title;
    head.appendChild(h2);
    if (metaText) {
        const meta = document.createElement('span');
        meta.className = 'block-meta';
        meta.textContent = metaText;
        head.appendChild(meta);
    }
    if (actionLabel && actionFn) {
        const btn = document.createElement('button');
        btn.className = 'block-all-btn';
        btn.textContent = actionLabel;
        btn.addEventListener('click', actionFn);
        head.appendChild(btn);
    }
    section.appendChild(head);

    const box = document.createElement('div');
    box.className = gridClass || '';
    section.appendChild(box);
    return { section: section, box: box };
}

function renderHome() {
    const box = document.getElementById('home-sections');
    if (!box || !Array.isArray(playlist)) return;
    box.innerHTML = '';

    const genres = homeGenres();
    const artists = homeArtists();
    const albums = homeAlbums();
    const favs = (typeof favourites !== 'undefined' && favourites) ? favourites : [];
    const stations = (typeof radioList !== 'undefined' && radioList) ? radioList : [];

    const sub = document.getElementById('home-sub');
    if (sub) sub.textContent = t('home.sub', { songs: playlist.length, artists: artists.length, albums: albums.length });

    let blocks = 0;

    const mixes = (typeof buildSuggestedPlaylists === 'function') ? buildSuggestedPlaylists() : [];
    if (mixes.length > 0) {
        const block = makeBlock(t('block.for_you'), t('meta.mixes', { n: mixes.length }), 'card-row');
        mixes.forEach(mix => {
            block.box.appendChild(homeTile(mix.cover, mix.title, t('home.songs_count', { n: mix.tracks.length }),
                () => openBrowse(mix.title, mix.tracks, 'Playlist')));
        });
        box.appendChild(block.section);
        blocks++;
    }

    if (genres.length > 0) {
        const block = makeBlock(t('block.folders'), t('meta.folders', { n: genres.length }), 'card-row');
        genres.slice(0, HOME_TILE_LIMIT).forEach(g => {
            block.box.appendChild(homeTile(g.cover, g.name, t('home.songs_count', { n: g.count }),
                () => openBrowse(g.name, g.tracks, 'Folder')));
        });
        box.appendChild(block.section);
        blocks++;
    }

    if (artists.length > 0) {
        const block = makeBlock(t('block.artists'), t('meta.artists', { n: artists.length }), 'card-row',
            t('browse.all_artists'), openAllArtists);
        artists.slice(0, HOME_TILE_LIMIT).forEach(a => {
            block.box.appendChild(homeTile(a.cover, a.name, t('home.songs_count', { n: a.tracks.length }),
                () => openBrowse(a.name, a.tracks, 'Artist')));
        });
        box.appendChild(block.section);
        blocks++;
    }

    if (albums.length > 0) {
        const block = makeBlock(t('block.albums'), t('meta.albums', { n: albums.length }), 'card-row',
            t('browse.all_albums'), openAllAlbums);
        albums.slice(0, HOME_TILE_LIMIT).forEach(a => {
            block.box.appendChild(homeTile(a.cover, a.name,
                (a.artist || t('browse.various')) + ' | ' + t('home.songs_count', { n: a.tracks.length }),
                () => openAlbumEntry(a)));
        });
        box.appendChild(block.section);
        blocks++;
    }

    if (favs.length > 0) {
        const block = makeBlock(t('block.playlists'), t('meta.playlists', { n: favs.length }), 'card-row');
        favs.forEach(fav => {
            block.box.appendChild(homeTile(fav.image, fav.name, t('home.songs_count', { n: fav.tracks.length }),
                () => openFavouriteInHome(fav.id)));
        });
        box.appendChild(block.section);
        blocks++;
    } else {
        const block = makeBlock(t('block.playlists'), '', 'card-row');
        const create = document.createElement('div');
        create.className = 'tile playlist-create-tile';
        const plus = document.createElement('div');
        plus.className = 'tile-img playlist-create-plus';
        plus.textContent = '+';
        const label = document.createElement('div');
        label.className = 'tile-title';
        label.textContent = t('fav.create_playlist');
        create.appendChild(plus);
        create.appendChild(label);
        create.addEventListener('click', openFavModal);
        block.box.appendChild(create);
        box.appendChild(block.section);
        blocks++;
    }

    if (stations.length > 0) {
        const block = makeBlock(t('block.radio'), t('meta.stations', { n: stations.length }), 'card-row');
        stations.forEach(r => {
            block.box.appendChild(homeTile(r.image || 'alt.png', r.name, r.genre || t('radio.internet'), () => {
                homeActiveTracks = [];
                playRadio(r.url, r.name);
                closeHome();
            }));
        });
        box.appendChild(block.section);
        blocks++;
    }

    if (blocks === 0) homeEmpty(box, t('home.empty'));
}

async function openFavouriteInHome(id) {
    const list = (typeof favourites !== 'undefined' && favourites) ? favourites : [];
    const fav = list.find(f => f.id === id);
    if (!fav) return;

    const tracks = [];
    for (const path of fav.tracks) {
        const meta = await callApi('get_metadata', path, false, false);
        if (meta) {
            tracks.push({
                name: meta.title, artist: meta.artist, path: path,
                cover: (meta.cover && meta.cover !== '') ? meta.cover : (meta.cover_url || ''),
                duration: meta.duration
            });
        }
    }
    openBrowse(fav.name, tracks, 'Playlist');
}

// --- BROWSE LIST ---

function homeKindText(kind) {
    const key = 'kind.' + String(kind || 'List').toLowerCase();
    const text = t(key);
    return text === key ? String(kind || '') : text;
}

function openBrowse(title, tracks, kind, titleKey) {
    browseMode = 'tracks';
    browseTracks = tracks || [];
    browseTitle = title || '';
    browseKind = kind || 'List';
    browseTitleKey = titleKey || '';
    homeActiveTracks = browseTracks.slice();
    if (kind === 'Album' && typeof setSidebarAlbumScope === 'function') {
        setSidebarAlbumScope(browseTracks, browseTitle, true, 'Album');
    }

    const listBox = document.getElementById('browse-list');
    if (listBox) listBox.className = 'browse-list';
    const playAll = document.getElementById('browse-play-all');
    if (playAll) playAll.style.display = '';

    document.getElementById('browse-title').textContent = browseTitle;
    document.getElementById('browse-sub').textContent = t('home.songs_count', { n: browseTracks.length }) + (kind ? ' | ' + homeKindText(kind) : '');
    renderBrowseList();

    document.getElementById('home-view').classList.remove('open');
    document.getElementById('browse-view').classList.add('open');
}

// Alle Artists oder alle Alben als Kachel-Liste
function openBrowseCollection(mode) {
    const isArtists = mode === 'artists';
    const items = isArtists ? homeArtists() : homeAlbums();
    browseMode = mode;
    browseTracks = [];
    browseKind = isArtists ? 'Artist' : 'Album';
    browseTitleKey = isArtists ? 'browse.all_artists' : 'browse.all_albums';
    browseTitle = t(browseTitleKey);
    homeActiveTracks = [];

    document.getElementById('browse-title').textContent = browseTitle;
    document.getElementById('browse-sub').textContent = t(isArtists ? 'meta.artists' : 'meta.albums', { n: items.length });
    const playAll = document.getElementById('browse-play-all');
    if (playAll) playAll.style.display = 'none';

    const listBox = document.getElementById('browse-list');
    listBox.className = 'browse-list collections-grid';
    listBox.innerHTML = '';
    if (items.length === 0) homeEmpty(listBox, t('browse.empty'));
    items.forEach(a => {
        if (isArtists) {
            listBox.appendChild(homeTile(a.cover, a.name, t('home.songs_count', { n: a.tracks.length }),
                () => openBrowse(a.name, a.tracks, 'Artist')));
        } else {
            listBox.appendChild(homeTile(a.cover, a.name,
                (a.artist || t('browse.various')) + ' | ' + t('home.songs_count', { n: a.tracks.length }),
                () => openAlbumEntry(a)));
        }
    });

    document.getElementById('home-view').classList.remove('open');
    document.getElementById('browse-view').classList.add('open');
}

function openAllArtists() { openBrowseCollection('artists'); }
function openAllAlbums() { openBrowseCollection('albums'); }

function renderBrowseList() {
    const box = document.getElementById('browse-list');
    box.innerHTML = '';
    if (browseTracks.length === 0) {
        homeEmpty(box, t('browse.empty'));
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
    name.textContent = track.name || track.filename || t('browse.unknown');

    const artist = document.createElement('div');
    artist.className = 'browse-sub';
    artist.textContent = track.artist || t('browse.unknown_artist');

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

    // Seitenleiste zeigt die Liste, aus der der Song kommt
    if (typeof setSidebarAlbumScope === 'function' && browseTracks.length > 0) {
        setSidebarAlbumScope(browseTracks, browseTitle || 'List', true, browseKind || 'List');
    }

    const globalIdx = playlist.findIndex(t => homeNormPath(t.path) === homeNormPath(track.path));
    if (globalIdx >= 0) selectTrack(globalIdx);
    else {
        playTrackByPath(track.path);
        if (typeof markActiveSidebarTrack === 'function') markActiveSidebarTrack(track.path);
    }
}

function playAllBrowse() {
    if (browseTracks.length > 0) playFromBrowse(0);
}

function openAllSongs() {
    openBrowse(t('browse.all_songs'), playlist, 'Library', 'browse.all_songs');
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
let homeFilter = new Set();

// Artist-Suche: Gross/Klein, Akzente und Satzzeichen sind egal.
function homeSearchNorm(text) {
    return String(text || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '');
}

// Filter fuer die Suche: Songs, Artists, Albums. Kein Filter = alles.
function toggleHomeFilter(kind) {
    if (homeFilter.has(kind)) homeFilter.delete(kind);
    else homeFilter.add(kind);
    document.querySelectorAll('.home-filter').forEach(btn => {
        btn.classList.toggle('active', homeFilter.has(btn.dataset.filter));
    });
    const input = document.getElementById('home-search-input');
    onHomeSearch(input ? input.value : '');
}

function renderHomeResults(query) {
    const results = document.getElementById('home-results');
    if (!results) return;
    results.innerHTML = '';

    const q = (query || '').trim().toLowerCase();
    const qArtist = homeSearchNorm(query);
    const active = homeFilter.size > 0;
    const wanted = kind => !active || homeFilter.has(kind);
    const hit = text => !q || String(text || '').toLowerCase().indexOf(q) >= 0;
    const hitArtist = text => !qArtist || homeSearchNorm(text).indexOf(qArtist) >= 0;
    let blocks = 0;

    searchSongs = [];
    if (wanted('songs')) {
        searchSongs = playlist.filter(t => hit(t.name) || hit(t.artist) || hit(t.album));
        if (searchSongs.length > 0) {
            const shown = searchSongs.slice(0, 100);
            const meta = searchSongs.length > shown.length
                ? t('browse.first', { shown: shown.length, total: searchSongs.length })
                : t('home.songs_count', { n: searchSongs.length });
            const block = makeBlock(t('block.songs'), meta, 'home-rows');
            shown.forEach((t, i) => block.box.appendChild(makeRow(t, i + 1, () => playSearchSong(i))));
            results.appendChild(block.section);
            blocks++;
        }
    }

    if (wanted('artists')) {
        const artists = homeArtists().filter(a => hitArtist(a.name));
        if (artists.length > 0) {
            const block = makeBlock('ARTISTS', artists.length + ' artists', 'card-grid');
            artists.slice(0, HOME_TILE_LIMIT).forEach(a => {
                block.box.appendChild(homeTile(a.cover, a.name, t('home.songs_count', { n: a.tracks.length }),
                    () => openBrowse(a.name, a.tracks, 'Artist')));
            });
            results.appendChild(block.section);
            blocks++;
        }
    }

    if (wanted('albums')) {
        const albums = homeAlbums().filter(a => hit(a.name) || hit(a.artist));
        if (albums.length > 0) {
            const block = makeBlock('ALBUMS', albums.length + ' albums', 'card-grid');
            albums.slice(0, HOME_TILE_LIMIT).forEach(a => {
                block.box.appendChild(homeTile(a.cover, a.name,
                    (a.artist || t('browse.various')) + ' | ' + t('home.songs_count', { n: a.tracks.length }),
                    () => openAlbumEntry(a)));
            });
            results.appendChild(block.section);
            blocks++;
        }
    }

    if (blocks === 0) {
        homeEmpty(results, q ? t('browse.no_result', { query: (query || '').trim() }) : t('browse.nothing'));
    }
}

function onHomeSearch(value) {
    const sections = document.getElementById('home-sections');
    const results = document.getElementById('home-results');
    if (!sections || !results) return;

    const q = (value || '').trim();
    const searching = q.length > 0 || homeFilter.size > 0;

    if (!searching) {
        sections.style.display = '';
        results.style.display = 'none';
        results.innerHTML = '';
        searchSongs = [];
        renderHome();
        return;
    }

    sections.style.display = 'none';
    results.style.display = 'block';
    renderHomeResults(q);
}

function playSearchSong(i) {
    const track = searchSongs[i];
    if (!track) return;
    homeActiveTracks = searchSongs.slice();
    if (typeof setSidebarAlbumScope === 'function' && searchSongs.length > 0) {
        const input = document.getElementById('home-search-input');
        const q = input ? input.value.trim() : '';
        setSidebarAlbumScope(searchSongs, q || 'Search', true, 'Search');
    }
    showPlayerView();
    const globalIdx = playlist.findIndex(t => homeNormPath(t.path) === homeNormPath(track.path));
    if (globalIdx >= 0) selectTrack(globalIdx);
    else {
        playTrackByPath(track.path);
        if (typeof markActiveSidebarTrack === 'function') markActiveSidebarTrack(track.path);
    }
}

function closeBrowse() {
    document.getElementById('browse-view').classList.remove('open');
    if (!document.getElementById('home-view').classList.contains('open')) openHome();
}

window.addEventListener('language-changed', () => {
    renderHome();
    const browse = document.getElementById('browse-view');
    if (browse && browse.classList.contains('open')) {
        if (browseTitleKey) browseTitle = t(browseTitleKey);
        document.getElementById('browse-title').textContent = browseTitle;
        if (browseMode === 'artists' || browseMode === 'albums') {
            const items = browseMode === 'artists' ? homeArtists() : homeAlbums();
            document.getElementById('browse-sub').textContent =
                t(browseMode === 'artists' ? 'meta.artists' : 'meta.albums', { n: items.length });
        } else {
            document.getElementById('browse-sub').textContent = t('home.songs_count', { n: browseTracks.length }) +
                (browseKind ? ' | ' + homeKindText(browseKind) : '');
        }
    }
    setTagScope(tagScope.mode, tagScope.paths);
});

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
let tagScope = { mode: 'all', paths: [] };

function setTagScope(mode, paths) {
    tagScope = { mode: mode, paths: paths || [] };
    ['all', 'files', 'folders'].forEach(key => {
        document.getElementById('tags-scope-' + key).classList.toggle('active', key === mode);
    });
    const info = document.getElementById('tags-scope-info');
    if (mode === 'all') {
        info.textContent = t('tags.whole');
    } else {
        const key = mode === 'files' ? 'tags.selected_files' : 'tags.selected_folders';
        info.textContent = t(key, { n: tagScope.paths.length });
    }
}

async function pickTagFiles(mode) {
    const info = document.getElementById('tags-scope-info');
    info.textContent = t('tags.opening');

    const result = await callApi('pick_tag_files', mode === 'files' ? 'files' : 'folders');

    if (!result || !result.paths || result.paths.length === 0) {
        setTagScope(tagScope.mode, tagScope.paths);
        if (result && result.error) info.textContent = t('tags.window_failed', { error: result.error });
        return;
    }
    setTagScope(mode, result.paths);
}

function setTagsProgress(active, percent) {
    const bar = document.getElementById('tags-progress');
    const fill = document.getElementById('tags-progress-fill');
    if (!bar || !fill) return;
    if (!active) {
        bar.style.display = 'none';
        fill.style.width = '0%';
        return;
    }
    bar.style.display = 'block';
    const p = Math.max(0, Math.min(100, percent || 0));
    fill.style.width = p + '%';
}

function openTagsModal() {
    document.getElementById('tags-modal').style.display = 'block';
    document.getElementById('tags-list').innerHTML = '';
    document.getElementById('tags-apply-btn').style.display = 'none';
    document.getElementById('tags-scan-btn').disabled = false;
    setTagsProgress(false, 0);
    setTagScope(tagScope.mode, tagScope.paths);
    document.getElementById('tags-status').textContent = t('tags.open_hint');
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

    status.textContent = t('tags.searching');
    list.innerHTML = '';
    applyBtn.style.display = 'none';
    scanBtn.disabled = true;
    setTagsProgress(true, 0);

    const scanMode = tagScope.mode === 'all' ? 'all' : 'paths';
    const scanPaths = scanMode === 'all' ? [] : tagScope.paths;
    const started = await callApi('start_tag_preview', scanMode, scanPaths);
    if (started && started.state === 'error') {
        status.textContent = t('tags.error', { error: started.error || t('tags.nothing_selected') });
        scanBtn.disabled = false;
        setTagsProgress(false, 0);
        return;
    }
    if (started && started.state === 'running') {
        status.textContent = t('tags.running');
    }
    if (tagPollTimer) clearInterval(tagPollTimer);
    tagPollTimer = setInterval(async () => {
        const data = await callApi('get_tag_preview');
        if (!data) return;

        if (data.state === 'running') {
            let pct = 0;
            if (data.phase === 'songs') {
                const total = data.song_total || 0;
                pct = total > 0 ? ((data.song_done || 0) / total) * 100 : 0;
                status.textContent = t('tags.searching_songs', { done: data.song_done || 0, total: data.song_total || 0 });
            } else {
                const total = data.total || 0;
                pct = total > 0 ? ((data.done || 0) / total) * 100 : 0;
                status.textContent = t('tags.searching_folders', { done: data.done, total: data.total });
            }
            setTagsProgress(true, pct);
            return;
        }

        clearInterval(tagPollTimer);
        tagPollTimer = null;
        scanBtn.disabled = false;

        if (data.state === 'error') {
            status.textContent = t('tags.error', { error: data.error || t('browse.unknown') });
            setTagsProgress(false, 0);
            return;
        }
        setTagsProgress(true, 100);
        renderTagSummary(data.summary || [], data.checked || 0);
    }, 800);
}

function renderTagSummary(summary, checked) {
    const status = document.getElementById('tags-status');
    const list = document.getElementById('tags-list');
    const applyBtn = document.getElementById('tags-apply-btn');

    list.innerHTML = '';
    const found = summary.filter(item => item.found);

    if (summary.length === 0) {
        status.textContent = t('tags.nothing');
        applyBtn.style.display = 'none';
        return;
    }

    const totalChecked = checked || summary.length;
    status.textContent = t('tags.found', { n: found.length, total: totalChecked });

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
        if (item.found && item.song) {
            name.textContent = (item.title || item.folder) +
                (item.artist ? ' \u2014 ' + item.artist : '');
        } else if (item.found) {
            name.textContent = item.album + ' \u2014 ' + item.artist;
        } else {
            name.textContent = item.folder + (item.song ? '' : (item.mixed ? ' \u2014 ' + t('tags.mixed') : ' \u2014 ' + t('tags.no_match')));
        }

        const sub = document.createElement('div');
        sub.className = 'tags-sub';
        if (item.found) {
            sub.textContent = item.song
                ? (item.album || t('tags.no_album')) + ' | ' + (item.year || t('tags.no_year'))
                : (item.year || t('tags.no_year')) + ' | ' + t('tags.files_count', { n: item.count });
        } else {
            sub.textContent = item.song ? t('tags.no_match') : t('tags.files_count', { n: item.count });
        }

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

    if (!confirm(t('tags.confirm'))) return;

    applyBtn.disabled = true;
    status.textContent = t('tags.writing');
    setTagsProgress(false, 0);

    const result = await callApi('apply_tag_preview');

    applyBtn.disabled = false;
    applyBtn.style.display = 'none';
    document.getElementById('tags-list').innerHTML = '';

    if (result) status.textContent = t('tags.written', { written: result.written, failed: result.failed });

    if (typeof refreshPlaylist === 'function') refreshPlaylist();
}
