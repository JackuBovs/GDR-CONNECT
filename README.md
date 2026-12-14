# GDR-CONNECT — TEST

GDR.3.15B1 + AUDIO CP16 experimental web client; corresponding host audio candidate CP15.
Upstream: https://github.com/evolJoaoBento/atlas-vtt-connect
License AGPL-3.0-only. See LICENSE and THIRD_PARTY_NOTICES.md.
Corresponding source: extract source/GDR-Connect-3.15B1-corresponding-source.zip, then overlay the files in source/audio-CP16/ (paths relative to source root). Node 22, npm ci, npm run build:page. Host: npm run build.
Browser audio requires explicit GM enablement and admitted player opt-in. Only Atlas native table mix, not microphone or system capture. Experimental TEST only; no campaign data.

GDR.3.16A player sheet workspace added on top of AUDIO CP16 (TEST): responsive sections, authorized resources and roll references, CSP-safe card fallback.
Corresponding source: extract the base archive, overlay audio-CP16, then overlay sheet-3.16A, in that order.

GDR.3.16B compact workspace: automatically loaded authorized resource editor, draft +/- and explicit save, audio control hidden while sheet open.
Corresponding source: extract the base archive, overlay audio-CP16, sheet-3.16A, then compact-3.16B, in that order.
