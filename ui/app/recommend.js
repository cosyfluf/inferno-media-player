// --- FOR YOU: Vorgeschlagene Playlists aus Hoergewohnheiten und Playlists ---

let listenHistory = { plays: {} };
let historySaveTimer = null;
let lastRecordedListen = { key: '', at: 0 };

function recPathKey(path) { return String(path || '').replace(/\\/g, '/'); }

function recGenre(track) {
    if (!track) return '';
    if (typeof homeGenreOf === 'function') return homeGenreOf(track.path);
    return '';
}

async function initRecommendations() {
    try {
        const data = await callApi('load_history');
        listenHistory = (data && typeof data === 'object' && data.plays && typeof data.plays === 'object')
            ? { plays: data.plays } : { plays: {} };
    } catch (e) {
        listenHistory = { plays: {} };
    }
    const home = document.getElementById('home-view');
    if (home && home.classList.contains('open')) renderHome();
}

function saveListenHistory() {
    if (historySaveTimer) clearTimeout(historySaveTimer);
    historySaveTimer = setTimeout(() => {
        historySaveTimer = null;
        if (window.pywebview && window.pywebview.api && typeof window.pywebview.api.save_history === 'function') {
            window.pywebview.api.save_history(listenHistory).catch(() => {});
        }
    }, 500);
}

function recordListen(track) {
    if (!track || !track.path) return;
    if (typeof isRadioMode !== 'undefined' && isRadioMode) return;
    const key = recPathKey(track.path);
    if (!key || /^https?:/i.test(key)) return;
    const now = Date.now();
    if (lastRecordedListen.key === key && now - lastRecordedListen.at < 5000) return;
    lastRecordedListen = { key: key, at: now };
    if (!listenHistory.plays || typeof listenHistory.plays !== 'object') listenHistory.plays = {};
    const entry = listenHistory.plays[key] || { count: 0, last: 0 };
    entry.count = (Number(entry.count) || 0) + 1;
    entry.last = now;
    listenHistory.plays[key] = entry;
    saveListenHistory();
}

function recHash(text) {
    let hash = 2166136261;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
        hash ^= s.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
}

function recDaySeed() {
    const d = new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

function recTaste() {
    const plays = (listenHistory && listenHistory.plays && typeof listenHistory.plays === 'object')
        ? listenHistory.plays : {};
    const favPaths = new Set();
    const favCounts = new Map();
    const lists = (typeof favourites !== 'undefined' && Array.isArray(favourites)) ? favourites : [];
    lists.forEach(fav => {
        if (!fav || !Array.isArray(fav.tracks)) return;
        fav.tracks.forEach(p => {
            const key = recPathKey(p);
            if (!key) return;
            favPaths.add(key);
            favCounts.set(key, (favCounts.get(key) || 0) + 1);
        });
    });

    const artistW = new Map();
    const albumW = new Map();
    const genreW = new Map();
    const pathW = new Map();

    function add(map, value, weight) {
        const key = String(value || '').trim().toLowerCase();
        if (!key || key === 'unknown artist' || key === 'unknown album' || weight <= 0) return;
        map.set(key, (map.get(key) || 0) + weight);
    }
    function addTrack(track, weight) {
        if (!track) return;
        add(artistW, track.artist, weight);
        add(albumW, track.album, weight * 0.8);
        add(genreW, recGenre(track), weight * 0.7);
    }

    const byKey = new Map();
    playlist.forEach(t => { if (t && t.path) byKey.set(recPathKey(t.path), t); });

    favPaths.forEach(key => {
        const track = byKey.get(key);
        if (track) addTrack(track, 2.2 + Math.min(3, favCounts.get(key) || 1) * 0.4);
    });

    const now = Date.now();
    Object.keys(plays).forEach(key => {
        const track = byKey.get(key);
        if (!track) return;
        const entry = plays[key] || {};
        const count = Number(entry.count) || 1;
        const last = Number(entry.last) || 0;
        const ageDays = last ? (now - last) / 86400000 : 30;
        const recency = Math.max(0.35, 1 - Math.min(1, ageDays / 30));
        const weight = (1 + Math.log2(1 + count)) * recency * 2.4;
        addTrack(track, weight);
        pathW.set(key, (pathW.get(key) || 0) + weight);
    });

    let topArtist = '';
    let topArtistWeight = 0;
    artistW.forEach((weight, key) => {
        if (weight > topArtistWeight) { topArtistWeight = weight; topArtist = key; }
    });
    let topGenre = '';
    let topGenreWeight = 0;
    genreW.forEach((weight, key) => {
        if (weight > topGenreWeight) { topGenreWeight = weight; topGenre = key; }
    });
    return { plays, favPaths, favCounts, artistW, albumW, genreW, pathW, topArtist, topGenre };
}

function recTrackKeys(track) {
    return {
        key: recPathKey(track.path),
        artist: String(track.artist || '').trim().toLowerCase(),
        album: String(track.album || '').trim().toLowerCase(),
        genre: String(recGenre(track) || '').trim().toLowerCase()
    };
}

function recBaseScore(track, taste) {
    const k = recTrackKeys(track);
    const aw = taste.artistW.get(k.artist) || 0;
    const alw = taste.albumW.get(k.album) || 0;
    const gw = taste.genreW.get(k.genre) || 0;
    const fw = taste.favCounts.get(k.key) || 0;
    const hw = taste.pathW.get(k.key) || 0;
    return aw * 2.4 + alw * 1.4 + gw * 0.9 + fw * 1.1 + hw * 1.5;
}

function recPlayCount(taste, key) {
    const entry = taste.plays[key];
    return entry ? (Number(entry.count) || 0) : 0;
}

function recArtistName(taste) {
    if (!taste.topArtist) return '';
    const sample = playlist.find(t => String(t.artist || '').trim().toLowerCase() === taste.topArtist);
    return sample ? String(sample.artist).trim() : taste.topArtist;
}

function buildSuggestedPlaylists() {
    if (!Array.isArray(playlist) || playlist.length === 0) return [];
    const taste = recTaste();
    const hasTaste = taste.favPaths.size > 0 || Object.keys(taste.plays).length > 0;
    const daySeed = recDaySeed();
    const used = new Set();
    const mixSize = Math.min(12, Math.max(1, Math.ceil(playlist.length / 4)));
    const topArtistName = recArtistName(taste);
    const mixes = [];

    function pickMix(title, count, scoreFn, opts) {
        opts = opts || {};
        const candidates = [];
        playlist.forEach(t => {
            if (!t || !t.path) return;
            const key = recPathKey(t.path);
            if (used.has(key)) return;
            const score = Number(scoreFn(t, key)) || 0;
            if (!opts.allowAny && score <= 0) return;
            candidates.push({
                track: t, key: key, score: score,
                tie: recHash(key + '|' + daySeed + '|' + (opts.salt || title))
            });
        });
        candidates.sort((a, b) => b.score - a.score || a.tie - b.tie);

        const picked = [];
        const perArtist = new Map();
        for (const c of candidates) {
            if (picked.length >= count) break;
            const artistKey = String(c.track.artist || '').trim().toLowerCase();
            const n = perArtist.get(artistKey) || 0;
            if (artistKey && n >= 3) continue;
            picked.push(c.track);
            if (artistKey) perArtist.set(artistKey, n + 1);
        }
        if (picked.length < count) {
            for (const c of candidates) {
                if (picked.length >= count) break;
                if (picked.indexOf(c.track) >= 0) continue;
                picked.push(c.track);
            }
        }
        if (picked.length === 0) return;
        picked.forEach(t => used.add(recPathKey(t.path)));
        const coverTrack = picked.find(tr => tr.has_cover && tr.cover) || picked[0];
        mixes.push({ title: title, tracks: picked, cover: coverTrack.cover || 'alt.png' });
    }

    // 1) Your Mix: bekannte Artists, Alben, Genres und gelikte Songs
    pickMix(t('mix.your'), mixSize, (track, key) => {
        const jitter = (recHash(key + daySeed + '|yourmix') % 100) / 100;
        if (!hasTaste) return 1 + jitter;
        const base = recBaseScore(track, taste);
        return base > 0 ? base + jitter : 0;
    }, { allowAny: !hasTaste, salt: 'Your Mix' });

    // 2) More Like <Top Artist>: gleicher Artist oder gleiches Genre
    if (mixes.length > 0) {
        const title = topArtistName ? t('mix.more', { artist: topArtistName }) : t('mix.artist');
        pickMix(title, mixSize, (track, key) => {
            const k = recTrackKeys(track);
            const sameArtist = topArtistName && k.artist === taste.topArtist;
            const sameGenre = taste.topGenre && k.genre === taste.topGenre;
            if (!hasTaste) return 0;
            if (!sameArtist && !sameGenre) return 0;
            const score = (sameArtist ? 4 : 0) + (sameGenre ? 2.2 : 0)
                + (taste.artistW.get(k.artist) || 0) * 1.2
                + (taste.genreW.get(k.genre) || 0) * 0.4
                + (recHash(key + daySeed + '|more') % 100) / 100;
            return score;
        }, { salt: topArtistName ? ('More Like ' + topArtistName) : 'Artist Mix' });
    }

    // 3) Discover Mix: wenig gehoerte Songs aus bekannten Artists und Genres
    if (mixes.length > 0 && used.size < playlist.length) {
        pickMix(t('mix.discover'), mixSize, (track, key) => {
            const k = recTrackKeys(track);
            if (!hasTaste) return 0.5 + (recHash(key + daySeed + '|discover') % 100) / 100;
            const aw = taste.artistW.get(k.artist) || 0;
            const alw = taste.albumW.get(k.album) || 0;
            const gw = taste.genreW.get(k.genre) || 0;
            const plays = recPlayCount(taste, key);
            const fresh = aw * 1.6 + alw * 0.9 + gw * 1.2
                - plays * 2.2 - (taste.favCounts.has(key) ? 1.2 : 0);
            return fresh > 0.15 ? fresh + (recHash(key + daySeed + '|discover') % 100) / 100 : 0;
        }, { allowAny: !hasTaste, salt: 'Discover Mix' });
    }

    // 4) Deep Cuts: ein anderer Teil der Bibliothek, selten gehoerte Songs
    if (mixes.length > 0 && used.size < playlist.length) {
        pickMix(t('mix.deep'), mixSize, (track, key) => {
            const k = recTrackKeys(track);
            const gw = taste.genreW.get(k.genre) || 0;
            const plays = recPlayCount(taste, key);
            const otherGenre = taste.topGenre && k.genre && k.genre !== taste.topGenre ? 1.4 : 0.4;
            return otherGenre + (gw > 0 ? 0.25 : 0.55) - plays * 0.8
                + (recHash(key + daySeed + '|deep') % 100) / 100;
        }, { allowAny: true, salt: 'Deep Cuts' });
    }

    return mixes;
}

window.addEventListener('pywebviewready', () => { initRecommendations(); });
