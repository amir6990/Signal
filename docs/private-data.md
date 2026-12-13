# Private hub data (sealed files)

The repository is public. The hub's own outputs (Action desk, central verdict, models, forecasts, intelligence, the phone pack)
are published **sealed**: AES-256-GCM, key from one passphrase (PBKDF2-SHA256, 600,000 rounds). Code, the Excel files,
the public price shards (`stocks*.json`), `alert-status.json` and `cloud-probe.json` stay plain. Older commits keep the
plain copies they had; removing those needs a history rewrite, which is a separate decision.

| Where | How it reads the data |
|---|---|
| Cloud jobs | `node scripts/seal/seal.mjs open` after checkout, `close` before `git add` (secret `HUB_DATA_PASSPHRASE`) |
| Telegram bot | `hub-telegram/hubfeed.js` opens files in memory with the same secret |
| Desktop app, hub pages, iPhone app (`hub/m/`) | `hub/js/core/seal.js` wraps `fetch()`; asks the passphrase once per device and keeps the key there |
| Desktop publish (datasync) | seals private files before the commit once `hub/data/seal.json` exists |

Switching on: save the secret `HUB_DATA_PASSPHRASE` (Settings → Secrets and variables → Actions), merge, then run the
`seal-init` workflow once. Before that, every reader passes plain files through unchanged.

Local scripts that read `hub/data` directly (research, lab) need `HUB_DATA_PASSPHRASE=… node scripts/seal/seal.mjs open`
first and `close` (or `git checkout -- hub/data`) before committing.

Known limits: GitHub Actions logs and artifacts of a public repo are public; steps that print desk lines to the log
(for example `tee` in desk-daily) still show them there.
