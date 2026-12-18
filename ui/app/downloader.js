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

let dlProgressTimer = null;
let dlProgressStarted = 0;
let dlPlaylist = null;

function dlFormatEta(seconds) {
    const total = Math.max(1, Math.round(seconds));
    if (total < 60) return total + ' s';
    const min = Math.floor(total / 60);
    const sec = total % 60;
    return sec > 0 ? min + ' min ' + sec + ' s' : min + ' min';
}

function dlStageText(stage, title) {
    if (stage === 'info') return title ? t('dl.stage.info_title', { title: title }) : t('dl.stage.info');
    if (stage === 'checking') return t('dl.stage.checking');
    if (stage === 'downloading') return title ? t('dl.stage.downloading_title', { title: title }) : t('dl.stage.downloading');
    if (stage === 'converting') return t('dl.stage.converting');
    if (stage === 'tagging') return t('dl.stage.tagging');
    return t('dl.stage.info');
}

function dlUpdateProgressUi(p) {
    const fill = document.getElementById('dl-progress-fill');
    const stageEl = document.getElementById('dl-progress-stage');
    const etaEl = document.getElementById('dl-progress-eta');
    const rawPercent = Math.max(0, Math.min(100, Number(p && p.percent) || 0));
    const stage = (p && p.stage) || 'info';
    const title = (p && p.title) || '';
    let overall = rawPercent;
    let stageText = dlStageText(stage, title);
    let eta = (p && typeof p.eta === 'number') ? p.eta : null;
    if (dlPlaylist) {
        const total = Math.max(1, dlPlaylist.total || 1);
        const idx = Math.min(dlPlaylist.index || 0, total - 1);
        const song = title || dlPlaylist.song || '';
        overall = ((idx + rawPercent / 100) / total) * 100;
        stageText = t('dl.playlist_progress', { n: idx + 1, total: total, song: song }) + ' \u00b7 ' + stageText;
        eta = null;
        if (overall > 2) {
            const elapsed = (Date.now() - dlProgressStarted) / 1000;
            eta = elapsed * (100 - overall) / overall;
        }
    }
    if (fill) fill.style.width = overall.toFixed(1) + '%';
    if (stageEl) stageEl.textContent = stageText;
    if (etaEl) etaEl.textContent = (eta !== null && eta !== undefined) ? t('dl.eta', { time: dlFormatEta(eta) }) : '';
}

async function dlPollProgress() {
    const p = await callApi('get_download_progress');
    if (p && p.active && p.stage) dlUpdateProgressUi(p);
}

function dlBeginProgress(opts) {
    dlPlaylist = (opts && opts.total) ? { index: opts.index || 0, total: opts.total, song: opts.song || '' } : null;
    dlProgressStarted = Date.now();
    const box = document.getElementById('dl-progress');
    const fill = document.getElementById('dl-progress-fill');
    const stageEl = document.getElementById('dl-progress-stage');
    const etaEl = document.getElementById('dl-progress-eta');
    if (box) box.style.display = 'block';
    if (fill) fill.style.width = '0%';
    if (stageEl) stageEl.textContent = dlStageText('info', (opts && opts.title) || (opts && opts.song) || '');
    if (etaEl) etaEl.textContent = '';
    if (dlProgressTimer) clearInterval(dlProgressTimer);
    dlProgressTimer = setInterval(dlPollProgress, 400);
    dlPollProgress();
}

function dlEndProgress() {
    if (dlProgressTimer) {
        clearInterval(dlProgressTimer);
        dlProgressTimer = null;
    }
    dlPlaylist = null;
    const box = document.getElementById('dl-progress');
    if (box) box.style.display = 'none';
}

async function savePendingJob(job) {
    try { await callApi('save_pending_download', job); } catch (e) {}
}

async function clearPendingJob() {
    try { await callApi('clear_pending_download'); } catch (e) {}
}

function openDownloader(albumId) {
    dlAlbumId = albumId || null;
    dlEndProgress();
    document.getElementById('dl-status').innerText = '';
    document.getElementById('dl-results').innerHTML = '';
    document.getElementById('dl-step-2').style.display = 'none';
    document.getElementById('dl-input').value = '';
    renderDownloaderAlbum();
    document.getElementById('dl-modal').style.display = 'block';
}

function closeDownloader() {
    document.getElementById('dl-modal').style.display = 'none';
    dlEndProgress();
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
    await runPlaylistDownload({
        kind: 'playlist',
        albumId: dlAlbumId || null,
        useSpotify: useSpotify,
        entries: entries.map(e => ({ url: e.url, title: e.title || '' })),
        index: 0,
        done: 0,
        failed: 0
    });
}

async function runPlaylistDownload(job) {
    const entries = job.entries || [];
    if (entries.length === 0) {
        await clearPendingJob();
        return;
    }
    const useSpotify = !!job.useSpotify;
    const status = document.getElementById('dl-status');
    const btn = document.getElementById('dl-playlist-btn');
    if (btn) btn.disabled = true;
    document.getElementById('dl-step-2').style.display = 'none';

    const album = (job.albumId && typeof findUserAlbum === 'function') ? findUserAlbum(job.albumId) : null;
    let done = Number(job.done) || 0;
    let failed = Number(job.failed) || 0;
    let startIndex = Math.max(0, Math.min(Number(job.index) || 0, entries.length - 1));
    status.innerText = '';
    dlBeginProgress({ index: startIndex, total: entries.length, song: entries[startIndex].title || '' });

    for (let i = startIndex; i < entries.length; i++) {
        const item = entries[i];
        if (dlPlaylist) {
            dlPlaylist.index = i;
            dlPlaylist.song = item.title || '';
        }
        await savePendingJob({
            kind: 'playlist', albumId: job.albumId || null, useSpotify: useSpotify,
            entries: entries, index: i, done: done, failed: failed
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
                if (path && !already) {
                    album.tracks.push(path);
                    await saveUserAlbums();
                }
            }
        } else {
            failed++;
        }
        await savePendingJob({
            kind: 'playlist', albumId: job.albumId || null, useSpotify: useSpotify,
            entries: entries, index: i + 1, done: done, failed: failed
        });
    }

    dlEndProgress();
    await clearPendingJob();
    status.innerText = t('dl.playlist_done', { done: done, failed: failed });
    if (btn) btn.disabled = false;

    if (album) {
        await saveUserAlbums();
        if (typeof refreshPlaylist === 'function') await refreshPlaylist({ silent: true });
        if (typeof renderHome === 'function') renderHome();
        const albumId = album.id;
        setTimeout(() => {
            closeDownloader();
            if (typeof openAlbumDetail === 'function') openAlbumDetail(albumId);
        }, 800);
    } else if (typeof refreshPlaylist === 'function') {
        await refreshPlaylist({ silent: true });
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
    if (dlAlbumId) {
        await startAlbumDownload(selectedYTItem);
        return;
    }
    document.getElementById('dl-status').innerText = '';
    document.getElementById('dl-step-2').style.display = 'none';
    await runSingleDownload({
        url: selectedYTItem.url,
        title: (selectedYTItem && selectedYTItem.title) || '',
        useSpotify: useSpotify
    });
}

async function runSingleDownload(job) {
    const status = document.getElementById('dl-status');
    dlBeginProgress({ title: job.title || '' });
    await savePendingJob({
        kind: 'track', url: job.url, title: job.title || '', useSpotify: !!job.useSpotify
    });

    const response = await callApi('download_track', job.url, !!job.useSpotify);
    dlEndProgress();
    await clearPendingJob();

    if(response && response.status === "success") {
        status.innerText = "🔥 " + (response.filename || t('dl.finished'));
        if (typeof refreshPlaylist === 'function') await refreshPlaylist({ silent: true });
    } else {
        status.innerText = t('dl.failed');
    }
}

// Song direkt in ein eigenes Album laden: Albumname, Artist und Cover kommen mit
async function startAlbumDownload(item) {
    document.getElementById('dl-status').innerText = '';
    document.getElementById('dl-step-2').style.display = 'none';
    await runAlbumTrackDownload({
        albumId: dlAlbumId,
        url: item.url,
        title: (item && item.title) || ''
    });
}

async function runAlbumTrackDownload(job) {
    const status = document.getElementById('dl-status');
    const album = (job.albumId && typeof findUserAlbum === 'function') ? findUserAlbum(job.albumId) : null;
    if (!album) {
        status.innerText = t('dl.album_not_found');
        await clearPendingJob();
        return;
    }

    dlBeginProgress({ title: job.title || '' });
    await savePendingJob({
        kind: 'album_track', albumId: job.albumId, url: job.url, title: job.title || ''
    });

    const response = await callApi('download_album_track', job.url, job.title,
        album.artist, album.name, album.cover || '');
    dlEndProgress();
    await clearPendingJob();

    if (!response || response.status !== 'success') {
        status.innerText = t('dl.failed_msg', { msg: (response && response.message) || t('dl.try_other') });
        return;
    }

    album.tracks = album.tracks || [];
    const path = response.path || '';
    const already = album.tracks.some(p => String(p).replace(/\\/g, '/') === path.replace(/\\/g, '/'));
    if (path && !already) album.tracks.push(path);
    await saveUserAlbums();

    status.innerText = t('dl.added', { title: response.title || job.title, album: album.name });
    if (typeof refreshPlaylist === 'function') await refreshPlaylist({ silent: true });
    if (typeof renderHome === 'function') renderHome();

    const albumId = album.id;
    setTimeout(() => {
        closeDownloader();
        if (typeof openAlbumDetail === 'function') openAlbumDetail(albumId);
    }, 600);
}

// --- NACH NEUSTART: abgebrochenen Download fortsetzen ---

async function resumePendingDownload() {
    const job = await callApi('load_pending_download');
    if (!job || !job.kind) return;
    if (job.kind === 'playlist' && (!Array.isArray(job.entries) || job.entries.length === 0)) {
        await clearPendingJob();
        return;
    }
    if (typeof loadUserAlbums === 'function') {
        try { await loadUserAlbums(); } catch (e) {}
    }
    dlAlbumId = job.albumId || null;
    renderDownloaderAlbum();
    document.getElementById('dl-input').value = '';
    document.getElementById('dl-results').innerHTML = '';
    document.getElementById('dl-step-2').style.display = 'none';
    document.getElementById('dl-status').innerText = '';
    document.getElementById('dl-modal').style.display = 'block';
    try {
        if (job.kind === 'track') await runSingleDownload(job);
        else if (job.kind === 'album_track') await runAlbumTrackDownload(job);
        else if (job.kind === 'playlist') await runPlaylistDownload(job);
    } catch (e) {
        dlEndProgress();
    }
}

window.addEventListener('pywebviewready', () => {
    setTimeout(() => { resumePendingDownload(); }, 800);
});