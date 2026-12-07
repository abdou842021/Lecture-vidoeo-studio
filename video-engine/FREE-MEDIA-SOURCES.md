# Free media sources

Lecture Video Studio includes a server-side search adapter for free stock media.

## Providers

- **Wikimedia Commons** works without an API key. Each file can have a different license; always open its file page and verify the license and attribution requirements.
- **Pixabay** requires a free API key. Set `PIXABAY_API_KEY` in the server environment. Pixabay asks API clients to cache results for 24 hours, show the source, avoid automated mass-download behavior, and download assets to your own storage rather than permanently hotlinking image URLs.
- **Pexels** is supported when `PEXELS_API_KEY` is available. The Pexels API is free and has default request quotas, but key issuance is currently reported as paused by Pexels. Existing keys can still be configured. Pexels requires visible attribution to the platform and asks that photographers be credited where possible.
- **Mixkit** and **Coverr** are listed as manual discovery sources only. No undocumented scraping or unofficial endpoints are used.

## Environment variables

Add these only to the server environment (Render or another Node host), never to `NEXT_PUBLIC_*` variables:

```env
PIXABAY_API_KEY=your_pixabay_key
PEXELS_API_KEY=your_existing_pexels_key
```

The search endpoint still works with Wikimedia Commons if neither key is configured.

## Endpoint and behavior

- `GET /api/media/search?q=...`
- Search results are normalized into a common media-asset shape.
- Provider credentials remain server-side.
- Search responses are cached in the running process for 24 hours to respect Pixabay's cache guidance.
- The endpoint has a small in-memory per-IP request guard; deploy an authenticated, shared rate limiter before exposing it to a large public audience.
- The editor attaches a selected result to the current scene and keeps its source and license details.
- The current editor preview uses a remote media URL for convenience. Before a production export, download selected assets into controlled project storage and render from those stored copies. Do not rely on Pixabay image hotlinks for permanent use.

## Important limitations

This integration searches media; it does not grant ownership of the media or override each file's license. License metadata can be incomplete or malformed, especially on Commons, so the source page is authoritative. It does not yet implement persistent media storage, automatic license adjudication, or the final MP4 render pipeline.
