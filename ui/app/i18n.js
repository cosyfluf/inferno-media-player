// --- LANGUAGE: Deutsch / Englisch ---

let appLanguage = 'en';

const I18N = {
    en: {
        'search.tracks': 'Search tracks...',
        'sidebar.back_library': 'Back to library',
        'volume.master': 'Master volume',
        'eq.master': 'MASTER',
        'eq.note': 'Master and EQ change the player only. BOT sets the Discord bot level.',
        'radio.heading': '\uD83D\uDCFB WEB RADIO',
        'radio.add': '\u2795 Add Station',
        'loader.scanning': 'Scanning Media...',
        'loader.files': 'Loading files...',

        'player.ready_title': 'Ready for INFERNO?',
        'player.ready_details': 'Select a track from your playlist',
        'player.unknown_title': 'Unknown Title',
        'player.unknown_artist': 'Inferno Artist',
        'player.no_album': 'No Album',
        'time.live': 'LIVE',

        'home.title': 'HOME',
        'home.loading': 'Loading library...',
        'home.download': 'Download',
        'home.music_data': 'Music data',
        'home.all_songs': 'All songs',
        'home.shuffle': 'Shuffle',
        'home.player': '\u25B6 Player',
        'home.search_placeholder': 'Search songs, artists and albums...',
        'home.search_in': 'SEARCH IN',
        'home.filter.songs': 'Songs',
        'home.filter.artists': 'Artists',
        'home.filter.albums': 'Albums',
        'home.add_album': '+ Album',
        'home.add_playlist': '+ Playlist',
        'home.add_station': '+ Station',
        'home.sub': '{songs} songs | {artists} artists | {albums} albums',
        'home.empty': 'No music yet. Choose a folder in the menu.',
        'home.songs_count': '{n} songs',

        'block.for_you': 'FOR YOU',
        'block.folders': 'FOLDERS',
        'block.artists': 'ARTISTS',
        'block.albums': 'ALBUMS',
        'block.playlists': 'PLAYLISTS',
        'block.radio': 'WEB RADIO',
        'block.songs': 'SONGS',

        'meta.mixes': '{n} mixes',
        'meta.folders': '{n} folders',
        'meta.artists': '{n} artists',
        'meta.albums': '{n} albums',
        'meta.playlists': '{n} playlists',
        'meta.stations': '{n} stations',

        'browse.back': '\u2190 Back',
        'browse.title_default': 'Songs',
        'browse.play_all': '\u25B6 Play all',
        'browse.all_songs': 'All songs',
        'browse.empty': 'This list is empty.',
        'browse.no_result': 'No result for "{query}".',
        'browse.nothing': 'Nothing here yet.',
        'browse.unknown': 'Unknown',
        'browse.unknown_artist': 'Unknown Artist',
        'browse.various': 'Various',
        'browse.first': 'first {shown} of {total}',

        'kind.album': 'Album',
        'kind.playlist': 'Playlist',
        'kind.folder': 'Folder',
        'kind.artist': 'Artist',
        'kind.library': 'Library',
        'kind.search': 'Search',
        'kind.list': 'List',

        'mix.your': 'Your Mix',
        'mix.more': 'More Like {artist}',
        'mix.artist': 'Artist Mix',
        'mix.discover': 'Discover Mix',
        'mix.deep': 'Deep Cuts',

        'mini.nothing': 'Nothing playing',
        'mini.open_player': 'Open player',

        'fav.new': 'NEW FAVOURITE',
        'fav.name_placeholder': 'Playlist Name...',
        'fav.click_cover': 'Click to add Cover',
        'fav.create': 'CREATE',
        'fav.enter_name': 'Please enter a name',
        'fav.rename': '\u270F Rename',
        'fav.delete': '\uD83D\uDDD1 Delete',
        'fav.delete_confirm': 'Delete this playlist?',
        'fav.new_name_prompt': 'New name:',
        'fav.add_to': 'Add to: {name}',
        'fav.no_playlists': 'No Playlists',
        'fav.playlist': 'Favourite Playlist',
        'fav.remove_track_title': 'Remove from playlist',

        'sidebar.show_in_folder': 'Show in folder',

        'settings.app': 'APP SETTINGS',
        'settings.audio': 'Audio & Video',
        'settings.appearance': 'Appearance',
        'settings.library': 'Library & Files',
        'settings.system': 'SYSTEM',
        'settings.back': 'Back to Player',
        'settings.devtools': 'Developer Tools',
        'settings.visualizer': 'VISUALIZER ENGINE',
        'settings.visualizer_desc': 'Enables real-time frequency analysis.',
        'settings.master_volume': 'MASTER VOLUME',
        'settings.language': 'LANGUAGE',
        'settings.language_desc': 'Choose the language of the app.',
        'settings.themes': 'THEMES',
        'settings.themes_desc': 'Choose a theme, change the colors or create your own theme.',
        'settings.theme_editor': 'CUSTOMIZE THEME / NEW THEME',
        'settings.name': 'NAME',
        'settings.accent': 'ACCENT COLOR',
        'settings.background': 'BACKGROUND',
        'settings.save_new_theme': 'SAVE AS NEW THEME',
        'settings.new_theme': 'NEW THEME',
        'settings.delete': 'DELETE',
        'settings.dynamic_theme': 'DYNAMIC THEME',
        'settings.dynamic_desc': 'Sync UI colors with album art.',
        'settings.ambient_glow': 'AMBIENT GLOW',
        'settings.ambient_desc': 'Extend dominant colors behind album art like YouTube.',
        'settings.root_folder': 'ROOT FOLDER',
        'settings.change_folder': 'Change Folder',
        'settings.open_file': 'Open File',
        'settings.dev_tools': 'DEV TOOLS (F12)',
        'settings.dev_tools_desc': 'Enable right-click inspector and debug console.',
        'settings.plugins': 'Plugins',
        'settings.plugins_desc': 'Enable or disable plugins. Changes apply immediately.',
        'settings.plugins_empty': 'No plugins found.',

        'theme.custom': 'CUSTOM',
        'theme.save_changes': 'SAVE CHANGES',
        'theme.create': 'CREATE THEME',
        'theme.delete_confirm': 'Delete theme "{name}"?',
        'theme.my': 'My Theme',

        'tags.title': 'MUSIC DATA',
        'tags.hint': 'Fills missing covers, albums, artists, years and titles. Album folders and single songs.',
        'tags.all': 'All music',
        'tags.files': 'Single files',
        'tags.folders': 'Folders',
        'tags.whole': 'Whole music folder',
        'tags.selected_files': '{n} files selected',
        'tags.selected_folders': '{n} folders selected',
        'tags.opening': 'Opening the selection window...',
        'tags.window_failed': 'Window failed: {error}',
        'tags.scan': 'SCAN',
        'tags.apply': 'APPLY',
        'tags.open_hint': 'Choose All music, Single files or Folders. Then press SCAN.',
        'tags.searching': 'Searching music data...',
        'tags.searching_songs': 'Searching music data... {done} / {total} songs',
        'tags.searching_folders': 'Searching music data... {done} / {total} folders',
        'tags.error': 'Error: {error}',
        'tags.nothing_selected': 'nothing selected',
        'tags.running': 'A search is already running...',
        'tags.nothing': 'All music data is complete. Nothing to add.',
        'tags.found': '{n} of {total} items found.',
        'tags.mixed': 'mixed folder',
        'tags.no_match': 'no match',
        'tags.no_album': 'no album',
        'tags.no_year': 'no year',
        'tags.files_count': '{n} files',
        'tags.confirm': 'Write the found music data into the music files?',
        'tags.writing': 'Writing tags...',
        'tags.written': '{written} files updated, {failed} failed.',

        'album.new': 'NEW ALBUM',
        'album.edit': 'EDIT ALBUM',
        'album.name_placeholder': 'Album name...',
        'album.artist_placeholder': 'Artist (type or choose)...',
        'album.click_cover': 'Click to add Cover',
        'album.save': 'SAVE ALBUM',
        'album.add_song': '+ Add song',
        'album.rename': 'Edit',
        'album.delete': 'Delete',
        'album.enter_name': 'Please enter an album name.',
        'album.empty': 'No songs yet. Press "+ Add song" and download one.',
        'album.delete_confirm': 'Delete the album "{name}"? The song files stay on disk.',
        'album.sub': '{artist} | {n} songs',

        'dl.title': 'INFERNO DOWNLOADER',
        'dl.placeholder': 'Song name, YouTube link or playlist link...',
        'dl.search': 'Search',
        'dl.spotify': 'Detailed Version (Spotify Metadata)',
        'dl.download_now': 'DOWNLOAD NOW',
        'dl.adding_to_album': 'Adding to album: {album} | {artist}. Album name and cover are written into the song.',
        'dl.searching': 'Searching YouTube Music...',
        'dl.search_failed': 'Error: Search failed after multiple attempts.',
        'dl.select_version': 'Select a version:',
        'dl.selected': 'Selected: {title}',
        'dl.downloading': 'Downloading and converting... please wait',
        'dl.finished': 'Download finished!',
        'dl.failed': '\u274C Download failed. Please try a different song.',
        'dl.album_not_found': 'Album not found.',
        'dl.downloading_into': 'Downloading "{title}" into {album}...',
        'dl.failed_msg': '\u274C Download failed. {msg}',
        'dl.try_other': 'Try another song.',
        'dl.added': 'Added "{title}" to {album}.',
        'dl.playlist_found': 'Playlist "{title}" with {n} songs',
        'dl.download_playlist': 'DOWNLOAD PLAYLIST ({n})',
        'dl.playlist_progress': 'Downloading {n}/{total}: {song}',
        'dl.playlist_done': 'Playlist done: {done} downloaded, {failed} failed.',

        'radio.internet': 'Internet Radio',
        'radio.edit_name': '\u270F Edit Name',
        'radio.edit_url': '\uD83D\uDD17 Edit URL',
        'radio.edit_genre': '\uD83C\uDFB5 Edit Genre',
        'radio.change_image': '\uD83D\uDDBC Change Image',
        'radio.set_image': '\uD83D\uDDBC Set Image',
        'radio.remove_image': '\u274C Remove Image',
        'radio.delete_station': '\uD83D\uDDD1 Delete Station',
        'radio.delete_confirm': 'Delete "{name}"?',
        'radio.station_name': 'Station Name:',
        'radio.stream_url': 'Stream URL:',
        'radio.genre_prompt': 'Genre:',
        'radio.image_url': 'Image URL:',
        'radio.from_url': '\uD83C\uDF10 From URL',
        'radio.local_file': '\uD83D\uDCC1 Local File',
        'radio.connecting': 'Connecting...',
        'radio.offline': 'Stream Offline',
        'radio.live_stream': 'Live Stream',
        'radio.manual_genre': 'Manual Entry',

        'misc.uncategorized': 'Unsorted'
    },
    de: {
        'search.tracks': 'Songs suchen...',
        'sidebar.back_library': 'Zurück zur Bibliothek',
        'volume.master': 'Master-Lautstärke',
        'eq.master': 'MASTER',
        'eq.note': 'Master und EQ ändern nur den Player. BOT stellt den Pegel des Discord-Bots ein.',
        'radio.heading': '\uD83D\uDCFB WEBRADIO',
        'radio.add': '\u2795 Sender hinzufügen',
        'loader.scanning': 'Medien werden gescannt...',
        'loader.files': 'Dateien werden geladen...',

        'player.ready_title': 'Bereit für INFERNO?',
        'player.ready_details': 'Wähle einen Song aus deiner Playlist',
        'player.unknown_title': 'Unbekannter Titel',
        'player.unknown_artist': 'Inferno Artist',
        'player.no_album': 'Kein Album',
        'time.live': 'LIVE',

        'home.title': 'HOME',
        'home.loading': 'Bibliothek wird geladen...',
        'home.download': 'Download',
        'home.music_data': 'Musikdaten',
        'home.all_songs': 'Alle Songs',
        'home.shuffle': 'Zufall',
        'home.player': '\u25B6 Player',
        'home.search_placeholder': 'Songs, Artists und Alben suchen...',
        'home.search_in': 'SUCHEN IN',
        'home.filter.songs': 'Songs',
        'home.filter.artists': 'Artists',
        'home.filter.albums': 'Alben',
        'home.add_album': '+ Album',
        'home.add_playlist': '+ Playlist',
        'home.add_station': '+ Sender',
        'home.sub': '{songs} Songs | {artists} Artists | {albums} Alben',
        'home.empty': 'Noch keine Musik. Wähle einen Ordner im Menü.',
        'home.songs_count': '{n} Songs',

        'block.for_you': 'FÜR DICH',
        'block.folders': 'ORDNER',
        'block.artists': 'ARTISTS',
        'block.albums': 'ALBEN',
        'block.playlists': 'PLAYLISTS',
        'block.radio': 'WEBRADIO',
        'block.songs': 'SONGS',

        'meta.mixes': '{n} Mixes',
        'meta.folders': '{n} Ordner',
        'meta.artists': '{n} Artists',
        'meta.albums': '{n} Alben',
        'meta.playlists': '{n} Playlists',
        'meta.stations': '{n} Sender',

        'browse.back': '\u2190 Zurück',
        'browse.title_default': 'Songs',
        'browse.play_all': '\u25B6 Alle abspielen',
        'browse.all_songs': 'Alle Songs',
        'browse.empty': 'Diese Liste ist leer.',
        'browse.no_result': 'Kein Treffer für „{query}“.',
        'browse.nothing': 'Hier ist noch nichts.',
        'browse.unknown': 'Unbekannt',
        'browse.unknown_artist': 'Unbekannter Artist',
        'browse.various': 'Verschiedene',
        'browse.first': 'erste {shown} von {total}',

        'kind.album': 'Album',
        'kind.playlist': 'Playlist',
        'kind.folder': 'Ordner',
        'kind.artist': 'Artist',
        'kind.library': 'Bibliothek',
        'kind.search': 'Suche',
        'kind.list': 'Liste',

        'mix.your': 'Dein Mix',
        'mix.more': 'Mehr wie {artist}',
        'mix.artist': 'Artist-Mix',
        'mix.discover': 'Entdecken',
        'mix.deep': 'Geheimtipps',

        'mini.nothing': 'Nichts läuft',
        'mini.open_player': 'Player öffnen',

        'fav.new': 'NEUE PLAYLIST',
        'fav.name_placeholder': 'Playlist-Name...',
        'fav.click_cover': 'Klicken für Cover',
        'fav.create': 'ERSTELLEN',
        'fav.enter_name': 'Bitte einen Namen eingeben',
        'fav.rename': '\u270F Umbenennen',
        'fav.delete': '\uD83D\uDDD1 Löschen',
        'fav.delete_confirm': 'Diese Playlist löschen?',
        'fav.new_name_prompt': 'Neuer Name:',
        'fav.add_to': 'Hinzufügen zu: {name}',
        'fav.no_playlists': 'Keine Playlists',
        'fav.playlist': 'Favoriten-Playlist',
        'fav.remove_track_title': 'Aus Playlist entfernen',

        'sidebar.show_in_folder': 'Im Ordner zeigen',

        'settings.app': 'APP-EINSTELLUNGEN',
        'settings.audio': 'Audio & Video',
        'settings.appearance': 'Darstellung',
        'settings.library': 'Bibliothek & Dateien',
        'settings.system': 'SYSTEM',
        'settings.back': 'Zurück zum Player',
        'settings.devtools': 'Entwickler-Tools',
        'settings.visualizer': 'VISUALIZER',
        'settings.visualizer_desc': 'Aktiviert die Echtzeit-Frequenzanalyse.',
        'settings.master_volume': 'MASTER-LAUTSTÄRKE',
        'settings.language': 'SPRACHE',
        'settings.language_desc': 'Wähle die Sprache der App.',
        'settings.themes': 'THEMES',
        'settings.themes_desc': 'Wähle ein Theme, ändere die Farben oder erstelle ein eigenes Theme.',
        'settings.theme_editor': 'THEME ANPASSEN / NEUES THEME',
        'settings.name': 'NAME',
        'settings.accent': 'AKZENTFARBE',
        'settings.background': 'HINTERGRUND',
        'settings.save_new_theme': 'ALS NEUES THEME SPEICHERN',
        'settings.new_theme': 'NEUES THEME',
        'settings.delete': 'LÖSCHEN',
        'settings.dynamic_theme': 'DYNAMISCHES THEME',
        'settings.dynamic_desc': 'Farbe der Oberfläche an das Cover anpassen.',
        'settings.ambient_glow': 'AMBIENT GLOW',
        'settings.ambient_desc': 'Dominante Farben wie bei YouTube hinter dem Cover anzeigen.',
        'settings.root_folder': 'ORDNER',
        'settings.change_folder': 'Ordner ändern',
        'settings.open_file': 'Datei öffnen',
        'settings.dev_tools': 'DEV TOOLS (F12)',
        'settings.dev_tools_desc': 'Rechtsklick-Inspektor und Debug-Konsole aktivieren.',
        'settings.plugins': 'Plugins',
        'settings.plugins_desc': 'Plugins ein- oder ausschalten. Änderungen gelten sofort.',
        'settings.plugins_empty': 'Keine Plugins gefunden.',

        'theme.custom': 'EIGEN',
        'theme.save_changes': 'ÄNDERUNGEN SPEICHERN',
        'theme.create': 'THEME ERSTELLEN',
        'theme.delete_confirm': 'Theme „{name}“ löschen?',
        'theme.my': 'Mein Theme',

        'tags.title': 'MUSIKDATEN',
        'tags.hint': 'Ergänzt fehlende Cover, Alben, Artists, Jahre und Titel. Album-Ordner und einzelne Songs.',
        'tags.all': 'Alle Musik',
        'tags.files': 'Einzelne Dateien',
        'tags.folders': 'Ordner',
        'tags.whole': 'Gesamter Musikordner',
        'tags.selected_files': '{n} Dateien ausgewählt',
        'tags.selected_folders': '{n} Ordner ausgewählt',
        'tags.opening': 'Auswahlfenster wird geöffnet...',
        'tags.window_failed': 'Fenster fehlgeschlagen: {error}',
        'tags.scan': 'SCANNEN',
        'tags.apply': 'ANWENDEN',
        'tags.open_hint': 'Wähle Alle Musik, Einzelne Dateien oder Ordner. Dann SCANNEN drücken.',
        'tags.searching': 'Musikdaten werden gesucht...',
        'tags.searching_songs': 'Musikdaten werden gesucht... {done} / {total} Songs',
        'tags.searching_folders': 'Musikdaten werden gesucht... {done} / {total} Ordner',
        'tags.error': 'Fehler: {error}',
        'tags.nothing_selected': 'nichts ausgewählt',
        'tags.running': 'Eine Suche läuft bereits...',
        'tags.nothing': 'Alle Musikdaten sind vollständig. Nichts hinzuzufügen.',
        'tags.found': '{n} von {total} Einträgen gefunden.',
        'tags.mixed': 'gemischter Ordner',
        'tags.no_match': 'kein Treffer',
        'tags.no_album': 'kein Album',
        'tags.no_year': 'kein Jahr',
        'tags.files_count': '{n} Dateien',
        'tags.confirm': 'Gefundene Musikdaten in die Musikdateien schreiben?',
        'tags.writing': 'Tags werden geschrieben...',
        'tags.written': '{written} Dateien aktualisiert, {failed} fehlgeschlagen.',

        'album.new': 'NEUES ALBUM',
        'album.edit': 'ALBUM BEARBEITEN',
        'album.name_placeholder': 'Album-Name...',
        'album.artist_placeholder': 'Artist (eingeben oder wählen)...',
        'album.click_cover': 'Klicken für Cover',
        'album.save': 'ALBUM SPEICHERN',
        'album.add_song': '+ Song hinzufügen',
        'album.rename': 'Bearbeiten',
        'album.delete': 'Löschen',
        'album.enter_name': 'Bitte einen Album-Namen eingeben.',
        'album.empty': 'Noch keine Songs. „+ Song hinzufügen“ drücken und einen Song laden.',
        'album.delete_confirm': 'Album „{name}“ löschen? Die Songdateien bleiben auf der Festplatte.',
        'album.sub': '{artist} | {n} Songs',

        'dl.title': 'INFERNO DOWNLOADER',
        'dl.placeholder': 'Songname, YouTube-Link oder Playlist-Link eingeben...',
        'dl.search': 'Suchen',
        'dl.spotify': 'Detaillierte Version (Spotify-Metadaten)',
        'dl.download_now': 'JETZT LADEN',
        'dl.adding_to_album': 'Wird zu Album hinzugefügt: {album} | {artist}. Albumname und Cover werden in den Song geschrieben.',
        'dl.searching': 'YouTube Music wird durchsucht...',
        'dl.search_failed': 'Fehler: Suche nach mehreren Versuchen fehlgeschlagen.',
        'dl.select_version': 'Version auswählen:',
        'dl.selected': 'Ausgewählt: {title}',
        'dl.downloading': 'Wird geladen und umgewandelt... bitte warten',
        'dl.finished': 'Download fertig!',
        'dl.failed': '\u274C Download fehlgeschlagen. Bitte einen anderen Song versuchen.',
        'dl.album_not_found': 'Album nicht gefunden.',
        'dl.downloading_into': '„{title}“ wird in {album} geladen...',
        'dl.failed_msg': '\u274C Download fehlgeschlagen. {msg}',
        'dl.try_other': 'Versuche einen anderen Song.',
        'dl.added': '„{title}“ zu {album} hinzugefügt.',
        'dl.playlist_found': 'Playlist „{title}“ mit {n} Songs',
        'dl.download_playlist': 'PLAYLIST LADEN ({n})',
        'dl.playlist_progress': 'Lade {n}/{total}: {song}',
        'dl.playlist_done': 'Playlist fertig: {done} geladen, {failed} fehlgeschlagen.',

        'radio.internet': 'Internet-Radio',
        'radio.edit_name': '\u270F Namen ändern',
        'radio.edit_url': '\uD83D\uDD17 URL ändern',
        'radio.edit_genre': '\uD83C\uDFB5 Genre ändern',
        'radio.change_image': '\uD83D\uDDBC Bild ändern',
        'radio.set_image': '\uD83D\uDDBC Bild setzen',
        'radio.remove_image': '\u274C Bild entfernen',
        'radio.delete_station': '\uD83D\uDDD1 Sender löschen',
        'radio.delete_confirm': '„{name}“ löschen?',
        'radio.station_name': 'Sendername:',
        'radio.stream_url': 'Stream-URL:',
        'radio.genre_prompt': 'Genre:',
        'radio.image_url': 'Bild-URL:',
        'radio.from_url': '\uD83C\uDF10 Von URL',
        'radio.local_file': '\uD83D\uDCC1 Lokale Datei',
        'radio.connecting': 'Verbinde...',
        'radio.offline': 'Stream offline',
        'radio.live_stream': 'Live Stream',
        'radio.manual_genre': 'Manuell',

        'misc.uncategorized': 'Unsorted'
    }
};

function t(key, params) {
    const lang = I18N[appLanguage] ? appLanguage : 'en';
    let text = I18N[lang][key];
    if (text === undefined) text = I18N.en[key];
    if (text === undefined) return key;
    if (params) {
        Object.keys(params).forEach(name => {
            text = text.split('{' + name + '}').join(String(params[name]));
        });
    }
    return text;
}

function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        el.setAttribute('title', t(el.getAttribute('data-i18n-title')));
    });
    document.documentElement.lang = appLanguage === 'de' ? 'de' : 'en';

    const select = document.getElementById('language-select');
    if (select) select.value = appLanguage;

    const playing = typeof currentMetadata !== 'undefined' && !!currentMetadata;
    const radio = typeof isRadioMode !== 'undefined' && isRadioMode;
    const viewingFav = typeof isViewingFavourite !== 'undefined' && isViewingFavourite;
    if (!playing && !radio && !viewingFav) {
        const title = document.getElementById('title');
        const details = document.getElementById('details');
        if (title) title.textContent = t('player.ready_title');
        if (details) details.textContent = t('player.ready_details');
    }
}

async function setAppLanguage(lang) {
    appLanguage = lang === 'de' ? 'de' : 'en';
    applyTranslations();
    window.dispatchEvent(new CustomEvent('language-changed', { detail: { lang: appLanguage } }));
    try {
        if (typeof callApi === 'function') await callApi('set_language', appLanguage);
    } catch (e) { /* Sprache wird beim naechsten Mal wieder geladen */ }
}

window.addEventListener('pywebviewready', async () => {
    let cfg = null;
    try {
        if (typeof callApi === 'function') cfg = await callApi('load_config');
    } catch (e) { cfg = null; }
    if (cfg && typeof cfg === 'object' && (cfg.language === 'de' || cfg.language === 'en')) {
        appLanguage = cfg.language;
    }
    applyTranslations();
    window.dispatchEvent(new CustomEvent('language-changed', { detail: { lang: appLanguage } }));
});
