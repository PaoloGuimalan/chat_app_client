import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { GetFeedRequest } from "@/reusables/hooks/requests";
import PostItem from "../profile/user/PostItem";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { AuthenticationInterface, IPost } from "@/reusables/vars/interfaces";
import { NewPostModal } from "@/app/widgets/modals/CreatePost/NewPostModal";
import { useSelector } from "react-redux";
import PostItemLoader from "@/app/reusables/loaders/PostItemLoader";
import ServerBanner from "./banners/ServerBanner";
import PagesBanner from "./banners/PagesBanner";
import { Btn, Card, Icon, useTheme } from "@/reusables/design";
import { Avatar } from "@/reusables/design/primitives2";
import { getActiveAvatar } from "@/reusables/hooks/reusable";
import MomentsBoard from "../moments/MomentsBoard";
import { openStudioMoment } from "@/reusables/hooks/studio";

/**
 * `sidebar` renders to the RIGHT of the 680px column, inside this component's
 * scroll container rather than beside it. That placement is load-bearing: the
 * rail is `position: sticky`, and sticky resolves against the nearest
 * scrolling ancestor. Rendered as a sibling of <Feed /> it would sit outside
 * this scroller and simply scroll away instead of holding at the top.
 */
function Feed({ sidebar }: { sidebar?: React.ReactNode }) {
  const authentication = useSelector(
    (state: { authentication: AuthenticationInterface }) => state.authentication,
  );
  const entityId = authentication.active_entity_context?.id || authentication.user.entity_id;
  return <FeedContent key={entityId} authentication={authentication} sidebar={sidebar} />;
}

function FeedContent({ authentication, sidebar }: {
  authentication: AuthenticationInterface;
  sidebar?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const viewCacheEntityId = authentication.user.entity_id;

  const [posts, setPosts] = useState<IPost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState<"initial" | "more" | null>("initial");
  const [pageError, setPageError] = useState<"expired" | "failed" | null>(null);

  const [toggleNewPostModal, settoggleNewPostModal] = useState({
    toggle: false,
    withImage: false,
  });
  const [createposttext, setcreateposttext] = useState<string>("");
  const setComposerOpen = useCallback((toggle: boolean) => {
    settoggleNewPostModal((previous) => ({ ...previous, toggle }));
  }, []);

  const divcontentRef = useRef<HTMLDivElement | null>(null);
  const divlazyloaderRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const loadPage = useCallback(async (cursor: string | null, restart = false) => {
    if (requestRef.current && !restart) return;
    requestRef.current?.abort();
    const request = new AbortController();
    requestRef.current = request;
    setPageError(null);
    setLoading(cursor === null ? "initial" : "more");
    if (cursor === null) {
      setPosts([]);
      setNextCursor(null);
    }
    try {
      const response = await GetFeedRequest({
        current_user_id: viewCacheEntityId, cursor, range: 20, signal: request.signal,
      });
      if (requestRef.current !== request) return;
      setPosts((previous) => {
        const byId = new Map(previous.map((post) => [post.post_id, post]));
        for (const post of response.results) {
          if (!byId.has(post.post_id)) byId.set(post.post_id, post);
        }
        return Array.from(byId.values());
      });
      const { next } = response;
      setNextCursor(typeof next === "string" && next && next !== cursor ? next : null);
    } catch (error) {
      if (requestRef.current !== request) return;
      const status = (error as { status?: number } | null)?.status;
      setPageError(status === 410 ? "expired" : "failed");
    } finally {
      if (requestRef.current === request) {
        requestRef.current = null;
        setLoading(null);
      }
    }
  }, [viewCacheEntityId]);

  useEffect(() => {
    void loadPage(null);
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [loadPage]);

  useEffect(() => {
    const sentinel = divlazyloaderRef.current;
    if (!sentinel || !nextCursor || loading || pageError) return;
    let observing = true;
    const observer = new IntersectionObserver((entries) => {
      if (observing && entries.some((entry) => entry.isIntersecting)) void loadPage(nextCursor);
    }, { root: divcontentRef.current, rootMargin: "0px 0px 400px 0px" });
    observer.observe(sentinel);
    return () => {
      observing = false;
      observer.disconnect();
    };
  }, [loadPage, loading, nextCursor, pageError, posts.length]);

  useEffect(() => {
    const handler = () => {
      if (divcontentRef.current) {
        divcontentRef.current.scrollTop = 0;
      }
      void loadPage(null, true);
    };
    window.addEventListener("broadcast_reload_feed", handler);
    return () => {
      window.removeEventListener("broadcast_reload_feed", handler);
    };
  }, [loadPage]);

  const activeAvatar = getActiveAvatar(authentication);

  return (
    <div
      className="cl-redesign"
      data-theme={theme}
      ref={divcontentRef}
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: "auto",
        width: "100%",
      }}
    >
      <div
        className="cl-bleed-host"
        style={{
          display: "flex",
          flexDirection: "row",
          gap: 16,
          justifyContent: "center",
          alignItems: "flex-start",
          padding: "16px 18px 24px",
        }}
      >
        <div
          style={{
            maxWidth: 680,
            width: "100%",
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
          }}
        >
          {toggleNewPostModal.toggle && (
            <NewPostModal
              toShare={false}
              sharePreviewData={null}
              withImage={toggleNewPostModal.withImage}
              profileInfo={{
                id: authentication.user.userID,
                entityID: authentication.user.entity_id,
                username: authentication.user.username,
              }}
              otherEntityID={null}
              setcreateposttext={setcreateposttext}
              getpostprocess={() => {}}
              onclose={setComposerOpen}
            />
          )}


          <MomentsBoard />

          <Card pad={14} className="cl-bleed" style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <Avatar
                id={authentication.user.userID}
                entityId={
                  authentication.active_entity_context?.id ??
                  authentication.user.entity_id
                }
                name={activeAvatar.name}
                src={activeAvatar.src}
                size={42}
              />
              <input
                type="text"
                placeholder="Share something with your loop…"
                value={createposttext}
                onFocus={() =>
                  settoggleNewPostModal({ toggle: true, withImage: false })
                }
                onChange={(e) => setcreateposttext(e.target.value)}
                style={{
                  flex: 1,
                  height: 42,
                  border: "none",
                  outline: "none",
                  background: "var(--input)",
                  padding: "0 16px",
                  borderRadius: 21,
                  color: "var(--text)",
                  fontSize: "var(--fs-body)",
                }}
              />
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                marginTop: 10,
                paddingTop: 10,
                borderTop: "1px solid var(--border)",
              }}
            >
              <button
                onClick={() =>
                  settoggleNewPostModal({ toggle: true, withImage: true })
                }
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  height: 34,
                  padding: "0 12px",
                  border: "none",
                  background: "transparent",
                  borderRadius: "var(--r-sm)",
                  cursor: "pointer",
                  color: "var(--text-2)",
                  fontSize: "var(--fs-body-sm)",
                  fontWeight: 600,
                }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.background = "var(--surface-hover)")
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background = "transparent")
                }
              >
                <Icon n="image" s={20} c="var(--green)" />
                Photo
              </button>
              <button
                onClick={openStudioMoment}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  height: 34,
                  padding: "0 12px",
                  border: "none",
                  background: "transparent",
                  borderRadius: "var(--r-sm)",
                  cursor: "pointer",
                  color: "var(--text-2)",
                  fontSize: "var(--fs-body-sm)",
                  fontWeight: 600,
                }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.background = "var(--surface-hover)")
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background = "transparent")
                }
              >
                <Icon n="timelapse" s={20} c="var(--brand)" />
                Moment
              </button>
              <Btn
                size="sm"
                style={{
                  marginLeft: "auto",
                  opacity: createposttext.trim() ? 1 : 0.7,
                }}
                onClick={() =>
                  settoggleNewPostModal({ toggle: true, withImage: false })
                }
              >
                Post
              </Btn>
            </div>
          </Card>

          {posts.length === 0 && !loading && !pageError && (
            <Fragment>
              <Card
                pad={20}
                className="cl-bleed"
                style={{ marginBottom: 8, textAlign: "center" }}
              >
                <div
                  style={{
                    fontSize: "var(--fs-hero-sm)",
                    fontWeight: 800,
                    color: "var(--text)",
                    marginBottom: 6,
                  }}
                >
                  You're all caught up!
                </div>
                <div
                  style={{
                    fontSize: "var(--fs-body-sm)",
                    color: "var(--brand)",
                    fontWeight: 700,
                    letterSpacing: "0.02em",
                    marginBottom: 8,
                  }}
                >
                  Link · Share · Explore
                </div>
                <div
                  style={{
                    fontSize: "var(--fs-body-sm)",
                    color: "var(--text-2)",
                    lineHeight: 1.55,
                  }}
                >
                  A new way of connection. A visual connection, more visible and
                  interactable way of social media.
                </div>
              </Card>

              <Card pad={20} className="cl-bleed" style={{ marginBottom: 8 }}>
                <FeatureCardHeader icon="menu_book" title="Chatterloop Diary">
                  Have your daily life written, privately, or let someone see
                  it.
                </FeatureCardHeader>
                <FeatureRow
                  items={[
                    ["edit_calendar", "Take track of your entries"],
                    ["edit", "Write entries as many as you like"],
                    ["psychology", "Let people know a part of your thoughts"],
                  ]}
                />
                <div
                  style={{
                    textAlign: "center",
                    fontSize: "var(--fs-label)",
                    color: "var(--text-2)",
                    marginTop: 12,
                  }}
                >
                  Click{" "}
                  <a
                    href={`/${authentication.user.username}/diary`}
                    style={{ color: "var(--brand)", fontWeight: 700 }}
                  >
                    here
                  </a>{" "}
                  to get your writing started or view your existing entries.
                </div>
              </Card>

              <Card
                pad={20}
                style={{ marginBottom: 8 }}
                className="cl-bleed tw-flex tw-justify-center"
              >
                <ServerBanner />
              </Card>

              <Card pad={20} className="cl-bleed" style={{ marginBottom: 8 }}>
                <FeatureCardHeader icon="map" title="Map Feed">
                  Browse your feed in a new way. Walk, Travel, Drive, Share, and
                  Socialize interactively based on where you are. (In
                  Development)
                </FeatureCardHeader>
                <FeatureRow
                  items={[
                    ["directions_walk", "Socialize nearby while you walk."],
                    ["card_travel", "Document your travel on the map."],
                    ["drive_eta", "Connect to fellow drivers on the road."],
                    ["place", "Share your posts on the map."],
                  ]}
                />
                <div
                  style={{
                    textAlign: "center",
                    fontSize: "var(--fs-label)",
                    color: "var(--text-2)",
                    marginTop: 12,
                  }}
                >
                  Explore Map Feed now. Click{" "}
                  <a
                    href="/mapfeed"
                    style={{ color: "var(--brand)", fontWeight: 700 }}
                  >
                    here
                  </a>
                  .
                </div>
              </Card>

              <Card
                pad={20}
                style={{ marginBottom: 8 }}
                className="cl-bleed tw-flex tw-justify-center"
              >
                <PagesBanner />
              </Card>

              <Card pad={20} className="cl-bleed" style={{ marginBottom: 8 }}>
                <FeatureCardHeader
                  icon="extension"
                  title="Chatterloop Extension"
                >
                  Sick of switching social platforms frequently? Coming soon,
                  Chatterloop Extension will allow you to share contents from
                  different platforms to your Chatterloop account. (In
                  Development)
                </FeatureCardHeader>
                <FeatureRow
                  items={[
                    [
                      "extension",
                      "Will be first released in Chrome Browser as Extension.",
                    ],
                  ]}
                />
              </Card>
            </Fragment>
          )}

          {posts.length === 0
            ? loading === "initial"
              ? Array.from({ length: 10 }, (_, i: number) => (
                  <Card
                    pad={10}
                    style={{ marginBottom: 8 }}
                    key={i}
                    className="cl-bleed tw-flex tw-justify-center"
                  >
                    <PostItemLoader />
                  </Card>
                ))
              : null
            : posts.map((mp) => (
                <Card
                  pad={10}
                  style={{ marginBottom: 8 }}
                  key={mp.post_id}
                  className="cl-bleed tw-flex tw-justify-center"
                >
                  <PostItem isSharePreview={false} mp={mp} />
                </Card>
              ))}

          {posts.length > 0 && nextCursor && (
            <div ref={divlazyloaderRef} style={{ height: 1 }} aria-hidden="true" />
          )}
          {posts.length > 0 && loading === "more" && (
            <div
              role="status"
              aria-label="Loading more posts"
              style={{
                display: "flex",
                justifyContent: "center",
                padding: 16,
                color: "var(--text-3)",
              }}
            >
              <AiOutlineLoading3Quarters
                className="cl-spin"
                style={{ fontSize: 22 }}
              />
            </div>
          )}
          {pageError && (
            <div style={{ padding: 16, textAlign: "center" }}>
              <Btn
                variant="outline"
                onClick={() => void loadPage(pageError === "expired" ? null : nextCursor)}
              >
                {pageError === "expired" ? "Refresh feed" : "Try again"}
              </Btn>
            </div>
          )}
        </div>

        {sidebar}
      </div>
    </div>
  );
}

function FeatureCardHeader({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 4,
        }}
      >
        <Icon n={icon} s={20} c="var(--text-2)" />
        <span
          style={{
            fontSize: "var(--fs-section-title)",
            fontWeight: 750,
            color: "var(--text)",
            letterSpacing: "-0.01em",
          }}
        >
          {title}
        </span>
      </div>
      <div
        style={{
          fontSize: "var(--fs-label)",
          color: "var(--text-2)",
          lineHeight: 1.5,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function FeatureRow({ items }: { items: [string, string][] }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 12,
        justifyContent: "space-evenly",
      }}
    >
      {items.map(([icon, label], i) => (
        <div
          key={i}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
            flex: "1 1 110px",
            maxWidth: 160,
          }}
        >
          <Icon n={icon} s={44} c="var(--text-2)" />
          <span
            style={{
              fontSize: "var(--fs-caption)",
              color: "var(--text-2)",
              textAlign: "center",
              lineHeight: 1.35,
            }}
          >
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}

export default Feed;
