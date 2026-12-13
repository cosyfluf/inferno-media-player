import webview
import os
import base64
import json
import tkinter as tk
from tkinter import filedialog
from mutagen.id3 import ID3, APIC, TIT2, TPE1, TALB, TDRC, TRCK
from mutagen import File as MutagenFile
from mutagen.mp3 import MP3
from mutagen.mp4 import MP4
from pathlib import Path
import urllib.parse
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading
import time
import requests
import platform
import subprocess
from pypresence import Presence
import re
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
CONFIG_FILE = Path(__file__).parent / "config.json"
STATIONS_FILE = Path(__file__).parent / "stations_config.json"
window = None 

#---FAVOURITES STORAGE---
FAV_FILE = Path(__file__).parent / "favourites.json"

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


def itunes_search(term, entity="song", limit=10):
    """Kleine Suche bei der iTunes API. Gibt eine Liste zurück."""
    try:
        url = f"https://itunes.apple.com/search?term={urllib.parse.quote(term)}&entity={entity}&limit={limit}"
        response = requests.get(url, timeout=6)
        if response.status_code == 200:
            return response.json().get("results", [])
    except:
        pass
    return []


def clean_name(text):
    """Macht aus einem Ordnernamen einen suchbaren Namen."""
    text = re.sub(r'[\(\[][^\)\]]*[\)\]]', ' ', text or '')
    for ch in ('"', '\u201c', '\u201d', '\uff02', "'", '\u2018', '\u2019', '_'):
        text = text.replace(ch, ' ')
    return ' '.join(text.split())


def norm_text(text):
    return ' '.join(re.sub(r'[^a-z0-9]+', ' ', (text or '').lower()).split())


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
            logo = Path(__file__).parent / "alt.png"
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
        
        discord_id = DISCORD_CLIENT_ID or self._config.get("discord_client_id", "YOUR_DISCORD_ID")
        self._discord = DiscordManager(discord_id)

    def load_config(self):
        if not CONFIG_FILE.exists():
            default = {
                "default_path": str(Path.home() / "Music"),
                "discord_client_id": "1471223610315247616",
                "devtools": True,
                "ambient_glow": False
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
                return cfg
        except:
            return {"default_path": str(Path.home() / "Music"), "devtools": True, "ambient_glow": False}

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

    def _progress_hook(self, d):
        if d['status'] == 'downloading':
            p = d.get('_percent_str', '0%').replace('%', '').strip()
            try:
                if window: window.evaluate_js(f"updateDownloadProgress({p})")
            except: pass

    def search_song(self, query):
        ydl_opts = {
            'quiet': True,
            'ffmpeg_location': FFMPEG_PATH,
            'extract_flat': True,
        }
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(f"ytmusicsearch5:{query}", download=False)
                entries = []
                for e in info.get('entries', []):
                    url = e.get('url') or e.get('webpage_url', '')
                    if not url:
                        video_id = e.get('id', '')
                        if video_id:
                            url = f"https://music.youtube.com/watch?v={video_id}"
                    entries.append({
                        'title': e.get('title', 'Unknown'),
                        'url': url,
                        'duration': e.get('duration') or e.get('duration_string', 0),
                        'thumbnail': e.get('thumbnail', ''),
                        'artist': e.get('artist') or e.get('channel') or e.get('uploader', ''),
                        'album': e.get('album', ''),
                    })
                return entries
        except Exception as e: return {"error": str(e)}

    def download_track(self, yt_url, use_spotify=False):
        try:
            with yt_dlp.YoutubeDL({'quiet': True, 'ffmpeg_location': FFMPEG_PATH}) as ydl:
                info = ydl.extract_info(yt_url, download=False)
                title = info.get('title', 'Unknown')
                artist = info.get('artist') or info.get('channel') or info.get('uploader', 'Unknown Artist')
                album = info.get('album', '')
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
                'ffmpeg_location': FFMPEG_PATH,
            }
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                ydl.download([yt_url])

            thumb_path = None
            for ext in ['.webp', '.jpg', '.png', '.jpeg']:
                tp = temp_path + ext
                if os.path.exists(tp):
                    thumb_path = tp
                    break

            self._apply_tags(final_path, title, artist, album, thumb_path)

            if thumb_path:
                try: os.remove(thumb_path)
                except: pass

            return {"status": "success", "filename": clean_name}
        except Exception as e: return {"status": "error", "message": str(e)}

    def _apply_tags(self, file_path, yt_title, artist="Unknown Artist", album="", thumb_path=None):
        try:
            audio = MP3(file_path, ID3=ID3)
            audio.tags.add(TIT2(encoding=3, text=yt_title))
            audio.tags.add(TPE1(encoding=3, text=artist))
            audio.tags.add(TALB(encoding=3, text=album or "Inferno Downloads"))
            if thumb_path:
                with open(thumb_path, 'rb') as f:
                    thumb_data = f.read()
                mime = "image/jpeg" if thumb_path.endswith(('.jpg', '.jpeg')) else "image/png" if thumb_path.endswith('.png') else "image/webp"
                audio.tags.add(APIC(encoding=3, mime=mime, type=3, desc='Cover', data=thumb_data))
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
            self.save_config(path)
            return self.scan_folder(path)
        return None

    def scan_folder(self, folder_path_str=None):
        search_path = Path(folder_path_str if folder_path_str else self.current_path)
        files_list = []
        exts = ('.mp3', '.ogg', '.wav', '.mp4', '.webm')
        try:
            if not search_path.exists(): return []
            all_files = []
            for file in search_path.rglob('*'):
                if file.suffix.lower() in exts:
                    all_files.append(str(file.absolute()))
            with ThreadPoolExecutor(max_workers=8) as executor:
                fut_map = {executor.submit(self._scan_single, fp): fp for fp in all_files}
                for fut in as_completed(fut_map):
                    try:
                        result = fut.result()
                        if result:
                            files_list.append(result)
                    except:
                        pass
        except: pass
        return sorted(files_list, key=lambda x: x['name'])

    def _scan_single(self, file_path):
        try:
            meta = self.get_metadata(file_path, update_discord=False)
            return {
                "name": meta["title"],
                "artist": meta["artist"],
                "album": meta["album"],
                "path": file_path,
                "cover": meta["cover"],
                "duration": meta["duration"],
                "filename": str(Path(file_path).name)
            }
        except:
            return None

    def get_metadata(self, file_path, update_discord=True):
        path_str = file_path
        base_name = os.path.splitext(os.path.basename(path_str))[0]
        metadata = {
            "path": self.get_local_url(path_str), 
            "title": base_name, 
            "artist": "Unknown Artist", 
            "album": "Unknown Album", 
            "cover": "", 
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
                            b64 = base64.b64encode(tag.data).decode('utf-8')
                            metadata["cover"] = f"data:{tag.mime};base64,{b64}"
                            
                            # Wir sichern die Bytes, um sie erst beim Abspielen hochzuladen
                            raw_cover_data = tag.data
                            cover_mime = tag.mime
                            break
            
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
                if raw_cover_data and cover_mime:
                    cover_url = upload_cover_to_public_host(cover_mime, raw_cover_data)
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
                                    window.evaluate_js('refreshPlaylist()')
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
        """Scans the plugins directory for custom JS plugins."""
        plugins_dir = Path(__file__).parent / "plugins"
        if not plugins_dir.exists():
            plugins_dir.mkdir()
            
        plugins = []
        for file in plugins_dir.glob("*.js"):
            try:
                with open(file, "r", encoding="utf-8") as f:
                    plugins.append({"name": file.name, "code": f.read()})
            except: pass
        return plugins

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
        with open(FAV_FILE, 'w', encoding='utf-8') as f:
            json.dump(fav_list, f, indent=4)
        return True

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

        # Ordner mit vielen Interpreten sind Genre-Ordner, keine Alben
        known_artists = {norm_text(e["artist"]) for e in entries
                         if e["artist"] and e["artist"].lower() != "unknown artist"}
        if len(known_artists) > 1 or len(entries) > 40:
            return {"folder": folder_name, "path": folder, "found": False, "mixed": True,
                    "files": len(entries)}

        # "Artist - Album" im Ordnernamen nutzen
        artist_hint = entries[0]["artist"]
        album_hint = folder_name
        if " - " in folder_name:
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
            name = norm_text(track.get("trackName"))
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

    def start_tag_preview(self):
        """Startet die Suche nach fehlenden Album-Daten im Hintergrund."""
        if self._tag_job.get("state") == "running":
            return {"state": "running"}
        self._tag_job = {"state": "running", "done": 0, "total": 0, "summary": [], "error": ""}
        self._tag_plan = []

        def _work():
            job = self._tag_job
            try:
                root = Path(self.current_path)
                folders = {}
                for file in root.rglob('*'):
                    if file.suffix.lower() == '.mp3':
                        folders.setdefault(str(file.parent), []).append(file)
                job["total"] = len(folders)

                plan = []
                summary = []
                for folder, files in folders.items():
                    item = self._plan_for_folder(folder, files)
                    job["done"] += 1
                    if not item:
                        continue
                    plan.append(item)
                    if item["found"]:
                        summary.append({
                            "folder": item["folder"], "found": True, "album": item["album"],
                            "artist": item["artist"], "year": item["year"], "cover": item["cover"],
                            "count": len(item["files"]),
                        })
                    elif item.get("mixed"):
                        summary.append({"folder": item["folder"], "found": False,
                                        "mixed": True, "count": item["files"]})
                    else:
                        summary.append({"folder": item["folder"], "found": False, "count": item["files"]})

                self._tag_plan = plan
                job["summary"] = summary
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


def run():
    global window
    threading.Thread(target=start_server, daemon=True).start()
    api = Api()
    api.start_folder_watch()
    api.start_plugin_watch()
    window = webview.create_window(
        'Inferno Media Player', 
        'index.html', 
        js_api=api, 
        width=1200, 
        height=850, 
        min_size=(1150, 687),
        background_color='#050000'
    )
    webview.start(debug=api._config.get("devtools", True))

if __name__ == '__main__':
    run()