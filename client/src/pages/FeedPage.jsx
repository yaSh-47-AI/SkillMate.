import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowBigDown,
  ArrowBigUp,
  Bookmark,
  Check,
  Flame,
  ImagePlus,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { studioApi } from '../api/studio.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Avatar } from '../components/ui/Avatar.jsx';
import { BottomSheet } from '../components/ui/BottomSheet.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { FALLBACK_SKILLS } from '../components/ui/SkillPicker.jsx';
import { formatRelativeTime } from '../utils/formatters.js';

const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const ACCEPTED_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

function formatPostAge(isoString) {
  const rel = formatRelativeTime(isoString);
  if (!rel) return '';
  if (rel === 'now') return 'just now';
  if (/^\d+[mhd]$/.test(rel)) return `${rel} ago`;
  return rel;
}

function FeedSkeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="rounded-2xl bg-[#121215] border border-white/[0.08] p-5 space-y-4 animate-pulse"
        >
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-[#18181B]" />
            <div className="space-y-1.5 flex-1">
              <div className="h-3.5 w-36 rounded bg-[#18181B]" />
              <div className="h-3 w-24 rounded bg-[#18181B]" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-4 w-3/4 rounded bg-[#18181B]" />
            <div className="h-3.5 w-full rounded bg-[#18181B]" />
            <div className="h-3.5 w-5/6 rounded bg-[#18181B]" />
          </div>
          <div className="h-8 w-56 rounded-full bg-[#18181B]" />
        </div>
      ))}
    </div>
  );
}

export function FeedPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const highlightedPostId = searchParams.get('post');

  const [filter, setFilter] = useState('all'); // 'all' | 'saved'
  const [sort, setSort] = useState('new'); // 'new' | 'top'
  const [activeTag, setActiveTag] = useState('');

  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  // Create Post modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [skillTag, setSkillTag] = useState('');
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaPreview, setMediaPreview] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState('');
  const fileInputRef = useRef(null);

  // Comments drawer per post
  const [openComments, setOpenComments] = useState({}); // { [postId]: boolean }
  const [commentsByPost, setCommentsByPost] = useState({}); // { [postId]: Comment[] }
  const [loadingComments, setLoadingComments] = useState({}); // { [postId]: boolean }
  const [commentDrafts, setCommentDrafts] = useState({}); // { [postId]: string }
  const [submittingComment, setSubmittingComment] = useState({}); // { [postId]: boolean }

  // Delete / Share / Lightbox state
  const [deletingId, setDeletingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [lightboxImage, setLightboxImage] = useState(null); // { url, title }
  const lightboxRef = useRef(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await studioApi.getFeed({ filter, sort, tag: activeTag });
      setPosts(data.posts || []);
    } catch (err) {
      setErrorMessage(err.message || 'Could not load feed.');
    } finally {
      setLoading(false);
    }
  }, [filter, sort, activeTag]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  // Cleanup object URL when preview changes or unmounts
  useEffect(() => {
    return () => {
      if (mediaPreview?.url) {
        URL.revokeObjectURL(mediaPreview.url);
      }
    };
  }, [mediaPreview]);

  // Lightbox dialog sync
  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;
    if (lightboxImage && !dialog.open) {
      dialog.showModal();
    } else if (!lightboxImage && dialog.open) {
      dialog.close();
    }
  }, [lightboxImage]);

  const clearSelectedMedia = () => {
    if (mediaPreview?.url) {
      URL.revokeObjectURL(mediaPreview.url);
    }
    setMediaFile(null);
    setMediaPreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSelectFile = (file) => {
    if (!file) return;
    setCreateError('');

    if (!ACCEPTED_TYPES.has(file.type)) {
      setCreateError(
        'Unsupported file type. Choose JPG, PNG, WEBP, GIF, MP4, or WEBM.'
      );
      return;
    }

    if (file.size > MAX_MEDIA_BYTES) {
      setCreateError('File exceeds the 25MB size limit.');
      return;
    }

    if (mediaPreview?.url) {
      URL.revokeObjectURL(mediaPreview.url);
    }

    const url = URL.createObjectURL(file);
    const kind = file.type.startsWith('video/') ? 'video' : 'image';
    setMediaFile(file);
    setMediaPreview({ url, kind, name: file.name });
  };

  const resetCreateForm = () => {
    setTitle('');
    setBody('');
    setSkillTag('');
    setCreateError('');
    clearSelectedMedia();
  };

  const handleCreatePost = async (event) => {
    event.preventDefault();
    setCreateError('');

    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (trimmedTitle.length < 2) {
      setCreateError('Add a title of at least 2 characters.');
      return;
    }
    if (!trimmedBody && !mediaFile) {
      setCreateError('Write a description or attach a photo/video.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('title', trimmedTitle);
      formData.append('body', trimmedBody);
      if (skillTag.trim()) {
        formData.append('skill_tag', skillTag.trim());
      }
      if (mediaFile) {
        formData.append('media', mediaFile);
      }

      const res = await studioApi.createPost(formData);
      if (res?.post) {
        setPosts((prev) => [res.post, ...prev]);
      }
      setCreateOpen(false);
      resetCreateForm();
    } catch (err) {
      setCreateError(err.message || 'Failed to publish post.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (postId, voteValue) => {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const prevVote = target.user_vote;
    const prevLikes = target.likes_count;
    const prevDislikes = target.dislikes_count;

    const nextVote = prevVote === voteValue ? 0 : voteValue;
    let nextLikes = prevLikes;
    let nextDislikes = prevDislikes;

    if (prevVote === 1) nextLikes = Math.max(0, nextLikes - 1);
    if (prevVote === -1) nextDislikes = Math.max(0, nextDislikes - 1);
    if (nextVote === 1) nextLikes += 1;
    if (nextVote === -1) nextDislikes += 1;

    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId
          ? {
              ...p,
              user_vote: nextVote,
              likes_count: nextLikes,
              dislikes_count: nextDislikes,
            }
          : p
      )
    );

    try {
      const res = await studioApi.votePost(postId, voteValue);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                user_vote: res.user_vote,
                likes_count: res.likes_count,
                dislikes_count: res.dislikes_count,
              }
            : p
        )
      );
    } catch {
      // Rollback on failure
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                user_vote: prevVote,
                likes_count: prevLikes,
                dislikes_count: prevDislikes,
              }
            : p
        )
      );
    }
  };

  const handleToggleSave = async (postId) => {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;

    const prevSaved = target.is_saved;
    setPosts((prev) => {
      const updated = prev.map((p) =>
        p.id === postId ? { ...p, is_saved: !prevSaved } : p
      );
      if (filter === 'saved' && prevSaved) {
        return updated.filter((p) => p.id !== postId);
      }
      return updated;
    });

    try {
      const res = await studioApi.savePost(postId);
      if (filter === 'saved' && !res.is_saved) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      } else {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId ? { ...p, is_saved: res.is_saved } : p
          )
        );
      }
    } catch {
      loadFeed();
    }
  };

  const handleToggleComments = async (postId) => {
    const isCurrentlyOpen = Boolean(openComments[postId]);
    setOpenComments((prev) => ({ ...prev, [postId]: !isCurrentlyOpen }));

    if (!isCurrentlyOpen && !commentsByPost[postId]) {
      setLoadingComments((prev) => ({ ...prev, [postId]: true }));
      try {
        const res = await studioApi.getPostComments(postId);
        setCommentsByPost((prev) => ({
          ...prev,
          [postId]: res.comments || [],
        }));
      } catch {
        setCommentsByPost((prev) => ({ ...prev, [postId]: [] }));
      } finally {
        setLoadingComments((prev) => ({ ...prev, [postId]: false }));
      }
    }
  };

  const handleSubmitComment = async (event, postId) => {
    event.preventDefault();
    const content = (commentDrafts[postId] || '').trim();
    if (!content) return;

    setSubmittingComment((prev) => ({ ...prev, [postId]: true }));
    try {
      const res = await studioApi.addPostComment(postId, content);
      if (res?.comment) {
        setCommentsByPost((prev) => ({
          ...prev,
          [postId]: [...(prev[postId] || []), res.comment],
        }));
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, comments_count: res.comments_count ?? p.comments_count + 1 }
              : p
          )
        );
        setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      }
    } catch (err) {
      setErrorMessage(err.message || 'Could not post comment.');
    } finally {
      setSubmittingComment((prev) => ({ ...prev, [postId]: false }));
    }
  };

  const handleDeletePost = async (postId) => {
    setDeletingId(postId);
    try {
      await studioApi.deletePost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err) {
      setErrorMessage(err.message || 'Could not delete post.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleShare = async (postId) => {
    const shareUrl = `${window.location.origin}/feed?post=${postId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(postId);
      setTimeout(() => {
        setCopiedId((current) => (current === postId ? null : current));
      }, 2000);
    } catch {
      // Fallback if clipboard API is unavailable
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5 min-w-0">
      {/* Header & Controls */}
      <header className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
              Feed
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-0.5">
              Share demos, study notes, and skill breakthroughs.
            </p>
          </div>
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              setCreateError('');
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Post</span>
          </Button>
        </div>

        {/* Filter Pills + Sort */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Feed filter"
            className="inline-flex items-center rounded-full bg-[#121215] border border-white/[0.08] p-1"
          >
            {[
              { id: 'all', label: 'All Posts' },
              { id: 'saved', label: 'Saved' },
            ].map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#6366F1] text-white'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {activeTag && (
              <button
                type="button"
                onClick={() => setActiveTag('')}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#6366F1]/15 border border-[#6366F1]/30 px-3 py-1.5 text-xs font-medium text-[#818CF8] hover:bg-[#6366F1]/25 transition-colors cursor-pointer"
              >
                <span>#{activeTag}</span>
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}

            <label htmlFor="feed-sort" className="sr-only">
              Sort posts
            </label>
            <select
              id="feed-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-full bg-[#121215] border border-white/[0.08] px-3.5 py-1.5 text-xs font-semibold text-[#FAFAFA] focus:outline-none focus:border-[#6366F1]/80 cursor-pointer"
            >
              <option value="new">Newest</option>
              <option value="top">Top</option>
            </select>
          </div>
        </div>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-4 py-3 text-xs text-[#F87171]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Feed Content */}
      {loading ? (
        <FeedSkeleton />
      ) : posts.length === 0 ? (
        <Card className="p-8 text-center space-y-3">
          <div className="mx-auto h-11 w-11 rounded-2xl bg-[#18181B] border border-white/[0.08] flex items-center justify-center text-[#818CF8]">
            {filter === 'saved' ? (
              <Bookmark className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Flame className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#FAFAFA]">
              {filter === 'saved' ? 'No saved posts' : 'No posts yet'}
            </h2>
            <p className="text-sm text-[#A1A1AA] max-w-sm mx-auto">
              {filter === 'saved'
                ? 'Bookmark posts you want to revisit and they will appear here.'
                : activeTag
                ? `No posts tagged with #${activeTag} yet.`
                : 'Be the first to share a project demo, note, or question with peers.'}
            </p>
          </div>
          <div className="pt-1 flex justify-center gap-2">
            {filter === 'saved' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setFilter('all')}
              >
                Browse all posts
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCreateOpen(true)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create first post</span>
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isOwner = post.user_id === user?.id;
            const commentsOpen = Boolean(openComments[post.id]);
            const comments = commentsByPost[post.id] || [];
            const isHighlighted = highlightedPostId === post.id;

            return (
              <Card
                key={post.id}
                className={`p-4 sm:p-5 space-y-3.5 transition-colors ${
                  isHighlighted ? 'border-[#6366F1]/50' : ''
                }`}
              >
                {/* Post Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={post.author?.fullName}
                      src={post.author?.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#FAFAFA] truncate">
                          {post.author?.fullName || 'Student'}
                        </span>
                        <span className="text-xs text-[#71717A] tabular-nums">
                          · {formatPostAge(post.created_at)}
                        </span>
                      </div>
                      {post.author?.college && (
                        <p className="text-xs text-[#A1A1AA] truncate">
                          {post.author.college}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {post.skill_tag && (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveTag((prev) =>
                            prev.toLowerCase() === post.skill_tag.toLowerCase()
                              ? ''
                              : post.skill_tag
                          )
                        }
                        className="rounded-full bg-[#6366F1]/14 border border-[#6366F1]/25 px-2.5 py-1 text-[11px] font-semibold text-[#818CF8] hover:bg-[#6366F1]/25 transition-colors cursor-pointer"
                      >
                        {post.skill_tag}
                      </button>
                    )}

                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => handleDeletePost(post.id)}
                        disabled={deletingId === post.id}
                        aria-label="Delete post"
                        title="Delete post"
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-[#71717A] hover:text-[#F87171] hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {deletingId === post.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Post Content */}
                <div className="space-y-2">
                  <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#FAFAFA] leading-snug">
                    {post.title}
                  </h2>
                  {post.body && (
                    <p className="text-sm text-[#A1A1AA] leading-relaxed whitespace-pre-wrap break-words max-w-[68ch]">
                      {post.body}
                    </p>
                  )}
                </div>

                {/* Media Container */}
                {post.media_url && post.media_type === 'image' && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({ url: post.media_url, title: post.title })
                    }
                    className="block w-full rounded-xl overflow-hidden border border-white/[0.08] bg-[#09090B] cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                  >
                    <img
                      src={post.media_url}
                      alt={post.title}
                      loading="lazy"
                      className="w-full max-h-[480px] object-cover"
                    />
                  </button>
                )}

                {post.media_url && post.media_type === 'video' && (
                  <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-[#09090B]">
                    <video
                      src={post.media_url}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-[480px] bg-black"
                    />
                  </div>
                )}

                {/* Reddit-style Action Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {/* Like / Dislike Segmented Pill */}
                  <div className="inline-flex items-center rounded-full bg-[#18181B] border border-white/[0.08] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleVote(post.id, 1)}
                      aria-label="Upvote"
                      aria-pressed={post.user_vote === 1}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        post.user_vote === 1
                          ? 'bg-[#6366F1]/20 text-[#818CF8]'
                          : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.05]'
                      }`}
                    >
                      <ArrowBigUp
                        className={`h-4 w-4 ${
                          post.user_vote === 1 ? 'fill-current' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">{post.likes_count}</span>
                    </button>

                    <div className="w-px h-4 bg-white/10" aria-hidden="true" />

                    <button
                      type="button"
                      onClick={() => handleVote(post.id, -1)}
                      aria-label="Downvote"
                      aria-pressed={post.user_vote === -1}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        post.user_vote === -1
                          ? 'bg-rose-500/15 text-[#F87171]'
                          : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.05]'
                      }`}
                    >
                      <ArrowBigDown
                        className={`h-4 w-4 ${
                          post.user_vote === -1 ? 'fill-current' : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">{post.dislikes_count}</span>
                    </button>
                  </div>

                  {/* Comments Toggle */}
                  <button
                    type="button"
                    onClick={() => handleToggleComments(post.id)}
                    aria-expanded={commentsOpen}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      commentsOpen
                        ? 'bg-[#6366F1]/15 border-[#6366F1]/35 text-[#818CF8]'
                        : 'bg-[#18181B] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/[0.16]'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="tabular-nums">{post.comments_count}</span>
                  </button>

                  {/* Save Toggle */}
                  <button
                    type="button"
                    onClick={() => handleToggleSave(post.id)}
                    aria-label={post.is_saved ? 'Remove from saved' : 'Save post'}
                    aria-pressed={post.is_saved}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      post.is_saved
                        ? 'bg-[#6366F1]/15 border-[#6366F1]/35 text-[#818CF8]'
                        : 'bg-[#18181B] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/[0.16]'
                    }`}
                  >
                    <Bookmark
                      className={`h-3.5 w-3.5 ${
                        post.is_saved ? 'fill-[#6366F1] text-[#818CF8]' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>{post.is_saved ? 'Saved' : 'Save'}</span>
                  </button>

                  {/* Share */}
                  <button
                    type="button"
                    onClick={() => handleShare(post.id)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#18181B] border border-white/[0.08] px-3.5 py-1.5 text-xs font-semibold text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/[0.16] transition-colors cursor-pointer"
                  >
                    {copiedId === post.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
                        <span className="text-[#10B981]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Share</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Inline Comments Section */}
                {commentsOpen && (
                  <div className="pt-3 border-t border-white/[0.08] space-y-3">
                    <form
                      onSubmit={(e) => handleSubmitComment(e, post.id)}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={commentDrafts[post.id] || ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({
                            ...prev,
                            [post.id]: e.target.value,
                          }))
                        }
                        placeholder="Write a reply…"
                        aria-label="Write a reply"
                        maxLength={2000}
                        className="studio-input flex-1 min-w-0 rounded-full bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-4 py-2 text-xs text-[#FAFAFA] placeholder:text-[#71717A]"
                      />
                      <button
                        type="submit"
                        disabled={
                          submittingComment[post.id] ||
                          !(commentDrafts[post.id] || '').trim()
                        }
                        aria-label="Send reply"
                        className="h-9 w-9 rounded-full bg-[#6366F1] text-white hover:bg-[#4F46E5] flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {submittingComment[post.id] ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </form>

                    {loadingComments[post.id] ? (
                      <p className="text-xs text-[#71717A] py-1">Loading comments…</p>
                    ) : comments.length === 0 ? (
                      <p className="text-xs text-[#71717A] py-1">
                        No replies yet. Start the thread.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {comments.map((comment) => (
                          <div
                            key={comment.id}
                            className="flex items-start gap-2.5 rounded-xl bg-[#09090B]/60 border border-white/[0.06] px-3 py-2.5"
                          >
                            <Avatar
                              name={comment.author?.fullName}
                              src={comment.author?.avatarUrl}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-semibold text-[#FAFAFA]">
                                  {comment.author?.fullName || 'Student'}
                                </span>
                                <span className="text-[11px] text-[#71717A] tabular-nums">
                                  {formatPostAge(comment.created_at)}
                                </span>
                              </div>
                              <p className="text-xs text-[#A1A1AA] mt-0.5 leading-relaxed whitespace-pre-wrap break-words">
                                {comment.content}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Post Modal */}
      <BottomSheet
        open={createOpen}
        onClose={() => {
          if (!submitting) {
            setCreateOpen(false);
          }
        }}
        title="New Post"
        subtitle="Share a project demo, study breakdown, or resource"
      >
        <form onSubmit={handleCreatePost} className="space-y-4">
          <Input
            id="post-title"
            label="Title"
            placeholder="Built a real-time WebRTC whiteboard in React"
            required
            minLength={2}
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="post-body"
              className="text-xs font-semibold tracking-wide text-[#A1A1AA]"
            >
              Description
            </label>
            <textarea
              id="post-body"
              rows={3}
              maxLength={5000}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="What did you learn, build, or want feedback on?"
              className="studio-input w-full rounded-xl bg-[#09090B] border border-white/[0.08] focus:border-[#6366F1]/80 px-3.5 py-2.5 text-sm text-[#FAFAFA] placeholder:text-[#71717A] resize-none transition-colors"
            />
          </div>

          <div className="space-y-2">
            <Input
              id="post-skill-tag"
              label="Skill tag (optional)"
              placeholder="React, Figma, Python..."
              maxLength={40}
              value={skillTag}
              onChange={(e) => setSkillTag(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5">
              {FALLBACK_SKILLS.slice(0, 6).map((tag) => {
                const selected = skillTag.trim().toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSkillTag(selected ? '' : tag)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#6366F1]/20 border-[#6366F1]/40 text-[#818CF8]'
                        : 'bg-[#09090B] border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Drag & Drop / Click Media Upload Zone */}
          <div className="space-y-1.5">
            <span className="text-xs font-semibold tracking-wide text-[#A1A1AA] block">
              Photo or video (optional · max 25MB)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
              onChange={(e) => handleSelectFile(e.target.files?.[0])}
              className="sr-only"
              id="post-media-input"
            />

            {!mediaPreview ? (
              <label
                htmlFor="post-media-input"
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleSelectFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors cursor-pointer ${
                  dragActive
                    ? 'border-[#6366F1] bg-[#6366F1]/10'
                    : 'border-white/[0.14] bg-[#09090B] hover:border-white/[0.25]'
                }`}
              >
                <div className="h-9 w-9 rounded-full bg-[#18181B] border border-white/[0.08] flex items-center justify-center text-[#818CF8]">
                  {dragActive ? (
                    <Upload className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#FAFAFA]">
                    Drop an image or video, or click to browse
                  </p>
                  <p className="text-[11px] text-[#71717A] mt-0.5">
                    JPG, PNG, WEBP, GIF, MP4, or WEBM
                  </p>
                </div>
              </label>
            ) : (
              <div className="relative rounded-xl overflow-hidden border border-white/[0.08] bg-[#09090B]">
                <button
                  type="button"
                  onClick={clearSelectedMedia}
                  aria-label="Remove media"
                  className="absolute top-2 right-2 z-10 h-8 w-8 rounded-full bg-[#09090B]/85 border border-white/15 text-[#FAFAFA] hover:bg-[#18181B] flex items-center justify-center cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
                {mediaPreview.kind === 'image' ? (
                  <img
                    src={mediaPreview.url}
                    alt="Upload preview"
                    className="w-full max-h-64 object-cover"
                  />
                ) : (
                  <video
                    src={mediaPreview.url}
                    controls
                    playsInline
                    className="w-full max-h-64 bg-black"
                  />
                )}
              </div>
            )}
          </div>

          {createError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-[#F87171]/10 border border-[#F87171]/25 px-3.5 py-2.5 text-xs text-[#F87171]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{createError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" loading={submitting}>
              <span>{submitting ? 'Publishing…' : 'Publish post'}</span>
            </Button>
          </div>
        </form>
      </BottomSheet>

      {/* Image Click-to-Zoom Lightbox */}
      <dialog
        ref={lightboxRef}
        closedby="any"
        onClose={() => setLightboxImage(null)}
        onClick={(e) => {
          if (e.target === lightboxRef.current) {
            setLightboxImage(null);
          }
        }}
        className="backdrop:bg-black/85 backdrop:backdrop-blur-sm bg-transparent p-4 max-w-4xl w-full m-auto rounded-2xl outline-none"
      >
        {lightboxImage && (
          <div className="relative flex flex-col items-center">
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
              className="absolute top-3 right-3 z-10 h-9 w-9 rounded-full bg-[#121215]/90 border border-white/15 text-[#FAFAFA] hover:bg-[#18181B] flex items-center justify-center cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title || 'Post media'}
              className="max-h-[85dvh] w-auto max-w-full rounded-xl border border-white/10 object-contain"
            />
          </div>
        )}
      </dialog>
    </div>
  );
}
