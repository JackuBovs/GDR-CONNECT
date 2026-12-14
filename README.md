# GDR-CONNECT — TEST

GDR.3.15B1 + AUDIO CP16 experimental web client; corresponding host audio candidate CP15.
Upstream: https://github.com/evolJoaoBento/atlas-vtt-connect
License AGPL-3.0-only. See LICENSE and THIRD_PARTY_NOTICES.md.
Corresponding source: extract source/GDR-Connect-3.15B1-corresponding-source.zip, then overlay the files in source/audio-CP16/ (paths relative to source root). Node 22, npm ci, npm run build:page. Host: npm run build.
Browser audio requires explicit GM enablement and admitted player opt-in. Only Atlas native table mix, not microphone or system capture. Experimental TEST only; no campaign data.
