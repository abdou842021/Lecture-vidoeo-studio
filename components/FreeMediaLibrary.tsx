"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ExternalLink, Film, Image as ImageIcon, LoaderCircle, Search, X } from "lucide-react";

export type FreeMediaAsset = {
  id: string;
  provider: "Pexels" | "Pixabay" | "Wikimedia Commons" | "Openverse" | "Unsplash";
  kind: "image" | "video";
  title: string;
  thumbnailUrl: string;
  mediaUrl: string;
  sourceUrl: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  width?: number;
  height?: number;
  duration?: number;
  authorUrl?: string;
  downloadLocation?: string;
};

// Mirrors RENDERABLE_MEDIA_HOSTS / isRenderableMediaUrl in lib/media-search.ts
// (kept local because this is a client component and the lib module is
// server-oriented). https-only, no credentials, no explicit ports.
const RENDERABLE_HOSTS = ["images.unsplash.com", "plus.unsplash.com", "images.pexels.com", "videos.pexels.com", "cdn.pixabay.com", "upload.wikimedia.org", "thumb.wikimedia.org", "live.staticflickr.com", "farm.staticflickr.com", "staticflickr.com"];

function isRenderableAssetUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      RENDERABLE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith("." + host))
    );
  } catch {
    return false;
  }
}

type SearchResponse = {
  results: FreeMediaAsset[];
  providers: Record<string, string>;
  error?: string;
};

export default function FreeMediaLibrary({
  onClose,
  onSelect,
  initialQuery = ""
}: {
  onClose: () => void;
  onSelect: (asset: FreeMediaAsset) => void;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState<"all" | "image" | "video">("all");
  const [provider, setProvider] = useState("all");
  const [results, setResults] = useState<FreeMediaAsset[]>([]);
  const [providers, setProviders] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const visibleResults = useMemo(
    () => results.filter((asset) => (kind === "all" || asset.kind === kind) && (provider === "all" || asset.provider === provider)),
    [results, kind, provider]
  );

  // Shared prepare step for BOTH click and drag paths: Unsplash download
  // tracking must never be bypassable by dragging (it previously was,
  // silently violating the registration requirement) nor hard-blocking
  // an otherwise usable photo on a transient tracking failure.
  async function prepareAsset(asset: FreeMediaAsset) {
    if (asset.provider === "Unsplash" && asset.downloadLocation) {
      try {
        const tracked = await fetch("/api/media/unsplash-download", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ downloadLocation: asset.downloadLocation })
        });
        if (!tracked.ok) throw new Error("Unsplash download tracking could not be completed.");
      } catch (cause) {
        setError((cause instanceof Error ? cause.message : "Could not register this Unsplash selection.") + " The photo was not attached — try again.");
        return false;
      }
    }
    return true;
  }

  async function selectAsset(asset: FreeMediaAsset) {
    if (await prepareAsset(asset)) onSelect(asset);
  }

  async function runSearch(term: string) {
    if (term.trim().length < 2) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/media/search?q=${encodeURIComponent(term.trim().slice(0, 100))}`);
      const data = await response.json() as SearchResponse;
      if (!response.ok) throw new Error(data.error || "Media search failed.");
      setResults(data.results || []);
      setProviders(data.providers || {});
      if (!data.results?.length) setError("No results were returned. Check the provider connections or try another search phrase.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Media search failed.");
    } finally {
      setLoading(false);
    }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (query.trim().length < 2) {
      setError("Enter at least two characters.");
      return;
    }
    await runSearch(query);
  }

  useEffect(() => {
    if (initialQuery.trim().length >= 2) void runSearch(initialQuery);
    // Search once when the media panel opens for the currently selected scene.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  return (
    <div className="media-library-overlay" role="dialog" aria-modal="true" aria-labelledby="media-library-title">
      <section className="media-library-dialog">
        <header className="media-library-header">
          <div><span>FREE STOCK MEDIA</span><h2 id="media-library-title">Media library</h2><p>Search stock photos, illustrations, diagrams and video clips across multiple free libraries.</p></div>
          <button className="media-library-close" onClick={onClose} aria-label="Close media library"><X size={19} /></button>
        </header>

        <form className="media-search-form" onSubmit={search}>
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a topic, object, place or action…" aria-label="Search stock media" autoFocus />
          <button type="submit" disabled={loading || query.trim().length < 2}>{loading ? <LoaderCircle className="media-spin" size={16} /> : "Search"}</button>
        </form>

        <div className="media-library-toolbar">
          <div className="media-kind-tabs">
            <button type="button" className={kind === "all" ? "active" : ""} onClick={() => setKind("all")}>All</button>
            <button type="button" className={kind === "image" ? "active" : ""} onClick={() => setKind("image")}><ImageIcon size={13} /> Photos</button>
            <button type="button" className={kind === "video" ? "active" : ""} onClick={() => setKind("video")}><Film size={13} /> Videos</button>
          </div>
          <div className="media-filter-row"><label htmlFor="media-provider-filter">Source</label><select id="media-provider-filter" value={provider} onChange={(event) => setProvider(event.target.value)}><option value="all">All sources</option><option value="Pixabay">Pixabay</option><option value="Pexels">Pexels</option><option value="Wikimedia Commons">Wikimedia Commons</option><option value="Openverse">Openverse</option><option value="Unsplash">Unsplash</option></select><span>{visibleResults.length} results</span></div>
        </div>

        <div className="media-provider-status">
          {Object.entries(providers).map(([name, status]) => <span key={name}><b>{name}</b> · {status}</span>)}
        </div>

        {error && <p className="media-library-message">{error}</p>}
        <div className="media-results-grid">
          {visibleResults.map((asset) => (
            <article className="media-result-card" key={asset.id} draggable onDragStart={async (event) => {
              event.preventDefault();
              if (!(await prepareAsset(asset))) return;
              event.dataTransfer.setData("application/json", JSON.stringify(asset));
              event.dataTransfer.effectAllowed = "copy";
            }} title="Drag onto the canvas to attach">
              <div className="media-result-preview">
                {asset.kind === "video" ? (
                  <video src={asset.mediaUrl} poster={asset.thumbnailUrl} muted loop playsInline preload="metadata" onMouseEnter={(e) => { void e.currentTarget.play().catch(() => undefined); }} onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0; }} />
                ) : (
                  <img src={asset.thumbnailUrl} alt={asset.title} loading="lazy" />
                )}
                <span>{asset.kind === "video" ? "VIDEO" : "PHOTO"}</span>
              </div>
              <div className="media-result-info">
                <strong title={asset.title}>{asset.title}</strong>
                <small>{asset.provider}{asset.author ? <> · {asset.authorUrl ? <a href={asset.authorUrl} target="_blank" rel="noreferrer">{asset.author}</a> : asset.author}</> : ""}</small>
                <small>{asset.license || "Review source license"}</small>
                {!isRenderableAssetUrl(asset.mediaUrl) && <small style={{ color: "#b45309" }}>Preview only — host not renderable into MP4</small>}
                <div>
                  <button type="button" title={isRenderableAssetUrl(asset.mediaUrl) ? undefined : "Preview works, but this host cannot be rendered into the MP4 export"} onClick={() => selectAsset(asset)}>Add to scene</button>
                  <a href={asset.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={12} /> Source</a>
                </div>
              </div>
            </article>
          ))}
        </div>

        <footer className="media-library-footer">
          <span>Review each source page and license before publishing. Unsplash selections are attribution-linked and registered with its API. Pixabay image URLs are temporary previews: download a local copy before publishing; permanent hotlinking is not permitted.</span>
          <div>
            <a href="https://www.pexels.com/" target="_blank" rel="noreferrer">Pexels</a>
            <a href="https://pixabay.com/" target="_blank" rel="noreferrer">Pixabay</a>
            <a href="https://commons.wikimedia.org/" target="_blank" rel="noreferrer">Wikimedia Commons</a><a href="https://mixkit.co/" target="_blank" rel="noreferrer">Mixkit</a><a href="https://coverr.co/" target="_blank" rel="noreferrer">Coverr</a>
          </div>
        </footer>
      </section>
    </div>
  );
}
