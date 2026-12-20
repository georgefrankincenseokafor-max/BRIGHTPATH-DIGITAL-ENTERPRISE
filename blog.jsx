import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

function BlogApp() {
  const [posts, setPosts] = useState([]);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [liveUpdating, setLiveUpdating] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [connectionState, setConnectionState] = useState("connecting");
  const filtersRef = useRef({ query, category });
  filtersRef.current = { query, category };

  async function loadPosts(searchQuery = query, selectedCategory = category) {
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (selectedCategory !== "All") params.set("category", selectedCategory);
      const response = await fetch("/api/blog/posts?" + params.toString());
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "The blog could not be loaded");
      setPosts(data);
      setStatus("ready");
      setError("");
    } catch (requestError) {
      setStatus("error");
      setError(requestError.message);
    }
  }

  useEffect(() => {
    loadPosts();
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => loadPosts(query, category), 180);
    return () => window.clearTimeout(timeout);
  }, [query, category]);

  useEffect(() => {
    if (!("EventSource" in window)) {
      setConnectionState("unsupported");
      return undefined;
    }

    const events = new EventSource("/api/events");
    const onBlogUpdate = () => {
      setLiveUpdating(true);
      loadPosts(filtersRef.current.query, filtersRef.current.category).finally(() => {
        window.setTimeout(() => setLiveUpdating(false), 700);
      });
    };
    const onOpen = () => setConnectionState("connected");
    const onError = () => setConnectionState("reconnecting");

    events.addEventListener("blog", onBlogUpdate);
    events.addEventListener("open", onOpen);
    events.addEventListener("error", onError);
    return () => events.close();
  }, []);

  return (
    <>
      <div className="blog-toolbar">
        <p className="eyebrow">LATEST STORIES</p>
        <span className={"live-status" + (liveUpdating ? " updating" : "") + (status === "ready" ? " connected" : "")}>
          <i></i>
          {connectionState === "connected" ? (liveUpdating ? "Updating" : "Live updates") : connectionState === "unsupported" ? "Refresh for updates" : "Reconnecting..."}
        </span>
        <a className="btn primary blog-contribute-link" href="portal.html#community-blog">Write a community story <span aria-hidden="true">→</span></a>
      </div>
      <div className="blog-controls">
        <label>
          <span className="sr-only">Search articles</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search articles" />
        </label>
        <label>
          <span className="sr-only">Filter by category</span>
          <select value={category} onChange={event => setCategory(event.target.value)}>
            {["All", ...new Set(posts.map(post => post.category).filter(Boolean))].map(name =>
              <option key={name} value={name}>{name}</option>
            )}
          </select>
        </label>
      </div>
      {status === "loading" && <p className="muted-status">Loading published stories...</p>}
      {status === "error" && <p className="status-error">{error}</p>}
      {status !== "loading" && status !== "error" && (
        <div className="blog-grid" aria-live="polite">
          {posts.length ? posts.map((post, index) => {
            const date = new Date(post.created_at).toLocaleDateString(undefined, {
              year: "numeric",
              month: "long",
              day: "numeric"
            });
            const words = post.body.trim().split(/\s+/).length;
            const minutes = Math.max(1, Math.ceil(words / 220));
            async function sharePost() {
              const url = window.location.href.split("#")[0] + "#post-" + post.slug;
              if (navigator.share) {
                await navigator.share({ title: post.title, text: post.excerpt, url });
              } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(url);
              }
            }
            return (
              <article className="blog-card" id={"post-" + post.slug} key={post.id}>
                <div className="blog-card-meta">
                  <span>{post.featured ? "Featured" : post.category || "BrightPath Journal"}</span>
                  <time dateTime={post.created_at}>{date}</time>
                </div>
                <h2>{post.title}</h2>
                <p>{post.excerpt}</p>
                <p className="blog-author">By {post.author_name || "BrightPath Digital Enterprise"}</p>
                <div className="blog-card-footer">
                  <span>{minutes} min read</span>
                  <span>{post.views || 0} views</span>
                  <button type="button" onClick={sharePost} aria-label={"Share " + post.title}>Share</button>
                </div>
                <details>
                  <summary>Read story <span aria-hidden="true">→</span></summary>
                  <div className="blog-body">
                    {post.body.split(/\n\s*\n/).map((paragraph, paragraphIndex) => (
                      <p key={paragraphIndex}>
                        {paragraph.split("\n").map((line, lineIndex, lines) => (
                          <React.Fragment key={lineIndex}>
                            {line}{lineIndex < lines.length - 1 && <br />}
                          </React.Fragment>
                        ))}
                      </p>
                    ))}
                  </div>
                </details>
              </article>
            );
          }) : <p className="muted-status">No published stories yet.</p>}
        </div>
      )}
    </>
  );
}

const container = document.querySelector("#blog-react-root");
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <BlogApp />
    </React.StrictMode>
  );
}
