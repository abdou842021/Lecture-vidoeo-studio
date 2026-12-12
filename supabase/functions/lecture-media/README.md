# Configure image generation

Lecture Studio's `lecture-media` Supabase Edge Function calls Cloudflare Workers AI. The API token is used only server-side.

## Required Cloudflare values

1. In Cloudflare, create an API token restricted to the account that owns Workers AI.
2. Grant the token the Workers AI Read and Workers AI Write permissions required by the account's API.
3. Copy the account ID and token.

## Add secrets to Supabase

Open the Lecture Studio Supabase project, then go to **Edge Functions → Secrets** and add:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`

Do not add either value to `VITE_*` variables, browser code, GitHub, or a public repository.

The deployed function is authenticated and requires a signed-in Studio user. It uses the Cloudflare model `@cf/black-forest-labs/flux-1-schnell`. Usage is metered by Cloudflare; check current pricing and account limits before generating assets.

## Current media workflow

- Generate an image from the scene inspector.
- The browser uploads the generated image to the private `studio-files` bucket.
- An `assets` row is recorded in the private media-library project.
- A temporary signed URL is attached to the scene for Remotion preview.
- Imported image and video files use the same private storage flow.

The storyboard is still demo/session state. Project persistence and refreshing signed URLs after reload are separate follow-up work. External video-generation APIs are not configured by this image integration.


## Multi-source stock media search

The same authenticated Edge Function also provides a server-side search proxy for stock media. Add any provider keys you want to enable under **Supabase → Edge Functions → Secrets**:

- `PEXELS_API_KEY` — Pexels photos and videos.
- `PIXABAY_API_KEY` — Pixabay photos and videos.
- `UNSPLASH_ACCESS_KEY` — Unsplash photos (not video).

Provider keys stay on the server; do not put them in browser environment variables or commit them. The editor's **Search all** option queries every configured provider and Wikimedia Commons, while the source selector allows a manual single-provider search. Search results display the source, creator and licence label; the source page should be opened to verify the individual asset's licence and attribution requirements before publication.

Wikimedia Commons search works without a provider key. If no stock provider keys are configured, the editor can still search Commons, but Pexels, Pixabay and Unsplash will report as unavailable. Provider quotas, rate limits and terms apply; these services are not unlimited. Stock search returns external media URLs; it does not yet mirror every selected stock file into private storage. Keep the original source link and attribution with the scene, and verify cross-origin playback/export for external video assets.
