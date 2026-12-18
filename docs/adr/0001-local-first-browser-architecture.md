# Local-first browser architecture

Melo Player is a long-lived personal tool that runs entirely in the desktop browser: a React and TypeScript single-page application with no backend, accounts or cloud sync. Song audio, cover art, lyrics, text edits, the Working Appearance and named Presets stay on the user's machine. Song information is read only from the selected local audio file or supplied by the user, with no online lyric or cover lookup and no network request carrying song data. The app ships its own styles and fonts so the core experience does not depend on runtime CDNs.

This keeps a private music library local and works offline, while avoiding third-party service and copyright dependencies. The trade-off is narrower automatic coverage: missing information is completed in the settings drawer instead of being fetched from the network. Online matching or cloud sync would require a new decision.
