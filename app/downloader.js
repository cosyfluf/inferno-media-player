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
    box.textContent = 'Adding to album: ' + album.name + ' | ' + album.artist +
        '. Album name and cover are written into the song.';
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
    
    status.innerText = "Searching YouTube Music...";
    resultsDiv.innerHTML = "";
    document.getElementById('dl-step-2').style.display = 'none';

    // Automatic silent retry happens inside callApi
    const results = await callApi('search_song', query);
    
    if(!results || results.error) {
        status.innerText = "Error: Search failed after multiple attempts.";
        return;
    }

    status.innerText = "Select a version:";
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

let selectedYTItem = null;

function selectForDownload(item) {
    selectedYTItem = item;
    document.getElementById('selected-song-name').innerText = "Selected: " + item.title;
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

    status.innerText = "Downloading and converting... please wait";
    document.getElementById('dl-step-2').style.display = 'none';

    const response = await callApi('download_track', selectedYTItem.url, useSpotify);

    if(response && response.status === "success") {
        status.innerText = "🔥 " + (response.filename || "Download finished!");
                setPlaylistLoading(true);
        const newFiles = await callApi('scan_folder');
        setPlaylistLoading(false);
        if (newFiles && Array.isArray(newFiles)) renderPlaylist(newFiles);
    } else {
        status.innerText = "❌ Download failed. Please try a different song.";
    }
}

// Song direkt in ein eigenes Album laden: Albumname, Artist und Cover kommen mit
async function startAlbumDownload(item) {
    const status = document.getElementById('dl-status');
    const album = (typeof findUserAlbum === 'function') ? findUserAlbum(dlAlbumId) : null;
    if (!album) {
        status.innerText = 'Album not found.';
        return;
    }

    status.innerText = 'Downloading "' + item.title + '" into ' + album.name + '...';
    document.getElementById('dl-step-2').style.display = 'none';

    const response = await callApi('download_album_track', item.url, item.title,
        album.artist, album.name, album.cover || '');

    if (!response || response.status !== 'success') {
        status.innerText = '❌ Download failed. ' + ((response && response.message) || 'Try another song.');
        return;
    }

    album.tracks = album.tracks || [];
    const path = response.path || '';
    const already = album.tracks.some(p => String(p).replace(/\\/g, '/') === path.replace(/\\/g, '/'));
    if (path && !already) album.tracks.push(path);
    await saveUserAlbums();

    status.innerText = 'Added "' + (response.title || item.title) + '" to ' + album.name + '.';
    if (typeof refreshPlaylist === 'function') await refreshPlaylist();
    if (typeof renderHome === 'function') renderHome();

    const albumId = album.id;
    setTimeout(() => {
        closeDownloader();
        if (typeof openAlbumDetail === 'function') openAlbumDetail(albumId);
    }, 600);
}