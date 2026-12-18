import webview
import os
import sys
import atexit
import base64
import json
import tkinter as tk
from tkinter import filedialog
from mutagen.id3 import ID3, APIC, TIT2, TPE1, TALB, TDRC, TRCK, ID3NoHeaderError
from mutagen import File as MutagenFile
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4
from pathlib import Path
import urllib.parse
import difflib
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading
import time
import requests
import platform
import subprocess
from pypresence import Presence
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed

# --- DOWNLOADER LIBRARIES ---
import yt_dlp

# --- ENV LOADER ---
def load_env():
    """Liest die .env Datei manuell aus und lädt die Werte in os.environ."""
    env_path = Path(__file__).parent / ".env"
    if env_path.exists():
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                if "=" in line:
                    key, value = line.split("=", 1)
                    val = value.strip().strip("'\"")
                    os.environ[key.strip()] = val

load_env()

# Globale Variablen aus der Umgebung auslesen
MEDIA_PORT = int(os.environ.get("MEDIA_PORT", 8080))
FFMPEG_PATH = os.path.join(os.path.dirname(__file__), "ffmpeg.exe")
def _cookie_sources():
    """Liste der Browser-Cookie-Quellen: Chrome, dann Opera (auch Opera GX)."""
    sources = []
    chrome_db = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Google', 'Chrome',
                             'User Data', 'Default', 'Network', 'Cookies')
    if not os.path.isfile(chrome_db):
        sources.append(('chrome',))
    else:
        try:
            with open(chrome_db, 'rb'):
                pass
            sources.append(('chrome',))
        except OSError:
            # Chrome laeuft und sperrt die Datenbank. Dann ueberspringen.
            pass
    opera_root = os.path.join(os.environ.get('APPDATA', ''), 'Opera Software')
    found = [os.path.join(opera_root, name)
             for name in ('Opera Stable', 'Opera GX Stable')
             if os.path.isdir(os.path.join(opera_root, name))]
    for path in found or [None]:
        sources.append(('opera', path) if path else ('opera',))
    return sources


def _with_cookies(opts):
    """Gibt yt-dlp Optionen mit Cookies aus Chrome und danach Opera zurueck."""
    result = []
    for source in _cookie_sources():
        base = dict(opts)
        base['cookiesfrombrowser'] = source
        # Erster Versuch ohne Webseite laden: das umgeht 429 auf der Webseite.
        first = dict(base)
        args = dict(first.get('extractor_args') or {})
        youtube_args = dict(args.get('youtube') or {})
        youtube_args.setdefault('player_skip', ['webpage'])
        youtube_args.setdefault('player_client', ['web_safari', 'web_embedded', 'mweb'])
        args['youtube'] = youtube_args
        first['extractor_args'] = args
        result.append(first)
        # Zweiter Versuch mit den Standard-Clients.
        result.append(base)
    return result

# Discord Client-ID aus der .env auslesen
DISCORD_BOT_TOKEN = os.environ.get("DISCORD_BOT_TOKEN", "")
DISCORD_CLIENT_ID = os.environ.get("DISCORD_CLIENT_ID", "")

# Falls DISCORD_CLIENT_ID leer ist, versuchen wir sie aus dem DISCORD_BOT_TOKEN zu extrahieren
if not DISCORD_CLIENT_ID and DISCORD_BOT_TOKEN:
    try:
        first_part = DISCORD_BOT_TOKEN.split(".")[0]
        missing_padding = len(first_part) % 4
        if missing_padding:
            first_part += '=' * (4 - missing_padding)
        DISCORD_CLIENT_ID = base64.b64decode(first_part).decode('utf-8')
    except Exception:
        pass

# --- CONFIGURATION ---
BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)
CONFIG_FILE = DATA_DIR / "config.json"
STATIONS_FILE = DATA_DIR / "stations_config.json"
window = None 

#---FAVOURITES STORAGE---
FAV_FILE = DATA_DIR / "favourites.json"

#---LISTEN HISTORY (fuer Vorschlaege auf Home)---
HISTORY_FILE = DATA_DIR / "history.json"

#---USER ALBUMS (vom Nutzer selbst gebaute Alben)---
ALBUMS_FILE = DATA_DIR / "albums.json"

#---PENDING DOWNLOAD (fuer Fortsetzen nach Neustart)---
PENDING_DOWNLOAD_FILE = DATA_DIR / "pending_download.json"

def image_file_data_url(path):
    """Liest ein Bild und gibt es als data URL zurueck (fuer Alben-Cover)."""
    ext = os.path.splitext(str(path))[1].lower()
    mime = {'.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif'}.get(ext, 'image/jpeg')
    try:
        with open(path, 'rb') as f:
            return f"data:{mime};base64,{base64.b64encode(f.read()).decode('utf-8')}"
    except:
        return None

def cover_from_data_url(value):
    """Trennt 'data:image/...;base64,...' in Bytes und MIME."""
    try:
        text = str(value or '')
        if not text.startswith('data:') or ',' not in text:
            return None, None
        head, payload = text.split(',', 1)
        mime = head[5:].split(';')[0] or 'image/jpeg'
        return base64.b64decode(payload), mime
    except:
        return None, None

# --- HELPERS FOR COVERS (NO SPOTIFY) ---
def load_stations():
    """Lädt die Radiosender aus der stations_config.json oder erstellt Standardeinträge."""
    default_stations = [
        {"name": "Lofi Girl", "url": "https://lofi.stream.laut.fm/lofi", "genre": "Lofi", "image": "https://i.imgur.com/E8S9p8u.png"},
        {"name": "Nightride FM", "url": "https://stream.nightride.fm/nightride.mp3", "genre": "Synthwave", "image": "https://i.imgur.com/B9M9M6Z.png"},
        {"name": "BBC Radio 1", "url": "http://stream.live.vc.bbc.co.uk/bbc_radio_one", "genre": "Pop", "image": "https://i.imgur.com/Wl1qPqS.png"},
        {"name": "RADIO 21", "url": "https://radio21.streamabc.net/radio21-hannover-mp3-192-3735655?sABC=690695p5%230%23q6ss393s0rn89n5s70n8q4721287ssr5%23jro&aw_0_1st.playerid=web&amsparams=playerid:web;skey:1762039237", "genre": "Rock n' Pop", "image": "https://i.imgur.com/8Nf9u8P.png"}
    ]
    if not STATIONS_FILE.exists():
        try:
            with open(STATIONS_FILE, 'w', encoding='utf-8') as f:
                json.dump(default_stations, f, indent=4)
        except: pass
        return default_stations
    try:
        with open(STATIONS_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except:
        return default_stations

def normalize_cover_url(url):
    """Discord zeigt externe Cover nur über https:// an. http:// wird umgeschrieben."""
    if not url:
        return None
    url = str(url).strip()
    if url.startswith("http://"):
        url = "https://" + url[len("http://"):]
    return url if url.startswith("https://") else None

BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

PRESENCE_LOG = Path(__file__).parent / "presence_debug.log"

def log_presence(msg):
    """Schreibt eine Zeile in presence_debug.log, damit Rich-Presence-Fehler sichtbar sind."""
    try:
        with open(PRESENCE_LOG, "a", encoding="utf-8") as f:
            f.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}\n")
    except:
        pass

def is_public_image(url):
    """Prüft, ob eine URL wirklich ein Bild liefert (kein HTML, kein Redirect auf eine Seite)."""
    try:
        response = requests.get(url, stream=True, timeout=5, headers={'User-Agent': BROWSER_UA})
        content_type = response.headers.get("Content-Type", "").lower()
        response.close()
        return response.status_code == 200 and content_type.startswith("image/")
    except:
        return False

def upload_cover_to_public_host(mime, cover_data):
    """Lädt lokale Cover-Bytes anonym auf catbox.moe hoch und gibt eine direkte Bild-URL für Discord zurück.

    tmpfiles.org liefert über /dl/ nur noch eine HTML-Seite, Discord kann das Bild dann nicht laden.
    """
    ext_map = {"image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif"}
    clean_mime = (mime or "image/jpeg").lower().split(";")[0].strip()
    if clean_mime not in ext_map:
        clean_mime = "image/jpeg"
    try:
        files = {
            'fileToUpload': (f'cover.{ext_map[clean_mime]}', cover_data, clean_mime)
        }
        response = requests.post(
            "https://catbox.moe/user/api.php",
            data={'reqtype': 'fileupload'},
            files=files,
            headers={'User-Agent': BROWSER_UA},
            timeout=15
        )
        if response.status_code == 200:
            url = normalize_cover_url(response.text.strip())
            if url and is_public_image(url):
                return url
    except:
        pass
    return None

def presence_cover_jpeg(data, mime=None):
    """Macht aus einem Cover ein quadratisches JPEG (1024x1024) fuer Discord."""
    if not data:
        return data, mime
    try:
        result = subprocess.run(
            [FFMPEG_PATH, "-hide_banner", "-loglevel", "error", "-i", "pipe:0",
             "-vf", "scale=1024:1024:force_original_aspect_ratio=increase,crop=1024:1024",
             "-frames:v", "1", "-q:v", "3", "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1"],
            input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=15
        )
        if result.returncode == 0 and result.stdout.startswith(b"\xff\xd8"):
            return result.stdout, "image/jpeg"
    except Exception:
        pass
    return data, mime

def get_itunes_cover_url(title, artist):
    """Sucht kostenfrei über die iTunes API nach dem Cover."""
    clean_title = re.sub(r'[\(\[][^\)\]]*[\)\]]', '', title or "")
    clean_title = os.path.splitext(clean_title)[0]
    clean_artist = re.sub(r'[\(\[][^\)\]]*[\)\]]', '', artist or "")
    # Anführungszeichen und doppelte Leerzeichen stören die Suche
    for ch in ('\u0022', '\u201c', '\u201d', '\uff02', "'", '\u2018', '\u2019'):
        clean_title = clean_title.replace(ch, ' ')
        clean_artist = clean_artist.replace(ch, ' ')
    clean_title = ' '.join(clean_title.split())
    clean_artist = ' '.join(clean_artist.split())
    if clean_artist.lower() in ("", "unknown", "unknown artist"):
        clean_artist = ""
    if not clean_title:
        return None

    # Erst "Titel Interpret", danach nur der Titel (für Dateien ohne Tags)
    queries = [f"{clean_title} {clean_artist}".strip()]
    if clean_artist:
        queries.append(clean_title)

    words = re.findall(r"[a-z0-9]{4,}", clean_title.lower())
    key_word = max(words, key=len) if words else None

    for query in queries:
        try:
            url = f"https://itunes.apple.com/search?term={urllib.parse.quote(query)}&entity=musicTrack&limit=5"
            response = requests.get(url, timeout=4)
            if response.status_code != 200:
                continue
            for result in response.json().get("results", []):
                artwork_url = result.get("artworkUrl100", "")
                if not artwork_url:
                    continue
                haystack = " ".join(str(result.get(k, "")) for k in ("trackName", "collectionName", "artistName")).lower()
                # Nur übernehmen, wenn der Treffer halbwegs zum Titel passt
                if key_word and key_word not in haystack:
                    continue
                return re.sub(r'/100x100bb\.(jpg|png)', r'/600x600bb.\1', artwork_url)
        except:
            continue
    return None


# --- COVER ERKENNUNG (eingebettet oder als Bild im Ordner) ---
COVER_NAMES = (
    "cover.jpg", "cover.jpeg", "cover.png", "cover.webp",
    "folder.jpg", "folder.jpeg", "folder.png", "folder.webp",
    "front.jpg", "front.png", "album.jpg", "album.png",
    "albumart.jpg", "albumartsmall.jpg", "albumartlarge.jpg",
    "artwork.jpg", "artwork.png",
)
IMAGE_EXTS = (".jpg", ".jpeg", ".png", ".webp", ".gif")
AUDIO_EXTS = (".mp3", ".ogg", ".wav", ".mp4", ".webm")
_sidecar_cache = {}


def image_mime(data):
    """Errät den Bildtyp aus den ersten Bytes."""
    if not data:
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:3] == b"GIF":
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"


def _flac_picture(block):
    """Liest ein Bild aus einem FLAC-Bildblock (base64, z. B. bei Ogg/Opus)."""
    try:
        raw = base64.b64decode(block[0] if isinstance(block, (list, tuple)) else block)
        mime_len = int.from_bytes(raw[4:8], "big")
        mime = raw[8:8 + mime_len].decode("utf-8", "ignore")
        pos = 8 + mime_len
        desc_len = int.from_bytes(raw[pos:pos + 4], "big")
        pos += 4 + desc_len + 16   # Beschreibung + Breite/Höhe/Tiefe/Farben
        data_len = int.from_bytes(raw[pos:pos + 4], "big")
        data = raw[pos + 4:pos + 4 + data_len]
        return (data, mime or image_mime(data)) if data else None
    except Exception:
        return None


def embedded_cover(path):
    """Liest ein eingebettetes Cover aus MP3, FLAC, M4A, OGG und WAV."""
    try:
        audio = MutagenFile(str(path))
    except Exception:
        audio = None
    if audio is None:
        try:
            audio = MP3(str(path), ID3=ID3)
        except Exception:
            return None
    try:
        tags = getattr(audio, "tags", None)
        if tags:
            for tag in tags.values():                       # MP3 (APIC), WAV mit ID3
                data = getattr(tag, "data", None)
                if isinstance(tag, APIC) and data:
                    return data, (getattr(tag, "mime", "") or image_mime(data))
            for picture in getattr(audio, "pictures", None) or []:   # FLAC
                data = getattr(picture, "data", None)
                if data:
                    return data, (getattr(picture, "mime", "") or image_mime(data))
            for cover in tags.get("covr") or []:            # M4A / MP4
                data = bytes(cover)
                if data:
                    return data, image_mime(data)
            block = tags.get("metadata_block_picture")      # OGG / OPUS
            if block:
                found = _flac_picture(block)
                if found:
                    return found
    except Exception:
        pass
    return None


def _folder_cover_allowed(folder):
    """Ordnerbild nur für echte Album-Ordner nutzen, nicht für Sammlungen."""
    try:
        audio_files = [p for p in Path(folder).iterdir()
                       if p.is_file() and p.suffix.lower() in AUDIO_EXTS]
    except Exception:
        return False
    if len(audio_files) < 2 or len(audio_files) > 30:
        return False
    artists, albums = set(), set()
    for p in audio_files[:8]:
        artist = album = ""
        try:
            if p.suffix.lower() == ".mp3":
                tags = MP3(str(p), ID3=ID3).tags
                if tags:
                    if 'TPE1' in tags: artist = str(tags['TPE1'].text[0])
                    if 'TALB' in tags: album = str(tags['TALB'].text[0])
            else:
                tags = MutagenFile(str(p)).tags or {}
                if tags.get('artist'): artist = str(tags.get('artist')[0])
                if tags.get('album'): album = str(tags.get('album')[0])
        except Exception:
            pass
        if artist: artists.add(norm_text(artist))
        if album: albums.add(norm_text(album))
    return len(artists) <= 1 and len(albums) <= 1


def sidecar_cover(path):
    """Sucht ein Cover-Bild im Ordner (cover.jpg, folder.jpg, ...)."""
    folder = Path(path).parent
    try:
        stamp = folder.stat().st_mtime_ns
    except Exception:
        return None
    cached = _sidecar_cache.get(str(folder))
    if cached and cached[0] == stamp:
        return cached[1]
    result = None
    try:
        files = {p.name.lower(): p for p in folder.iterdir()
                 if p.is_file() and p.suffix.lower() in IMAGE_EXTS}
        found = None
        for name in COVER_NAMES:
            if name in files:
                found = files[name]
                break
        if found is None and len(files) == 1:
            found = next(iter(files.values()))
        if found is not None and not _folder_cover_allowed(folder):
            found = None
        if found is not None:
            data = found.read_bytes()
            result = (data, image_mime(data)) if data else None
    except Exception:
        result = None
    if len(_sidecar_cache) > 200:
        _sidecar_cache.clear()
    _sidecar_cache[str(folder)] = (stamp, result)
    return result


def find_cover(path):
    """Erst nach einem eingebetteten Cover suchen, dann nach einem Bild im Ordner."""
    return embedded_cover(path) or sidecar_cover(path)


_cover_bytes_cache = {}
_cover_bytes_lock = threading.Lock()
_online_cover_cache = {}
_online_cover_lock = threading.Lock()
_online_cover_sem = threading.Semaphore(4)
_remote_image_cache = {}


def cached_find_cover(path):
    """find_cover mit Cache, damit viele Bilder nicht dieselbe Datei neu lesen."""
    try:
        st = os.stat(path)
        stamp = (st.st_mtime_ns, st.st_size)
    except Exception:
        return None
    key = str(path)
    with _cover_bytes_lock:
        hit = _cover_bytes_cache.get(key)
        if hit and hit[0] == stamp:
            return hit[1]
    found = find_cover(path)
    with _cover_bytes_lock:
        if len(_cover_bytes_cache) > 250:
            _cover_bytes_cache.clear()
        _cover_bytes_cache[key] = (stamp, found)
    return found


def quick_title_artist(path):
    """Liest Titel und Artist schnell aus den Tags (fuer die Online-Coversuche)."""
    base = os.path.splitext(os.path.basename(str(path)))[0]
    title, artist = base, "Unknown Artist"
    try:
        if str(path).lower().endswith('.mp3'):
            audio = MP3(str(path), ID3=ID3)
            tags = audio.tags
            if tags:
                if 'TIT2' in tags: title = str(tags['TIT2'].text[0])
                if 'TPE1' in tags: artist = str(tags['TPE1'].text[0])
        else:
            audio = MutagenFile(str(path))
            tags = getattr(audio, 'tags', None) or {}
            if tags.get('title'): title = str(tags.get('title')[0])
            if tags.get('artist'): artist = str(tags.get('artist')[0])
    except Exception:
        pass
    if not title.strip():
        title = base
    if not artist.strip():
        artist = "Unknown Artist"
    if artist == "Unknown Artist" and title == base and " - " in base:
        left, right = base.split(" - ", 1)
        if left.strip() and right.strip():
            artist, title = left.strip(), right.strip()
    return title, artist


def online_cover_url(path):
    """Sucht ein Cover im Internet, wenn die Datei keins eingebettet hat."""
    title, artist = quick_title_artist(path)
    key = (title.strip().lower(), artist.strip().lower())
    if not key[0]:
        return None
    with _online_cover_lock:
        hit = _online_cover_cache.get(key)
        if hit:
            url, saved_at = hit
            if url or time.time() - saved_at < 300:
                return url
    with _online_cover_sem:
        with _online_cover_lock:
            hit = _online_cover_cache.get(key)
            if hit:
                url, saved_at = hit
                if url or time.time() - saved_at < 300:
                    return url
        url = None
        try:
            url = get_itunes_cover_url(title, artist)
            if not url:
                query = (title + ' ' + ('' if artist.lower() == 'unknown artist' else artist)).strip()
                results = deezer_search(query, limit=3)
                if results:
                    url = results[0].get('artworkUrl100') or None
        except Exception:
            url = None
        with _online_cover_lock:
            if len(_online_cover_cache) > 2000:
                _online_cover_cache.clear()
            _online_cover_cache[key] = (url, time.time())
        return url


def fetch_remote_cover(url):
    """Laedt ein Online-Cover und haelt es im Speicher."""
    if not url:
        return None
    with _cover_bytes_lock:
        cached = _remote_image_cache.get(url)
        if cached:
            return cached
    try:
        response = requests.get(url, timeout=6, headers={'User-Agent': BROWSER_UA})
        if response.status_code != 200:
            return None
        data = response.content
        if not data or len(data) > 8 * 1024 * 1024:
            return None
        mime = response.headers.get('Content-Type', '')
        if not mime.startswith('image/'):
            mime = image_mime(data)
        found = (data, mime)
        with _cover_bytes_lock:
            if len(_remote_image_cache) > 200:
                _remote_image_cache.clear()
            _remote_image_cache[url] = found
        return found
    except Exception:
        return None


_itunes_lock = threading.Lock()
_itunes_last = 0.0
_itunes_block_until = 0.0


def deezer_search(term, limit=15):
    """Ausweichsuche bei Deezer (kostenlos, ohne Keys, selten begrenzt)."""
    try:
        response = requests.get(
            "https://api.deezer.com/search",
            params={"q": term, "limit": max(1, min(int(limit), 25))},
            timeout=8,
        )
        if response.status_code != 200:
            return []
        results = []
        for item in response.json().get("data", []) or []:
            album = item.get("album") or {}
            artist = item.get("artist") or {}
            cover = (album.get("cover_xl") or album.get("cover_big")
                     or album.get("cover_medium") or "")
            if not item.get("title") or not artist.get("name") or not cover:
                continue
            results.append({
                "trackName": item.get("title", ""),
                "artistName": artist.get("name", ""),
                "collectionName": album.get("title", ""),
                "releaseDate": album.get("release_date", ""),
                "artworkUrl100": cover,
                "trackNumber": item.get("track_position", 0),
                "_deezer_album": album.get("id"),
                "_rank": item.get("rank", 0),
            })
        return results
    except Exception:
        return []


def deezer_album_year(album_id):
    try:
        response = requests.get(f"https://api.deezer.com/album/{album_id}", timeout=6)
        if response.status_code == 200:
            return (response.json().get("release_date") or "")[:4]
    except Exception:
        pass
    return ""


def fill_deezer_year(candidate):
    """Deezer liefert das Jahr nur beim Album nach. Einmal nachfragen."""
    if candidate and not candidate.get("releaseDate") and candidate.get("_deezer_album"):
        year = deezer_album_year(candidate["_deezer_album"])
        if year:
            candidate["releaseDate"] = year + "-01-01"
    return candidate


def itunes_search(term, entity="song", limit=10):
    """Sucht bei iTunes. Wenn iTunes blockt, sucht Deezer weiter."""
    global _itunes_last, _itunes_block_until
    now = time.time()
    if now >= _itunes_block_until:
        with _itunes_lock:
            if time.time() < _itunes_block_until:
                return deezer_search(term, limit)
            wait = _itunes_last + 0.6 - time.time()
            if wait > 0:
                time.sleep(wait)
            _itunes_last = time.time()
            try:
                url = f"https://itunes.apple.com/search?term={urllib.parse.quote(term)}&entity={entity}&limit={limit}"
                response = requests.get(url, timeout=6)
                if response.status_code == 200:
                    return response.json().get("results", [])
                if response.status_code in (403, 429):
                    # iTunes begrenzt viele Abfragen. Fuer 90 Sekunden Deezer nutzen.
                    _itunes_block_until = time.time() + 90
            except Exception:
                pass
    return deezer_search(term, limit)


def clean_name(text):
    """Macht aus einem Ordnernamen einen suchbaren Namen."""
    text = re.sub(r'[\(\[][^\)\]]*[\)\]]', ' ', text or '')
    for ch in ('"', '\u201c', '\u201d', '\uff02', "'", '\u2018', '\u2019', '_'):
        text = text.replace(ch, ' ')
    return ' '.join(text.split())


def norm_text(text):
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', (text or '').lower()).split())


def dedupe_key(title, artist=""):
    """Schluessel fuer doppelte Songs: Titel + Haupt-Artist ohne Gross/Klein und Sonderzeichen."""
    def plain(value):
        value = unicodedata.normalize('NFKD', str(value or ''))
        value = ''.join(ch for ch in value if not unicodedata.combining(ch))
        return ''.join(ch for ch in value.lower() if ch.isalnum())

    title_key = plain(title)
    artist_key = plain(str(artist or '').split(',')[0])
    if artist_key == 'unknownartist':
        artist_key = ''
    return title_key, artist_key


def split_filename(stem):
    """Trennt 'Interpret - Titel' aus einem Dateinamen. Gibt (artist, title)."""
    name = clean_name(stem)
    if ' - ' in name:
        left, right = name.split(' - ', 1)
        if left.strip() and right.strip():
            return left.strip(), right.strip()
    return "", name


def itunes_song_info(title, artist, album=""):
    """Sucht einen einzelnen Song bei iTunes. Bevorzugt das bekannte Album."""
    title_key = norm_text(clean_name(title))
    artist_key = norm_text(artist)
    album_key = norm_text(clean_name(album))
    if not title_key:
        return None
    if artist_key in ('', 'unknown', 'unknown artist'):
        artist_key = ''
    if album_key in ('', 'unknown', 'unknown album'):
        album_key = ''

    queries = []
    if artist_key and album_key:
        queries.append(f"{clean_name(title)} {clean_name(artist)} {clean_name(album)}")
    if artist_key:
        queries.append(f"{clean_name(title)} {clean_name(artist)}")
    if album_key:
        queries.append(f"{clean_name(title)} {clean_name(album)}")
    queries.append(clean_name(title))

    best = None
    best_score = -1
    for query in queries:
        for candidate in itunes_search(query, "song", 15):
            if not candidate.get("artworkUrl100"):
                continue
            track_key = norm_text(clean_name(candidate.get("trackName")))
            if not track_key:
                continue
            # Ein bekannter Interpret muss auch passen (schützt vor Cover-Versionen)
            cand_artist = norm_text(candidate.get("artistName"))
            artist_match = bool(artist_key) and (cand_artist == artist_key or
                                                 artist_key in cand_artist or
                                                 cand_artist in artist_key)
            if artist_key and not artist_match:
                continue
            cand_album = norm_text(clean_name(candidate.get("collectionName")))
            title_match = (track_key == title_key or track_key in title_key
                           or title_key in track_key)
            fuzzy_match = False
            if not title_match:
                # Kleine Tippfehler im Titel erlauben, aber nur bei sicherem Artist/Album
                ratio = difflib.SequenceMatcher(None, title_key, track_key).ratio()
                album_strong = bool(album_key and cand_album and
                                    (cand_album == album_key or album_key in cand_album
                                     or cand_album in album_key))
                if ratio >= 0.88 and (artist_match or album_strong):
                    title_match = True
                    fuzzy_match = True
            if not title_match:
                continue
            score = 1
            if track_key == title_key:
                score += 4
            elif not fuzzy_match:
                score += 2
            if artist_match and cand_artist == artist_key:
                score += 3
            if album_key and cand_album:
                # Gleiches Album ist viel besser als eine willkürliche Compilation
                if cand_album == album_key:
                    score += 6
                elif album_key in cand_album or cand_album in album_key:
                    score += 3
                else:
                    score -= 2
            if not artist_key:
                score += min(candidate.get("_rank", 0) / 500000.0, 1.0)
            if score > best_score:
                best = candidate
                best_score = score
        if best is not None and best_score >= 10:
            break
    return fill_deezer_year(best)


def itunes_album_info(folder_name, sample_title="", sample_artist=""):
    """Sucht ein Album zu einem Ordner und liefert Cover, Artist, Jahr und Tracks."""
    folder_key = norm_text(folder_name)
    target_title = norm_text(sample_title)
    has_artist = bool(sample_artist) and sample_artist.lower() not in ("", "unknown", "unknown artist")

    queries = []
    if has_artist:
        queries.append(f"{sample_artist} {folder_name}")
    if target_title and target_title != folder_key:
        queries.append(f"{sample_title} {folder_name}")
    queries.append(folder_name)

    result = None
    best_score = -1
    artist_seen = False

    for query in queries:
        for candidate in itunes_search(query, "song", 10):
            album_key = norm_text(candidate.get("collectionName"))
            if not album_key or not candidate.get("artworkUrl100"):
                continue
            # Der Albumname muss zum Ordner passen, sonst ist der Treffer unsicher
            if not (album_key == folder_key or folder_key in album_key or album_key in folder_key):
                continue

            score = 3
            if target_title and norm_text(candidate.get("trackName")) == target_title:
                score += 3
            if has_artist and norm_text(candidate.get("artistName")) == norm_text(sample_artist):
                score += 3
                artist_seen = True

            if score > best_score:
                result = candidate
                best_score = score

    if result is None:
        return None
    # Wenn der Interpret bekannt ist, muss auch der Interpret passen
    if has_artist and not artist_seen:
        return None
    fill_deezer_year(result)

    album = result.get("collectionName", "")
    artist = result.get("artistName", "")
    artwork = result.get("artworkUrl100", "")
    tracks = [t for t in itunes_search(f"{artist} {album}", "song", 50)
              if norm_text(t.get("collectionName")) == norm_text(album)]
    return {
        "artist": artist,
        "album": album,
        "year": (result.get("releaseDate") or "")[:4],
        "cover": re.sub(r'/100x100bb\.(jpg|png)', r'/600x600bb.\1', artwork),
        "tracks": tracks,
    }

# --- DISCORD MANAGER ---
class DiscordManager:
    """Manages Discord Rich Presence communication in a non-blocking way."""
    def __init__(self, client_id):
        self.client_id = client_id
        self.rpc = None
        self.enabled = False
        self._fallback_image = None
        if client_id and client_id not in ("YOUR_DISCORD_ID", ""):
            self.enabled = True

    def _default_image(self):
        """Öffentliche URL des App-Logos (alt.png), einmal hochgeladen und dann gecacht.

        Ein Asset-Key wie "app_logo" wirkt nur, wenn er im Discord Developer Portal existiert.
        Sonst zeigt Discord ein Fragezeichen statt eines Bildes.
        """
        if self._fallback_image:
            return self._fallback_image
        try:
            logo = BASE_DIR / "ui" / "alt.png"
            if logo.exists():
                self._fallback_image = upload_cover_to_public_host("image/png", logo.read_bytes())
        except:
            pass
        return self._fallback_image or "app_logo"

    def connect(self):
        """Attempts to connect to the Discord client."""
        try:
            if not self.rpc:
                self.rpc = Presence(self.client_id)
                self.rpc.connect()
        except:
            self.rpc = None

    def update(self, title, artist, cover_url=None):
        """Updates the Discord status with optional album cover URL."""
        if not self.enabled: return
        def _th():
            try:
                self.connect()
                if self.rpc:
                    img = normalize_cover_url(cover_url) or self._default_image()
                    resp = self.rpc.update(
                        details=f"🎵 {title}",
                        state=f"by {artist}",
                        large_image=img,
                        large_text="Inferno Media Player",
                        start=time.time()
                    )
                    assets = ((resp or {}).get("data") or {}).get("assets") or {}
                    log_presence(f"sent title={title!r} image={img} discord={assets.get('large_image')}")
                else:
                    log_presence("no RPC connection to Discord")
            except Exception as e:
                log_presence(f"update failed: {type(e).__name__}: {e}")
        threading.Thread(target=_th, daemon=True).start()

# --- MEDIA SERVER ---
class MediaHandler(SimpleHTTPRequestHandler):
    """Handles local file streaming with support for Range requests."""
    def do_GET(self):
        parsed_url = urllib.parse.urlparse(self.path)
        if parsed_url.path == '/cover':
            params = urllib.parse.parse_qs(parsed_url.query)
            file_path = params.get('path', [None])[0]
            if file_path and os.path.isfile(file_path):
                try:
                    found = cached_find_cover(file_path)
                except Exception:
                    found = None
                if not found:
                    try:
                        remote = online_cover_url(file_path)
                        if remote:
                            found = fetch_remote_cover(remote)
                    except Exception:
                        found = None
                if found and found[0]:
                    data, mime = found
                    try:
                        self.send_response(200)
                        self.send_header('Access-Control-Allow-Origin', '*')
                        self.send_header('Content-Type', mime or image_mime(data))
                        self.send_header('Content-Length', str(len(data)))
                        self.send_header('Cache-Control', 'public, max-age=3600')
                        self.end_headers()
                        self.wfile.write(data)
                        return
                    except Exception:
                        pass
            self.send_error(404)
            return
        if parsed_url.path == '/media':
            params = urllib.parse.parse_qs(parsed_url.query)
            file_path = params.get('path', [None])[0]
            if file_path and os.path.exists(file_path):
                file_size = os.path.getsize(file_path)
                range_header = self.headers.get('Range', None)
                byte_start = 0
                byte_end = file_size - 1
                if range_header:
                    range_match = range_header.strip().split('=')[-1]
                    parts = range_match.split('-')
                    if parts[0]: byte_start = int(parts[0])
                    if parts[1]: byte_end = int(parts[1])
                    self.send_response(206)
                    self.send_header('Content-Range', f'bytes {byte_start}-{byte_end}/{file_size}')
                else:
                    self.send_response(200)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Type', 'audio/mpeg' if file_path.endswith('.mp3') else 'video/mp4')
                self.send_header('Content-Length', str(byte_end - byte_start + 1))
                self.send_header('Accept-Ranges', 'bytes')
                self.end_headers()
                with open(file_path, 'rb') as f:
                    f.seek(byte_start)
                    self.wfile.write(f.read(byte_end - byte_start + 1))
                return
        self.send_error(404)
    def log_message(self, format, *args): pass

def start_server():
    """Starts the threaded HTTP server."""
    server = ThreadingHTTPServer(('127.0.0.1', MEDIA_PORT), MediaHandler)
    server.serve_forever()

# --- API FOR FRONTEND ---
class Api:
    def __init__(self):
        self.port = MEDIA_PORT
        self._presence_seq = 0
        self._tag_job = {"state": "idle", "done": 0, "total": 0, "summary": [], "error": ""}
        self._tag_plan = []
        self._config = self.load_config()
        self.current_path = self._config.get("default_path", str(Path.home() / "Music"))
        self._library_cache = None
        self._library_cache_root = None
        self._scan_state = {"running": False, "phase": "idle", "total": 0, "done": 0, "started": 0.0}
        self._scan_lock = threading.Lock()
        self._dl_progress = {"active": False, "stage": "idle", "title": "", "percent": 0.0, "eta": None, "started": 0.0}
        self._dl_lock = threading.Lock()
        
        discord_id = DISCORD_CLIENT_ID or self._config.get("discord_client_id", "YOUR_DISCORD_ID")
        self._discord = DiscordManager(discord_id)

    def load_config(self):
        if not CONFIG_FILE.exists():
            default = {
                "default_path": str(Path.home() / "Music"),
                "discord_client_id": "1471223610315247616",
                "devtools": True,
                "ambient_glow": False,
                "theme_id": "inferno",
                "custom_themes": [],
                "language": "en",
                "disabled_plugins": []
            }
            self.save_config_dict(default)
            return default
        try:
            with open(CONFIG_FILE, 'r', encoding='utf-8') as f:
                cfg = json.load(f)
                if "devtools" not in cfg:
                    cfg["devtools"] = True
                    self.save_config_dict(cfg)
                if "ambient_glow" not in cfg:
                    cfg["ambient_glow"] = False
                    self.save_config_dict(cfg)
                if "theme_id" not in cfg:
                    cfg["theme_id"] = "inferno"
                    self.save_config_dict(cfg)
                if "custom_themes" not in cfg:
                    cfg["custom_themes"] = []
                    self.save_config_dict(cfg)
                if "language" not in cfg:
                    cfg["language"] = "en"
                    self.save_config_dict(cfg)
                if "disabled_plugins" not in cfg:
                    cfg["disabled_plugins"] = []
                    self.save_config_dict(cfg)
                return cfg
        except:
            return {"default_path": str(Path.home() / "Music"), "devtools": True,
                    "ambient_glow": False, "theme_id": "inferno", "custom_themes": [],
                    "language": "en", "disabled_plugins": []}

    def save_config_dict(self, config_dict):
        with open(CONFIG_FILE, 'w', encoding='utf-8') as f:
            json.dump(config_dict, f, indent=4)

    def save_config(self, path):
        self._config["default_path"] = path
        self.save_config_dict(self._config)

    def get_config(self):
        return self._config

    def set_devtools(self, enabled):
        self._config["devtools"] = enabled
        self.save_config_dict(self._config)
        return enabled

    def set_ambient_glow(self, enabled):
        self._config["ambient_glow"] = enabled
        self.save_config_dict(self._config)
        return enabled

    def set_language(self, lang):
        lang = "de" if str(lang or "").lower() == "de" else "en"
        self._config["language"] = lang
        self.save_config_dict(self._config)
        return lang

    @staticmethod
    def _clean_theme_color(value, fallback):
        if isinstance(value, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', value.strip()):
            return value.strip().lower()
        return fallback

    def save_theme(self, theme_id="inferno", custom_themes=None):
        """Speichert das gewaehlte Theme und die selbst erstellten Themes."""
        self._config["theme_id"] = str(theme_id or "inferno")[:64]
        if custom_themes is not None:
            clean = []
            if isinstance(custom_themes, list):
                for item in custom_themes[:20]:
                    if not isinstance(item, dict):
                        continue
                    tid = str(item.get("id") or "").strip()[:64]
                    name = str(item.get("name") or "").strip()[:28]
                    if not tid or not name:
                        continue
                    clean.append({
                        "id": tid,
                        "name": name,
                        "accent": self._clean_theme_color(item.get("accent"), "#ff0000"),
                        "dark": self._clean_theme_color(item.get("dark"), "#050000"),
                    })
            self._config["custom_themes"] = clean
        self.save_config_dict(self._config)
        return {
            "theme_id": self._config.get("theme_id", "inferno"),
            "custom_themes": self._config.get("custom_themes", []),
        }

    def _dl_update(self, stage=None, title=None, percent=None, eta=None, reset=False):
        with self._dl_lock:
            if reset:
                self._dl_progress = {"active": True, "stage": stage or "info", "title": title or "",
                                     "percent": 0.0, "eta": None, "started": time.time()}
                return
            if stage is not None:
                self._dl_progress["stage"] = stage
                if stage != "downloading":
                    self._dl_progress["eta"] = None
            if title is not None:
                self._dl_progress["title"] = title
            if percent is not None:
                self._dl_progress["percent"] = max(0.0, min(100.0, float(percent)))
            if eta is not None:
                self._dl_progress["eta"] = eta

    def _dl_finish(self):
        with self._dl_lock:
            self._dl_progress["active"] = False
            self._dl_progress["stage"] = "done"
            self._dl_progress["percent"] = 100.0
            self._dl_progress["eta"] = None

    def get_download_progress(self):
        with self._dl_lock:
            state = dict(self._dl_progress)
        stage = state.get("stage", "idle")
        active = bool(state.get("active"))
        percent = float(state.get("percent") or 0.0)
        eta = state.get("eta")
        if stage == "downloading" and active:
            if eta is None and percent > 0:
                elapsed = max(time.time() - float(state.get("started") or time.time()), 0.0)
                eta = (elapsed / percent) * (100.0 - percent)
        else:
            eta = None
        return {
            "active": active,
            "stage": stage,
            "title": state.get("title", ""),
            "percent": round(percent, 1),
            "eta": eta,
            "started": state.get("started", 0.0),
        }

    def _progress_hook(self, d):
        status = d.get('status')
        if status == 'downloading':
            percent = None
            try:
                total = d.get('total_bytes') or d.get('total_bytes_estimate')
                if total:
                    percent = (d.get('downloaded_bytes') or 0) / total * 100
            except Exception:
                percent = None
            if percent is None:
                p = str(d.get('_percent_str', '0%')).replace('%', '').strip()
                try:
                    percent = float(p)
                except Exception:
                    percent = 0.0
            self._dl_update(stage='downloading', percent=percent, eta=d.get('eta'))
        elif status == 'finished':
            self._dl_update(stage='converting', percent=100)

    @staticmethod
    def _seconds(value):
        """Macht aus '3:45' oder 225 eine Zahl in Sekunden."""
        if isinstance(value, (int, float)):
            return int(value)
        if isinstance(value, str):
            total = 0
            for part in value.split(':'):
                if part.strip().isdigit():
                    total = total * 60 + int(part)
            return total
        return 0

    @staticmethod
    def _is_video_url(query):
        q = query.lower()
        return q.startswith('http') and ('youtu' in q or 'soundcloud' in q)

    @staticmethod
    def _is_playlist_url(query):
        q = query.lower()
        return ('list=' in q) or ('/playlist' in q) or ('/sets/' in q)

    @staticmethod
    def _is_rate_limit(exc):
        text = str(exc).lower()
        return '429' in text or 'too many requests' in text

    @staticmethod
    def _extract_info_with_cookies(url, opts, download=False):
        """Liest Infos mit Chrome-Cookies, dann mit Opera-Cookies."""
        last_error = None
        for options in _with_cookies(opts):
            for delay in (0, 20):
                if delay:
                    time.sleep(delay)
                try:
                    with yt_dlp.YoutubeDL(options) as ydl:
                        return ydl.extract_info(url, download=download)
                except Exception as exc:
                    last_error = exc
                    if not Api._is_rate_limit(exc):
                        break
        raise last_error

    @staticmethod
    def _download_with_cookies(url, opts):
        """Laedt eine Datei mit Chrome-Cookies, dann mit Opera-Cookies."""
        last_error = None
        for options in _with_cookies(opts):
            for delay in (0, 20):
                if delay:
                    time.sleep(delay)
                try:
                    with yt_dlp.YoutubeDL(options) as ydl:
                        ydl.download([url])
                    return
                except Exception as exc:
                    last_error = exc
                    if not Api._is_rate_limit(exc):
                        break
        raise last_error

    def _song_from_url(self, url):
        """Liefert einen Treffer direkt fuer einen eingefuegten Link."""
        try:
            info = self._extract_info_with_cookies(
                url, {'quiet': True, 'no_warnings': True, 'ffmpeg_location': FFMPEG_PATH})
        except Exception as exc:
            return {"error": str(exc)}
        return [{
            'title': info.get('title', 'Unknown'),
            'url': info.get('webpage_url') or url,
            'duration': self._seconds(info.get('duration')),
            'thumbnail': info.get('thumbnail') or '',
            'artist': info.get('artist') or info.get('creator') or info.get('uploader', ''),
            'album': info.get('album', ''),
        }]

    def _playlist_from_url(self, url):
        """Liefert alle Songs einer Playlist (z.B. YouTube), fuer den Komplett-Download."""
        opts = {
            'quiet': True,
            'no_warnings': True,
            'extract_flat': 'in_playlist',
            'ffmpeg_location': FFMPEG_PATH,
        }
        try:
            info = self._extract_info_with_cookies(url, opts)
        except Exception as exc:
            return {"error": str(exc)}
        entries = []
        for e in info.get('entries') or []:
            if not e:
                continue
            video_id = e.get('id', '')
            entry_url = e.get('url') or e.get('webpage_url') or ''
            if not entry_url.startswith('http'):
                if video_id:
                    entry_url = f"https://www.youtube.com/watch?v={video_id}"
                else:
                    continue
            thumb = e.get('thumbnail') or ''
            if not thumb and video_id:
                thumb = f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg"
            entries.append({
                'title': e.get('title', 'Unknown'),
                'url': entry_url,
                'duration': self._seconds(e.get('duration') or e.get('duration_string')),
                'thumbnail': thumb,
                'artist': e.get('artist') or e.get('channel') or e.get('uploader', ''),
                'album': e.get('album', ''),
            })
        if not entries:
            return {"error": "no entries"}
        return {
            'playlist': True,
            'title': info.get('title') or 'Playlist',
            'entries': entries,
        }

    def search_song(self, query):
        query = (query or '').strip()
        if not query:
            return {"error": "empty search"}
        # Ein eingefuegter Link wird direkt geladen, nicht gesucht
        if self._is_video_url(query):
            if self._is_playlist_url(query):
                return self._playlist_from_url(query)
            return self._song_from_url(query)

        ydl_opts = {
            'quiet': True,
            'no_warnings': True,
            'ffmpeg_location': FFMPEG_PATH,
            'extract_flat': True,
        }
        last_error = ""
        # ytsearch geht immer, ytmusicsearch nur in manchen yt-dlp Versionen
        for target in (f"ytsearch5:{query}", f"ytmusicsearch5:{query}"):
            try:
                info = self._extract_info_with_cookies(target, ydl_opts)
            except Exception as exc:
                last_error = str(exc)
                continue

            entries = []
            for e in info.get('entries') or []:
                url = e.get('url') or e.get('webpage_url', '')
                video_id = e.get('id', '')
                if not url and video_id:
                    url = f"https://music.youtube.com/watch?v={video_id}"
                if not url:
                    continue
                thumb = e.get('thumbnail') or ''
                if not thumb:
                    for t in (e.get('thumbnails') or []):
                        if t.get('url'):
                            thumb = t['url']
                if not thumb and video_id:
                    thumb = f"https://i.ytimg.com/vi/{video_id}/mqdefault.jpg"
                entries.append({
                    'title': e.get('title', 'Unknown'),
                    'url': url,
                    'duration': self._seconds(e.get('duration') or e.get('duration_string')),
                    'thumbnail': thumb,
                    'artist': e.get('artist') or e.get('channel') or e.get('uploader', ''),
                    'album': e.get('album', ''),
                })
            if entries:
                return entries
        return {"error": last_error or "no results"}

    @staticmethod
    def _song_file_key(file_path):
        """Liest Titel und Artist einer Datei fuer die Duplikat-Suche."""
        title = ""
        artist = ""
        try:
            if str(file_path).lower().endswith('.mp3'):
                audio = MP3(file_path, ID3=ID3)
                tags = audio.tags
                if tags:
                    if 'TIT2' in tags:
                        title = str(tags['TIT2'].text[0])
                    if 'TPE1' in tags:
                        artist = str(tags['TPE1'].text[0])
        except Exception:
            pass
        stem = os.path.splitext(os.path.basename(str(file_path)))[0]
        if not title:
            artist_part, title_part = split_filename(stem)
            title = title_part or stem
            if not artist:
                artist = artist_part
        key = dedupe_key(title, artist)
        if not key[0]:
            return None
        return key, file_path

    def _reset_library_cache(self):
        self._library_cache = None
        self._library_cache_root = None

    def _library_index(self):
        """Index aller Songs im Musikordner: Titel-Key -> Liste aus (Artist-Key, Pfad)."""
        root = str(self.current_path)
        if self._library_cache is not None and self._library_cache_root == root:
            return self._library_cache
        index = {}
        try:
            search_path = Path(root)
            if search_path.exists():
                files = [str(f) for f in search_path.rglob('*')
                         if f.is_file() and f.suffix.lower() in AUDIO_EXTS]
                with ThreadPoolExecutor(max_workers=8) as executor:
                    futures = [executor.submit(self._song_file_key, fp) for fp in files]
                    for fut in as_completed(futures):
                        try:
                            result = fut.result()
                        except Exception:
                            continue
                        if result:
                            (title_key, artist_key), path = result
                            index.setdefault(title_key, []).append((artist_key, path))
        except Exception:
            pass
        self._library_cache = index
        self._library_cache_root = root
        return index

    def _find_existing_song(self, title, artist):
        """Sucht einen Song in der Bibliothek. Gibt seinen Pfad oder None zurueck."""
        title_key, artist_key = dedupe_key(title, artist)
        if not title_key:
            return None
        for existing_artist, path in (self._library_index().get(title_key) or []):
            if artist_key and existing_artist and artist_key != existing_artist:
                continue
            if os.path.exists(path):
                return path
        return None

    def _remember_library_song(self, title, artist, path):
        """Traegt einen neuen Download in den Index ein."""
        if self._library_cache is None:
            return
        title_key, artist_key = dedupe_key(title, artist)
        if not title_key:
            return
        entries = self._library_cache.setdefault(title_key, [])
        if not any(os.path.normcase(p) == os.path.normcase(path) for _, p in entries):
            entries.append((artist_key, path))

    def download_track(self, yt_url, use_spotify=False):
        self._dl_update(stage='info', title='', reset=True)
        try:
            info = self._extract_info_with_cookies(yt_url, {'quiet': True, 'no_warnings': True, 'ffmpeg_location': FFMPEG_PATH})
            title = info.get('title', 'Unknown')
            artist = info.get('artist') or info.get('channel') or info.get('uploader', 'Unknown Artist')
            album = info.get('album', '')
            self._dl_update(stage='checking', title=title)
            # Song schon in der Bibliothek? Dann nichts doppelt laden.
            existing = self._find_existing_song(title, artist)
            if existing:
                self._dl_finish()
                return {"status": "success", "filename": os.path.splitext(os.path.basename(existing))[0],
                        "path": existing, "linked": True}
            clean_name = "".join([c for c in title if c.isalnum() or c in (' ', '.', '_')]).strip()
            temp_path = os.path.join(self.current_path, clean_name)
            final_path = temp_path + ".mp3"
            ydl_opts = {
                'format': 'bestaudio/best',
                'outtmpl': temp_path,
                'progress_hooks': [self._progress_hook],
                'postprocessors': [
                    {'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3', 'preferredquality': '192'},
                    {'key': 'FFmpegMetadata', 'add_metadata': True},
                ],
                'writethumbnail': True,
                'quiet': True,
                'no_warnings': True,
                'ffmpeg_location': FFMPEG_PATH,
            }
            self._dl_update(stage='downloading', title=title, percent=0)
            self._download_with_cookies(yt_url, ydl_opts)
            self._dl_update(stage='converting', title=title)

            thumb_path = None
            for ext in ['.webp', '.jpg', '.png', '.jpeg']:
                tp = temp_path + ext
                if os.path.exists(tp):
                    thumb_path = tp
                    break

            self._dl_update(stage='tagging', title=title)
            self._apply_tags(final_path, title, artist, album, thumb_path)
            self._remember_library_song(title, artist, final_path)

            if thumb_path:
                try: os.remove(thumb_path)
                except: pass

            self._dl_finish()
            return {"status": "success", "filename": clean_name, "path": final_path}
        except Exception as e:
            self._dl_finish()
            return {"status": "error", "message": str(e)}

    def _apply_tags(self, file_path, yt_title, artist="Unknown Artist", album="", thumb_path=None,
                    cover_data=None, cover_mime=None):
        try:
            try:
                audio = MP3(file_path, ID3=ID3)
            except ID3NoHeaderError:
                # Frisch geladene Datei hat noch keine ID3-Tags
                audio = MP3(file_path)
                audio.add_tags()
            if audio.tags is None:
                audio.add_tags()
            audio.tags.add(TIT2(encoding=3, text=yt_title))
            audio.tags.add(TPE1(encoding=3, text=artist))
            audio.tags.add(TALB(encoding=3, text=album or "Inferno Downloads"))
            if thumb_path and not cover_data:
                with open(thumb_path, 'rb') as f:
                    cover_data = f.read()
                cover_mime = ("image/jpeg" if thumb_path.endswith(('.jpg', '.jpeg'))
                              else "image/png" if thumb_path.endswith('.png') else "image/webp")
            if cover_data:
                audio.tags.add(APIC(encoding=3, mime=cover_mime or 'image/jpeg', type=3, desc='Cover', data=cover_data))
            audio.save()
        except: pass

    def get_local_url(self, file_path):
        return f"http://127.0.0.1:{self.port}/media?path={urllib.parse.quote(str(file_path))}"

    def select_folder(self):
        root = tk.Tk(); root.withdraw()
        path = filedialog.askdirectory()
        root.destroy()
        if path:
            self.current_path = path
            self._reset_library_cache()
            self.save_config(path)
            return self.scan_folder(path)
        return None

    def scan_folder(self, folder_path_str=None):
        search_path = Path(folder_path_str if folder_path_str else self.current_path)
        files_list = []
        exts = ('.mp3', '.ogg', '.wav', '.mp4', '.webm')
        with self._scan_lock:
            self._scan_state = {"running": True, "phase": "listing", "total": 0, "done": 0, "started": time.time()}
        try:
            if not search_path.exists(): return []
            all_files = []
            for file in search_path.rglob('*'):
                if file.suffix.lower() in exts:
                    all_files.append(str(file.absolute()))
                    with self._scan_lock:
                        self._scan_state["total"] = len(all_files)
            with self._scan_lock:
                self._scan_state["phase"] = "loading"
                self._scan_state["total"] = len(all_files)
            with ThreadPoolExecutor(max_workers=8) as executor:
                fut_map = {executor.submit(self._scan_single, fp): fp for fp in all_files}
                for fut in as_completed(fut_map):
                    try:
                        result = fut.result()
                        if result:
                            files_list.append(result)
                    except:
                        pass
                    with self._scan_lock:
                        self._scan_state["done"] += 1
        except: pass
        finally:
            with self._scan_lock:
                self._scan_state["running"] = False
                self._scan_state["phase"] = "idle"
        return sorted(files_list, key=lambda x: x['name'])

    def get_scan_progress(self):
        with self._scan_lock:
            state = dict(self._scan_state)
        running = bool(state.get("running"))
        total = int(state.get("total") or 0)
        done = int(state.get("done") or 0)
        if total > 0:
            done = min(done, total)
        remaining = max(total - done, 0) if total > 0 else 0
        eta = None
        if running and total > 0 and done > 0:
            elapsed = max(time.time() - float(state.get("started") or time.time()), 0.0)
            eta = (elapsed / done) * remaining
        return {
            "running": running,
            "phase": state.get("phase", "idle"),
            "total": total,
            "done": done,
            "remaining": remaining,
            "eta": eta,
        }

    def _scan_single(self, file_path):
        try:
            meta = self.get_metadata(file_path, update_discord=False, embed_cover=False)
            has_cover = meta.pop("_has_cover", False)
            try:
                modified = os.path.getmtime(file_path)
            except:
                modified = 0
            return {
                "name": meta["title"],
                "artist": meta["artist"],
                "album": meta["album"],
                "path": file_path,
                "cover": self.get_cover_url(file_path),
                "has_cover": has_cover,
                "duration": meta["duration"],
                "modified": modified,
                "filename": str(Path(file_path).name)
            }
        except:
            return None

    def get_cover_url(self, file_path):
        return f"http://127.0.0.1:{self.port}/cover?path={urllib.parse.quote(str(file_path))}"

    def get_metadata(self, file_path, update_discord=True, embed_cover=True):
        path_str = file_path
        base_name = os.path.splitext(os.path.basename(path_str))[0]
        metadata = {
            "path": self.get_local_url(path_str), 
            "title": base_name, 
            "artist": "Unknown Artist", 
            "album": "Unknown Album", 
            "cover": "", 
            "cover_url": self.get_cover_url(path_str),
            "duration": 0, 
            "type": "audio",
            "sp_cover": ""
        }
        raw_cover_data = None
        cover_mime = None
        try:
            if path_str.lower().endswith(('.mp4', '.webm')):
                metadata["type"] = "video"
                m = MutagenFile(path_str)
                if m: metadata["duration"] = m.info.length
            elif path_str.lower().endswith('.mp3'):
                audio = MP3(path_str, ID3=ID3)
                metadata["duration"] = audio.info.length
                if audio.tags:
                    if 'TIT2' in audio.tags: metadata["title"] = str(audio.tags['TIT2'].text[0])
                    if 'TPE1' in audio.tags: metadata["artist"] = str(audio.tags['TPE1'].text[0])
                    if 'TALB' in audio.tags: metadata["album"] = str(audio.tags['TALB'].text[0])
                    for tag in audio.tags.values():
                        if isinstance(tag, APIC):
                            if embed_cover:
                                b64 = base64.b64encode(tag.data).decode('utf-8')
                                metadata["cover"] = f"data:{tag.mime};base64,{b64}"
                            else:
                                metadata["_has_cover"] = True
                            
                            # Wir sichern die Bytes, um sie erst beim Abspielen hochzuladen
                            raw_cover_data = tag.data
                            cover_mime = tag.mime
                            break
            
            # Cover auch finden, wenn es nicht als MP3-APIC-Frame gespeichert ist
            if raw_cover_data is None:
                found_cover = find_cover(path_str)
                if found_cover:
                    raw_cover_data, cover_mime = found_cover
                    if embed_cover:
                        metadata["cover"] = (f"data:{cover_mime};base64,"
                                             f"{base64.b64encode(raw_cover_data).decode('utf-8')}")
                    else:
                        metadata["_has_cover"] = True

            # Dateien ohne Tags: "Interpret - Titel" aus dem Dateinamen lesen
            if metadata["artist"] == "Unknown Artist" and metadata["title"] == base_name and " - " in base_name:
                artist_part, title_part = base_name.split(" - ", 1)
                if artist_part.strip() and title_part.strip():
                    metadata["artist"] = artist_part.strip()
                    metadata["title"] = title_part.strip()

            # Wichtig: Der Upload und die Websuche laufen im Hintergrund, damit der Song sofort startet
            if update_discord:
                self._push_presence(metadata, raw_cover_data, cover_mime)

        except: pass
        return metadata

    def _push_presence(self, metadata, raw_cover_data, cover_mime):
        """Sucht das Cover und meldet den Titel an Discord, ohne das Abspielen zu blockieren."""
        self._presence_seq += 1
        seq = self._presence_seq
        title = metadata.get("title", "")
        artist = metadata.get("artist", "")

        def _work():
            try:
                cover_url = None
                if raw_cover_data:
                    cover_data, cover_type = presence_cover_jpeg(raw_cover_data, cover_mime or "image/jpeg")
                    cover_url = upload_cover_to_public_host(cover_type, cover_data)
                if not cover_url:
                    cover_url = get_itunes_cover_url(title, artist)
                # Wenn inzwischen ein anderes Lied läuft, diesen Treffer verwerfen
                if seq != self._presence_seq:
                    return
                self._discord.update(title, artist, cover_url)
            except:
                pass

        threading.Thread(target=_work, daemon=True).start()

    def show_in_folder(self, path):
        if platform.system() == "Windows": subprocess.run(['explorer', '/select,', os.path.normpath(path)])
        elif platform.system() == "Darwin": subprocess.run(['open', '-R', path])
        else: subprocess.run(['xdg-open', os.path.dirname(path)])
        return True
        
    def get_radio_metadata(self, url):
        """Extracts ICY metadata from a live stream."""
        try:
            headers = {'Icy-MetaData': '1'}
            response = requests.get(url, headers=headers, stream=True, timeout=3)
            metaint = int(response.headers.get('icy-metaint', 0))
            station_name = response.headers.get('icy-name', 'Web Radio')
            
            # Liest das konfigurierte Sender-Logo aus stations_config.json aus
            stations = self.get_default_radios()
            station_image = "app_logo"
            for s in stations:
                if s.get("url") == url:
                    station_image = s.get("image", "app_logo")
                    station_name = s.get("name", station_name)
                    break
            
            title = "Live Stream"
            if metaint > 0:
                stream = response.raw
                stream.read(metaint)
                metadata_len = ord(stream.read(1)) * 16
                if metadata_len > 0:
                    raw_metadata = stream.read(metadata_len).decode('utf-8', errors='ignore')
                    match = re.search(r"StreamTitle='([^']*)';", raw_metadata)
                    if match:
                        title = match.group(1)
                        
            return {"title": title, "station": station_name, "cover": station_image, "sp_cover": station_image}
        except:
            stations = self.get_default_radios()
            station_image = "app_logo"
            station_name = "Inferno Stream"
            for s in stations:
                if s.get("url") == url:
                    station_image = s.get("image", "app_logo")
                    station_name = s.get("name", "Web Radio")
                    break
            return {"title": "Live Radio", "station": station_name, "cover": station_image, "sp_cover": station_image}

    def get_default_radios(self):
        """Returns a list of default radio stations loaded from json."""
        return load_stations()
    
    def update_radio_discord(self, title, station):
        """Updates Discord Rich Presence specifically for Radio streams."""
        stations = self.get_default_radios()
        station_image = "app_logo"
        for s in stations:
            if s.get("name") == station or s.get("url") == station:
                station_image = s.get("image", "app_logo")
                break
        if self._discord:
            self._discord.update(title, f"Listening to {station}", station_image)

    def start_folder_watch(self):
        """Start a background thread that polls the media folder for changes."""
        def _watcher():
            last_scan = set()
            while True:
                time.sleep(5)
                try:
                    exts = ('.mp3', '.ogg', '.wav', '.mp4', '.webm')
                    current = set()
                    for f in Path(self.current_path).rglob('*'):
                        if f.suffix.lower() in exts:
                            current.add(str(f.absolute()))
                    if current != last_scan:
                        if last_scan:  # Skip first scan (already loaded)
                            if window:
                                try:
                                    window.evaluate_js('refreshPlaylist({ silent: true })')
                                except:
                                    pass
                        last_scan = current
                except:
                    pass

        t = threading.Thread(target=_watcher, daemon=True)
        t.start()

    def start_plugin_watch(self):
        """Watch the plugins directory for changes and auto-reload."""
        plugins_dir = Path(__file__).parent / "plugins"
        if not plugins_dir.exists():
            plugins_dir.mkdir()

        def _watcher():
            last_mtimes = {}
            while True:
                time.sleep(3)
                try:
                    current = {}
                    for f in plugins_dir.glob("*.js"):
                        current[f.name] = f.stat().st_mtime
                    if current != last_mtimes:
                        if last_mtimes:  # Skip first check
                            if window:
                                try:
                                    window.evaluate_js('reloadPlugins()')
                                except:
                                    pass
                        last_mtimes = current
                except:
                    pass

        t = threading.Thread(target=_watcher, daemon=True)
        t.start()

    def get_plugins(self):
        """Scans the plugins directory for enabled JS plugins."""
        plugins_dir = Path(__file__).parent / "plugins"
        if not plugins_dir.exists():
            plugins_dir.mkdir()
        disabled = set(self._config.get("disabled_plugins") or [])
        plugins = []
        for file in sorted(plugins_dir.glob("*.js")):
            if file.name in disabled:
                continue
            try:
                with open(file, "r", encoding="utf-8") as f:
                    plugins.append({"name": file.name, "code": f.read()})
            except: pass
        return plugins

    def get_plugin_list(self):
        """Liste aller Plugins (JS und Python) mit Aktiv-Status."""
        plugins_dir = Path(__file__).parent / "plugins"
        if not plugins_dir.exists():
            plugins_dir.mkdir()
        disabled = set(self._config.get("disabled_plugins") or [])
        result = []
        for file in sorted(plugins_dir.glob("*.js")):
            result.append({"name": file.name, "enabled": file.name not in disabled})
        for file in sorted(plugins_dir.glob("*.py")):
            if file.name.startswith("_"):
                continue
            result.append({"name": file.name, "enabled": file.name not in disabled})
        return result

    def set_plugin_enabled(self, name, enabled):
        """Aktiviert oder deaktiviert ein Plugin und speichert das in config.json."""
        script = _plugin_script(name)
        if not script or not script.is_file():
            return False
        disabled = [p for p in (self._config.get("disabled_plugins") or []) if p != name]
        if enabled:
            if script.suffix.lower() == ".py":
                start_plugin_process(name)
        else:
            disabled.append(name)
            if script.suffix.lower() == ".py":
                stop_plugin_process(name)
        self._config["disabled_plugins"] = disabled
        self.save_config_dict(self._config)
        return True

# --- FAVOURITES API ---

    def load_favourites(self):
        """Loads all custom playlists from the JSON file."""
        if not FAV_FILE.exists():
            return []
        try:
            with open(FAV_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            return []

    def save_favourites_list(self, fav_list):
        """Saves the entire list of favourites to the JSON file."""
        FAV_FILE.parent.mkdir(parents=True, exist_ok=True)
        with open(FAV_FILE, 'w', encoding='utf-8') as f:
            json.dump(fav_list, f, indent=4)
        return True

    def load_history(self):
        """Laedt die Hoerhistorie fuer die Vorschlags-Playlists."""
        if not HISTORY_FILE.exists():
            return {"plays": {}}
        try:
            with open(HISTORY_FILE, 'r', encoding='utf-8') as f:
                data = json.load(f)
            if isinstance(data, dict) and isinstance(data.get("plays"), dict):
                return {"plays": data["plays"]}
        except:
            pass
        return {"plays": {}}

    def save_history(self, history):
        """Speichert die Hoerhistorie (Pfad -> Anzahl und letzter Zeitpunkt)."""
        try:
            plays = history.get("plays") if isinstance(history, dict) else {}
            if not isinstance(plays, dict):
                plays = {}
            clean = {}
            for path, entry in list(plays.items())[:5000]:
                if not isinstance(path, str) or not isinstance(entry, dict):
                    continue
                try:
                    count = int(entry.get("count", 0))
                    last = int(entry.get("last", 0))
                except:
                    continue
                if count > 0:
                    clean[path] = {"count": count, "last": last}
            with open(HISTORY_FILE, 'w', encoding='utf-8') as f:
                json.dump({"plays": clean}, f, indent=2, ensure_ascii=False)
            return True
        except:
            return False

    def select_fav_image(self):
        """Opens a file dialog to pick a cover image for a playlist."""
        root = tk.Tk(); root.withdraw()
        path = filedialog.askopenfilename(filetypes=[("Image files", "*.jpg *.jpeg *.png *.webp")])
        root.destroy()
        if path:
            with open(path, "rb") as img_file:
                return f"data:image/png;base64,{base64.b64encode(img_file.read()).decode('utf-8')}"
        return None

    def save_stations(self, stations):
        """Saves the radio stations list to stations_config.json."""
        try:
            with open(STATIONS_FILE, 'w', encoding='utf-8') as f:
                json.dump(stations, f, indent=4)
            return True
        except:
            return False

    def select_image_file(self):
        """Opens a file dialog and returns the selected image as base64 data URL."""
        root = tk.Tk(); root.withdraw()
        path = filedialog.askopenfilename(filetypes=[("Image files", "*.jpg *.jpeg *.png *.webp")])
        root.destroy()
        if path:
            with open(path, "rb") as img_file:
                return f"data:image/png;base64,{base64.b64encode(img_file.read()).decode('utf-8')}"
        return None

    # --- NUTZER-ALBEN ---

    def load_albums(self):
        """Laedt die selbst gebauten Alben."""
        if not ALBUMS_FILE.exists():
            return []
        try:
            with open(ALBUMS_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
        except:
            return []

    def save_albums_list(self, albums):
        """Speichert die Liste der selbst gebauten Alben."""
        try:
            with open(ALBUMS_FILE, 'w', encoding='utf-8') as f:
                json.dump(albums or [], f, indent=4, ensure_ascii=False)
            return True
        except:
            return False

    # --- LAUFENDER DOWNLOAD (fuer Fortsetzen nach Neustart) ---

    def load_pending_download(self):
        """Laedt den zuletzt gespeicherten Download-Job."""
        if not PENDING_DOWNLOAD_FILE.exists():
            return {}
        try:
            with open(PENDING_DOWNLOAD_FILE, 'r', encoding='utf-8') as f:
                data = json.load(f)
            return data if isinstance(data, dict) else {}
        except:
            return {}

    def save_pending_download(self, job):
        """Speichert den Download-Job sicher ueber eine temporaere Datei."""
        try:
            PENDING_DOWNLOAD_FILE.parent.mkdir(parents=True, exist_ok=True)
            tmp = PENDING_DOWNLOAD_FILE.with_suffix(".tmp")
            with open(tmp, 'w', encoding='utf-8') as f:
                json.dump(job or {}, f, indent=4, ensure_ascii=False)
            os.replace(tmp, PENDING_DOWNLOAD_FILE)
            return True
        except:
            return False

    def clear_pending_download(self):
        """Loescht den Download-Job nach dem Abschluss."""
        try:
            if PENDING_DOWNLOAD_FILE.exists():
                PENDING_DOWNLOAD_FILE.unlink()
            return True
        except:
            return False

    def select_album_cover(self):
        """Bild fuer ein Album waehlen, zurueck kommt eine data URL."""
        root = tk.Tk(); root.withdraw()
        path = filedialog.askopenfilename(filetypes=[("Image files", "*.jpg *.jpeg *.png *.webp")])
        root.destroy()
        if not path:
            return None
        return image_file_data_url(path)

    def download_album_track(self, yt_url, title, artist, album, cover=None):
        """Laedt einen Song und schreibt Albumname, Artist und Album-Cover in die Datei."""
        self._dl_update(stage='info', title=title or '', reset=True)
        try:
            if not yt_url:
                self._dl_finish()
                return {"status": "error", "message": "no url"}
            self._dl_update(stage='checking', title=title or '')
            # Song schon in einem anderen Album? Dann nur verlinken, nicht neu laden.
            existing = self._find_existing_song(title, artist)
            if existing:
                self._dl_finish()
                return {"status": "success", "path": existing,
                        "title": title or os.path.splitext(os.path.basename(existing))[0],
                        "linked": True}
            name = "".join(c for c in (title or 'Unknown') if c.isalnum() or c in (' ', '.', '_')).strip()
            if not name:
                name = "track"
            base = os.path.join(self.current_path, name)
            if os.path.exists(base + ".mp3"):
                base = base + " " + time.strftime("%Y%m%d-%H%M%S")
            final_path = base + ".mp3"
            ydl_opts = {
                'format': 'bestaudio/best',
                'outtmpl': base,
                'quiet': True,
                'no_warnings': True,
                'ffmpeg_location': FFMPEG_PATH,
                'progress_hooks': [self._progress_hook],
                'postprocessors': [
                    {'key': 'FFmpegExtractAudio', 'preferredcodec': 'mp3', 'preferredquality': '192'},
                ],
            }
            self._dl_update(stage='downloading', title=title or '', percent=0)
            self._download_with_cookies(yt_url, ydl_opts)
            self._dl_update(stage='converting', title=title or '')
            if not os.path.exists(final_path):
                self._dl_finish()
                return {"status": "error", "message": "download failed"}
            cover_data, cover_mime = cover_from_data_url(cover)
            self._dl_update(stage='tagging', title=title or '')
            self._apply_tags(final_path, title or name, artist or 'Unknown Artist',
                             album or 'Inferno Downloads', None, cover_data, cover_mime)
            self._remember_library_song(title or name, artist or 'Unknown Artist', final_path)
            self._dl_finish()
            return {"status": "success", "path": final_path, "title": title or name, "linked": False}
        except Exception as e:
            self._dl_finish()
            return {"status": "error", "message": str(e)}
    
    
    # --- ALBUM DATEN AUTOMATISCH ERGAENZEN ---

    def _read_album_gaps(self, files):
        """Liest die Tags und sagt, welche Felder fehlen."""
        entries = []
        for path in files:
            entry = {"path": str(path), "title": "", "artist": "", "album": "", "year": "", "cover": False}
            try:
                audio = MP3(path, ID3=ID3)
                tags = audio.tags
                if tags:
                    if 'TIT2' in tags: entry["title"] = str(tags['TIT2'].text[0])
                    if 'TPE1' in tags: entry["artist"] = str(tags['TPE1'].text[0])
                    if 'TALB' in tags: entry["album"] = str(tags['TALB'].text[0])
                    if 'TDRC' in tags: entry["year"] = str(tags['TDRC'].text[0])[:4]
                    entry["cover"] = any(isinstance(t, APIC) for t in tags.values())
            except:
                pass
            # Nur ein eingebettetes Cover zaehlt. Ein Ordnerbild gilt nicht
            # fuer alle Songs (z. B. in einem Genre-Ordner).
            if not entry["cover"]:
                entry["cover"] = bool(embedded_cover(path))
            entry["needs"] = (
                not entry["title"] or not entry["album"] or
                entry["album"].lower() == "unknown album" or
                not entry["artist"] or entry["artist"].lower() == "unknown artist" or
                not entry["cover"] or not entry["year"]
            )
            entries.append(entry)
        return entries

    def _plan_for_folder(self, folder, files):
        """Macht einen Plan für einen Album-Ordner."""
        entries = self._read_album_gaps(files)
        if not any(e["needs"] for e in entries):
            return None

        folder_name = clean_name(Path(folder).name)

        # Ordner mit vielen Interpreten oder Alben sind Sammlungen, keine Alben
        known_artists = {norm_text(e["artist"]): e["artist"] for e in entries
                         if e["artist"] and e["artist"].lower() != "unknown artist"}
        known_albums = {norm_text(e["album"]): e["album"] for e in entries
                        if e["album"] and e["album"].lower() != "unknown album"}
        # Nur ein Teil der Dateien im Ordner gewaehlt? Dann keine Album-Suche
        # ueber den Ordnernamen (z. B. zwei Songs aus einem Genre-Ordner).
        try:
            direct_audio = [p for p in Path(folder).iterdir()
                            if p.is_file() and p.suffix.lower() in AUDIO_EXTS]
        except Exception:
            direct_audio = entries
        if (len(known_artists) > 1 or len(known_albums) > 1 or len(entries) > 40
                or len(direct_audio) > len(entries)):
            return {"folder": folder_name, "path": folder, "found": False, "mixed": True,
                    "files": len(entries)}

        # Album- und Artist-Tags aus den Dateien haben Vorrang vor dem Ordnernamen
        artist_hint = next(iter(known_artists.values())) if known_artists else entries[0]["artist"]
        album_hint = next(iter(known_albums.values())) if known_albums else folder_name
        if not known_albums and " - " in folder_name:
            left, right = folder_name.split(" - ", 1)
            if left.strip() and right.strip():
                artist_hint = left.strip()
                album_hint = right.strip()

        info = itunes_album_info(album_hint,
                                 entries[0]["title"] or Path(entries[0]["path"]).stem,
                                 artist_hint)
        if not info:
            return {"folder": folder_name, "path": folder, "found": False, "files": len(entries)}

        by_name = {}
        for track in info["tracks"]:
            name = norm_text(clean_name(track.get("trackName")))
            if name:
                by_name[name] = track

        changes = []
        for entry in entries:
            current = norm_text(entry["title"]) or norm_text(Path(entry["path"]).stem)
            match = by_name.get(current)
            if not match:
                for name, track in by_name.items():
                    if current and (current in name or name in current):
                        match = track
                        break
            title_is_filename = norm_text(entry["title"]) == norm_text(Path(entry["path"]).stem)
            changes.append({
                "path": entry["path"],
                "title": (match or {}).get("trackName", "") if (not entry["title"] or title_is_filename) else "",
                "artist": info["artist"],
                "album": info["album"],
                "year": info["year"],
                "track": (match or {}).get("trackNumber", 0),
                "cover": info["cover"],
                "needs_cover": not entry["cover"],
            })

        return {
            "folder": folder_name, "path": folder, "found": True,
            "album": info["album"], "artist": info["artist"], "year": info["year"],
            "cover": info["cover"], "files": changes,
        }

    def _plan_for_song(self, path):
        """Macht einen Plan für eine einzelne Datei (kein komplettes Album)."""
        entry = self._read_album_gaps([path])[0]
        if not entry["needs"]:
            return None

        stem = Path(path).stem
        file_artist, file_title = split_filename(stem)
        tag_title = entry["title"]
        tag_artist = entry["artist"]

        title_missing = (not tag_title or
                         norm_text(tag_title) in (norm_text(stem), norm_text(file_title)))
        artist_missing = not tag_artist or tag_artist.lower() == "unknown artist"
        album_missing = not entry["album"] or entry["album"].lower() == "unknown album"

        search_title = file_title if title_missing else tag_title
        search_artist = file_artist if artist_missing else tag_artist
        if not search_title:
            return None
        # Kein Artist in der Datei? Dann den Ordnernamen "Interpret - Album" fragen
        if not search_artist:
            parent_artist, _parent_album = split_filename(Path(path).parent.name)
            if parent_artist:
                search_artist = parent_artist

        search_album = entry["album"] if not album_missing else ""
        candidate = itunes_song_info(search_title, search_artist, search_album)
        # Dateiname mit Tracknummer: "08 Titel" ohne Treffer noch ohne Nummer versuchen
        if not candidate and re.match(r'^\d{1,2}\s+', search_title):
            retry_title = re.sub(r'^\d{1,2}\s+', '', search_title).strip()
            if retry_title:
                candidate = itunes_song_info(retry_title, search_artist, search_album)
        if not candidate:
            return {"folder": stem, "song": True, "found": False, "files": 0}

        change = {
            "path": str(path),
            "title": candidate.get("trackName", "") if title_missing else "",
            "artist": candidate.get("artistName", "") if artist_missing else "",
            "album": candidate.get("collectionName", "") if album_missing else "",
            "year": (candidate.get("releaseDate") or "")[:4] if not entry["year"] else "",
            "cover": re.sub(r'/100x100bb\.(jpg|png)', r'/600x600bb.\1',
                            candidate.get("artworkUrl100", "")),
            "needs_cover": not entry["cover"],
        }
        # Nichts zu tun? Dann kein Treffer melden
        if not any(change[k] for k in ("title", "artist", "album", "year")) and \
                not (change["needs_cover"] and change["cover"]):
            return None

        return {
            "folder": stem, "song": True, "found": True,
            "title": change["title"] or entry["title"] or stem,
            "album": change["album"] or entry["album"],
            "artist": change["artist"] or entry["artist"],
            "year": change["year"] or entry["year"],
            "cover": change["cover"], "files": [change],
        }

    def pick_tag_files(self, mode="files"):
        """Oeffnet einen Auswahl-Dialog. mode: 'files' oder 'folders'."""
        try:
            target = webview.windows[0] if webview.windows else window
            dialog = getattr(webview, "FileDialog", None)
            if dialog is not None:
                kind = dialog.OPEN if mode == "files" else dialog.FOLDER
            else:
                kind = webview.OPEN_DIALOG if mode == "files" else webview.FOLDER_DIALOG
            file_types = ('Music (*.mp3;*.MP3)',) if mode == "files" else ()
            result = target.create_file_dialog(kind, directory=self.current_path,
                                              allow_multiple=True, file_types=file_types)
        except Exception as exc:
            return {"paths": [], "error": str(exc)}
        if not result:
            return {"paths": []}
        if isinstance(result, str):
            result = [result]
        return {"paths": [str(p) for p in result]}

    def start_tag_preview(self, mode="all", paths=None):
        """Startet die Suche nach fehlenden Album-Daten im Hintergrund.

        mode 'all' = ganzer Musikordner, sonst gewaehlte Dateien/Ordner.
        """
        if self._tag_job.get("state") == "running":
            return {"state": "running"}
        paths = paths or []
        use_paths = mode != "all"
        if use_paths and not paths:
            # Nichts ausgewaehlt: nicht heimlich alle Ordner scannen
            self._tag_plan = []
            self._tag_job = {"state": "error", "done": 0, "total": 0, "summary": [],
                             "error": "nothing selected"}
            return {"state": "error", "error": "nothing selected"}
        self._tag_job = {"state": "running", "done": 0, "total": 0, "summary": [], "error": ""}
        self._tag_plan = []

        def _work():
            job = self._tag_job
            try:
                files = []
                if use_paths:
                    for raw in paths:
                        target = Path(str(raw))
                        if target.is_dir():
                            files.extend(f for f in target.rglob('*') if f.suffix.lower() == '.mp3')
                        elif target.is_file() and target.suffix.lower() == '.mp3':
                            files.append(target)
                else:
                    files = [f for f in Path(self.current_path).rglob('*') if f.suffix.lower() == '.mp3']

                folders = {}
                for file in files:
                    folders.setdefault(str(file.parent), []).append(file)
                job["total"] = len(folders)
                job["phase"] = "folders"

                plan = []
                summary = []
                loose_songs = []
                for folder, files in folders.items():
                    item = self._plan_for_folder(folder, files)
                    job["done"] += 1
                    if not item:
                        continue
                    if item["found"]:
                        plan.append(item)
                        summary.append({
                            "folder": item["folder"], "found": True, "album": item["album"],
                            "artist": item["artist"], "year": item["year"], "cover": item["cover"],
                            "count": len(item["files"]),
                        })
                    elif item.get("mixed"):
                        summary.append({"folder": item["folder"], "found": False,
                                        "mixed": True, "count": item["files"]})
                        loose_songs.extend(files)
                    else:
                        summary.append({"folder": item["folder"], "found": False, "count": item["files"]})
                        loose_songs.extend(files)

                # Danach jede Datei einzeln suchen (gemischte Ordner, keine Album-Treffer)
                job["phase"] = "songs"
                job["done"] = len(folders)
                songs = loose_songs[:1500 if use_paths else 400]
                job["song_done"] = 0
                job["song_total"] = len(songs)
                checked = len(summary)

                if songs:
                    import time as _time
                    from concurrent.futures import ThreadPoolExecutor, as_completed
                    # Mehrere Abfragen gleichzeitig, damit der Scan nicht zu lange dauert
                    deadline = _time.time() + 240
                    with ThreadPoolExecutor(max_workers=4) as pool:
                        futures = [pool.submit(self._plan_for_song, p) for p in songs]
                        for future in as_completed(futures):
                            if _time.time() > deadline:
                                for f in futures:
                                    f.cancel()
                                break
                            job["song_done"] += 1
                            checked += 1
                            try:
                                item = future.result()
                            except Exception:
                                item = None
                            if not item:
                                continue
                            if not item.get("found"):
                                summary.append({"folder": item["folder"], "song": True,
                                                "found": False, "count": 1})
                                continue
                            plan.append(item)
                            summary.append({
                                "folder": item["folder"], "song": True, "found": True,
                                "title": item.get("title", ""),
                                "album": item["album"], "artist": item["artist"],
                                "year": item["year"], "cover": item["cover"], "count": 1,
                            })

                self._tag_plan = plan
                job["summary"] = summary
                job["checked"] = checked
                job["state"] = "done"
            except Exception as exc:
                job["error"] = str(exc)
                job["state"] = "error"

        threading.Thread(target=_work, daemon=True).start()
        return {"state": "started"}

    def get_tag_preview(self):
        """Status und Ergebnis der Album-Suche."""
        return {
            "state": self._tag_job.get("state", "idle"),
            "done": self._tag_job.get("done", 0),
            "total": self._tag_job.get("total", 0),
            "phase": self._tag_job.get("phase", "folders"),
            "song_done": self._tag_job.get("song_done", 0),
            "song_total": self._tag_job.get("song_total", 0),
            "checked": self._tag_job.get("checked", 0),
            "summary": self._tag_job.get("summary", []),
            "error": self._tag_job.get("error", ""),
        }

    def apply_tag_preview(self):
        """Schreibt die gefundenen Daten in die Dateien."""
        written = 0
        failed = 0
        for item in self._tag_plan:
            if not item.get("found"):
                continue
            for change in item["files"]:
                try:
                    self._write_tag_change(change)
                    written += 1
                except:
                    failed += 1
        self._tag_plan = []
        self._tag_job = {"state": "idle", "done": 0, "total": 0, "summary": [], "error": ""}
        return {"written": written, "failed": failed}

    def _write_tag_change(self, change):
        """Schreibt Titel, Artist, Album, Jahr, Tracknummer und Cover in die MP3."""
        audio = MP3(change["path"], ID3=ID3)
        if audio.tags is None:
            audio.add_tags()
        tags = audio.tags
        if change.get("title"): tags.add(TIT2(encoding=3, text=change["title"]))
        if change.get("artist"): tags.add(TPE1(encoding=3, text=change["artist"]))
        if change.get("album"): tags.add(TALB(encoding=3, text=change["album"]))
        if change.get("year"): tags.add(TDRC(encoding=3, text=change["year"]))
        if change.get("track"): tags.add(TRCK(encoding=3, text=str(change["track"])))
        if change.get("needs_cover") and change.get("cover"):
            data = requests.get(change["cover"], timeout=10).content
            if data:
                mime = 'image/png' if data[:8] == b'\x89PNG\r\n\x1a\n' else 'image/jpeg'
                tags.add(APIC(encoding=3, mime=mime, type=3, desc='Cover', data=data))
        audio.save(v2_version=3)


_PLUGIN_PROCESSES = {}

def _read_disabled_plugins():
    """Liest die Liste der deaktivierten Plugins aus config.json."""
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8") as f:
            cfg = json.load(f)
        value = cfg.get("disabled_plugins", [])
        if isinstance(value, list):
            return [str(v) for v in value]
    except:
        pass
    return []

def _plugin_script(name):
    """Findet eine Plugin-Datei (JS oder Python) im plugins-Ordner."""
    if not isinstance(name, str) or not name or os.path.basename(name) != name:
        return None
    if name.startswith("_"):
        return None
    script = BASE_DIR / "plugins" / name
    if script.suffix.lower() not in (".py", ".js"):
        return None
    return script

def start_plugin_process(name):
    """Startet ein Python-Plugin."""
    script = _plugin_script(name)
    if not script or script.suffix.lower() != ".py" or not script.is_file():
        return False
    old = _PLUGIN_PROCESSES.get(name)
    if old and old.poll() is None:
        return True
    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"
    try:
        _PLUGIN_PROCESSES[name] = subprocess.Popen([sys.executable, str(script)], cwd=str(BASE_DIR), env=env)
        return True
    except Exception:
        return False

def stop_plugin_process(name):
    """Beendet ein Python-Plugin."""
    proc = _PLUGIN_PROCESSES.pop(name, None)
    if proc:
        try:
            if proc.poll() is None:
                proc.terminate()
        except Exception:
            pass

def start_plugin_processes():
    """Startet alle aktiven Python-Plugins (z.B. den Discord-Bot) automatisch mit."""
    plugins_dir = BASE_DIR / "plugins"
    if not plugins_dir.exists():
        return
    disabled = _read_disabled_plugins()
    for script in sorted(plugins_dir.glob("*.py")):
        if script.name.startswith("_") or script.name in disabled:
            continue
        start_plugin_process(script.name)

def stop_plugin_processes():
    """Beendet die mitgestarteten Plugin-Prozesse."""
    for name in list(_PLUGIN_PROCESSES):
        stop_plugin_process(name)

atexit.register(stop_plugin_processes)

def _set_app_user_model_id():
    """Eigene Taskleisten-Gruppe fuer Inferno (eigenes Icon statt Python)."""
    if platform.system() != "Windows":
        return
    try:
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Inferno.MediaPlayer")
    except Exception:
        pass


def _apply_black_titlebar(win=None):
    """Setzt die Titelleiste des Fensters auf Schwarz (Windows)."""
    if platform.system() != "Windows":
        return
    try:
        import ctypes
        native = getattr(win, "native", None) if win else None
        if native is None or not hasattr(native, "Handle"):
            return
        hwnd = int(native.Handle.ToInt32())
        dwm = ctypes.windll.dwmapi

        def set_attr(attr, value):
            val = ctypes.c_int(value)
            dwm.DwmSetWindowAttribute(ctypes.c_void_p(hwnd), ctypes.c_uint(attr),
                                      ctypes.byref(val), ctypes.sizeof(val))

        set_attr(20, 1)           # dunkle Titelleiste
        set_attr(38, 2)           # dunkle Schaltflaechen
        set_attr(35, 0x00000000)  # Hintergrund schwarz (Windows 11)
        set_attr(36, 0x00FFFFFF)  # Text weiss (Windows 11)
        set_attr(34, 0x00000000)  # Rahmen schwarz (Windows 11)
    except Exception:
        pass


def run():
    global window
    _set_app_user_model_id()
    start_plugin_processes()
    threading.Thread(target=start_server, daemon=True).start()
    api = Api()
    api.start_folder_watch()
    api.start_plugin_watch()
    window = webview.create_window(
        'Inferno Media Player', 
        'ui/index.html', 
        js_api=api, 
        width=1200, 
        height=850, 
        min_size=(1150, 687),
        background_color='#050000'
    )
    window.events.shown += lambda *_: _apply_black_titlebar(window)
    window.events.loaded += lambda *_: _apply_black_titlebar(window)
    window.events.restored += lambda *_: _apply_black_titlebar(window)
    window.events.maximized += lambda *_: _apply_black_titlebar(window)
    webview.start(debug=api._config.get("devtools", True), icon=str(BASE_DIR / "ui" / "icon.ico"))

if __name__ == '__main__':
    run()
