# Dark forecast (Windy plugin)

Dark mode for the Windy location forecast: table, meteogram, airgram, waves…
The setting persists after the plugin panel is closed, and turning it off restores everything to its original look.

## Development

```bash
npm i
npm start
```

1. Open <https://localhost:9999/plugin.js> and accept the self-signed certificate.
2. Go to <https://www.windy.com/developer-mode> and load the plugin from `https://localhost:9999/plugin.js`.

## Build and publish

```bash
npm run build
```

Output goes to `dist/`. Publishing is done by the `publish-plugin` GitHub Actions workflow (manual trigger),
which needs a `WINDY_API_KEY` repository secret (a Windy Plugins API key from <https://api.windy.com/keys>).

## Structure

- `src/plugin.svelte` – plugin UI (toggle, open forecast)
- `src/darkForecast.ts` – dark mode logic
- `src/pluginConfig.ts` – plugin metadata

Windy plugin docs: <https://docs.windy-plugins.com/>
