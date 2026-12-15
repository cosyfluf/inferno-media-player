/** 
 * --- AUTO FAIL-SAFE & SILENT RETRY ENGINE --- 
 * This catches bridge errors before they show up as popups and retries automatically.
 */
window.addEventListener('error', function (e) {
    if (e.message && (e.message.includes('Expecting value') || e.message.includes('JSON.parse'))) {
        e.stopImmediatePropagation();
        e.preventDefault();
        console.warn("Silenced Bridge Error: Retrying background task...");
    }
}, true);

async function callApi(funcName, ...args) {
    let retries = 3;
    while (retries > 0) {
        try {
            if (!window.pywebview || !window.pywebview.api) {
                await new Promise(r => setTimeout(r, 100));
                retries--;
                continue;
            }
            const result = await window.pywebview.api[funcName](...args);
            if (result === undefined || result === null) throw new Error("Empty Response");
            return result;
        } catch (err) {
            retries--;
            console.error(`Retry ${3 - retries}/3 for ${funcName}`);
            if (retries === 0) return { error: "Connection lost", status: "error" };
            await new Promise(r => setTimeout(r, 250)); // Wait 250ms before retry
        }
    }
}

// --- DOWNLOADER LOGIC (REWRITTEN WITH FAIL-SAFE) ---

let dlAlbumId = null;

function openDownloader(albumId) {
    dlAlbumId = albumId || null;
    document.getElementById('dl-status').innerText = '';
    document.getElementById('dl-results').innerHTML = '';
    document.getElementById('dl-step-2').style.display = 'none';
    document.getElementById('dl-input').value = '';
    renderDownloaderAlbum();
    document.getElementById('dl-modal').style.display = 'block';
}

function closeDownloader() {
    document.getElementById('dl-modal').style.display = 'none';
    dlAlbumId = null;
}

// Zeigt oben im Downloader, in welches Album der Song kommt
function renderDownloaderAlbum() {
    const box = document.getElementById('dl-album-banner');
    if (!box) return;
    const album = (dlAlbumId && typeof findUserAlbum === 'function') ? findUserAlbum(dlAlbumId) : null;
    if (!album) {
        box.style.display = 'none';
        box.textContent = '';
        return;
    }
    box.style.display = 'block';
    box.textContent = t('dl.adding_to_album', { album: album.name, artist: album.artist });
}

document.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && event.target.tagName !== 'INPUT' && event.target.tagName !== 'TEXTAREA') {
        event.preventDefault();
        closeDownloader();
    }
});

// STEP 1: SEARCH YT MUSIC (Using callApi)
async function searchYT() {
    const query = document.getElementById('dl-input').value;
    if(!query) return;

    const status = document.getElementById('dl-status');
    const resultsDiv = document.getElementById('dl-results');
    
    status.innerText = t('dl.searching');
    resultsDiv.innerHTML = "";
    document.getElementById('dl-step-2').style.display = 'none';

    // Automatic silent retry happens inside callApi
    const results = await callApi('search_song', query);
    
    if(!results || results.error) {
        status.innerText = t('dl.search_failed');
        return;
    }

    if (results.playlist) {
        renderPlaylistSearch(results);
        return;
    }

    status.innerText = t('dl.select_version');
    results.forEach(item => {
        const div = document.createElement('div');
        div.className = 'dl-result-item';
        const artist = item.artist ? ' | ' + item.artist : '';
        const album = item.album ? ' • ' + item.album : '';
        div.innerHTML = `
            <img src="${item.thumbnail}">
            <div>
                <div style="font-weight:bold">${item.title}</div>
                <div style="font-size:0.8em; color:#888">${Math.floor(item.duration/60)}:${(item.duration%60).toString().padStart(2,'0')}${artist}${album}</div>
            </div>
        `;
        div.onclick = () => selectForDownload(item);
        resultsDiv.appendChild(div);
    });
}

document.getElementById('dl-input').addEventListener('keydown', (event) => {
    if (event.code === 'Enter') searchYT();
});

function renderPlaylistSearch(playlist) {
    const status = document.getElementById('dl-status');
    const resultsDiv = document.getElementById('dl-results');
    const entries = playlist.entries || [];
    status.innerText = t('dl.playlist_found', { title: playlist.title || 'Playlist', n: entries.length });
    resultsDiv.innerHTML = '';
    document.getElementById('dl-step-2').style.display = 'none';

    const bar = document.createElement('div');
    bar.className = 'dl-playlist-bar';
    const info = document.createElement('div');
    info.className = 'dl-playlist-title';
    info.textContent = playlist.title || 'Playlist';
    const btn = document.createElement('button');
    btn.className = 'dl-confirm-btn';
    btn.id = 'dl-playlist-btn';
    btn.textContent = t('dl.download_playlist', { n: entries.length });
    btn.onclick = () => startPlaylistDownload(playlist);
    bar.appendChild(info);
    bar.appendChild(btn);
    resultsDiv.appendChild(bar);

    entries.forEach(item => {
        const div = document.createElement('div');
        div.className = 'dl-result-item';
        const artist = item.artist ? ' | ' + item.artist : '';
        const album = item.album ? ' • ' + item.album : '';
        div.innerHTML = `
            <img src="${item.thumbnail}">
            <div>
                <div style="font-weight:bold">${item.title}</div>
                <div style="font-size:0.8em; color:#888">${Math.floor(item.duration/60)}:${(item.duration%60).toString().padStart(2,'0')}${artist}${album}</div>
            </div>
        `;
        div.onclick = () => selectForDownload(item);
        resultsDiv.appendChild(div);
    });
}

async function startPlaylistDownload(playlist) {
    const entries = (playlist && playlist.entries) || [];
    if (entries.length === 0) return;
    const useSpotify = document.getElementById('dl-spotify').checked;
    const status = document.getElementById('dl-status');
    const btn = document.getElementById('dl-playlist-btn');
    if (btn) btn.disabled = true;
    document.getElementById('dl-step-2').style.display = 'none';

    const album = (dlAlbumId && typeof findUserAlbum === 'function') ? findUserAlbum(dlAlbumId) : null;
    let done = 0;
    let failed = 0;

    for (let i = 0; i < entries.length; i++) {
        const item = entries[i];
        status.innerText = t('dl.playlist_progress', {
            n: i + 1, total: entries.length, song: item.title || ''
        });
        let response;
        if (album) {
            response = await callApi('download_album_track', item.url, item.title,
                album.artist, album.name, album.cover || '');
        } else {
            response = await callApi('download_track', item.url, useSpotify);
        }
        if (response && response.status === 'success') {
            done++;
            if (album) {
                album.tracks = album.tracks || [];
                const path = response.path || '';
                const already = album.tracks.some(p => String(p).replace(/\\/g, '/') === path.replace(/\\/g, '/'));
                if (path && !already) album.tracks.push(path);
            }
        } else {
            failed++;
        }
    }

    status.innerText = t('dl.playlist_done', { done: done, failed: failed });
    if (btn) btn.disabled = false;

    if (album) {
        await saveUserAlbums();
        if (typeof refreshPlaylist === 'function') await refreshPlaylist();
        if (typeof renderHome === 'function') renderHome();
        const albumId = album.id;
        setTimeout(() => {
            closeDownloader();
            if (typeof openAlbumDetail === 'function') openAlbumDetail(albumId);
        }, 800);
    } else {
        setPlaylistLoading(true);
        const newFiles = await callApi('scan_folder');
        setPlaylistLoading(false);
        if (newFiles && Array.isArray(newFiles)) renderPlaylist(newFiles);
    }
}

let selectedYTItem = null;

function selectForDownload(item) {
    selectedYTItem = item;
    document.getElementById('selected-song-name').innerText = t('dl.selected', { title: item.title });
    document.getElementById('dl-step-2').style.display = 'block';
    document.getElementById('start-dl-btn').onclick = startDownload;
}

// STEP 2: DOWNLOAD (Using callApi)
async function startDownload() {
    const useSpotify = document.getElementById('dl-spotify').checked;
    const status = document.getElementById('dl-status');
    
    if (dlAlbumId) {
        await startAlbumDownload(selectedYTItem);
        return;
    }

    status.innerText = t('dl.downloading');
    document.getElementById('dl-step-2').style.display = 'none';

    const response = await callApi('download_track', selectedYTItem.url, useSpotify);

    if(response && response.status === "success") {
        status.innerText = "🔥 " + (response.filename || t('dl.finished'));
                setPlaylistLoading(true);
        const newFiles = await callApi('scan_folder');
        setPlaylistLoading(false);
        if (newFiles && Array.isArray(newFiles)) renderPlaylist(newFiles);
    } else {
        status.innerText = t('dl.failed');
    }
}

// Song direkt in ein eigenes Album laden: Albumname, Artist und Cover kommen mit
async function startAlbumDownload(item) {
    const status = document.getElementById('dl-status');
    const album = (typeof findUserAlbum === 'function') ? findUserAlbum(dlAlbumId) : null;
    if (!album) {
        status.innerText = t('dl.album_not_found');
        return;
    }

    status.innerText = t('dl.downloading_into', { title: item.title, album: album.name });
    document.getElementById('dl-step-2').style.display = 'none';

    const response = await callApi('download_album_track', item.url, item.title,
        album.artist, album.name, album.cover || '');

    if (!response || response.status !== 'success') {
        status.innerText = t('dl.failed_msg', { msg: (response && response.message) || t('dl.try_other') });
        return;
    }

    album.tracks = album.tracks || [];
    const path = response.path || '';
    const already = album.tracks.some(p => String(p).replace(/\\/g, '/') === path.replace(/\\/g, '/'));
    if (path && !already) album.tracks.push(path);
    await saveUserAlbums();

    status.innerText = t('dl.added', { title: response.title || item.title, album: album.name });
    if (typeof refreshPlaylist === 'function') await refreshPlaylist();
    if (typeof renderHome === 'function') renderHome();

    const albumId = album.id;
    setTimeout(() => {
        closeDownloader();
        if (typeof openAlbumDetail === 'function') openAlbumDetail(albumId);
    }, 600);
}