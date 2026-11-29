import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Flame,
  ImagePlus,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { studioApi } from '../api/studio.js';
import { useAuth } from '../context/AuthContext.jsx';
import { usePostList } from '../hooks/usePostList.js';
import { PostCard } from '../components/feed/PostCard.jsx';
import { ImageLightbox } from '../components/feed/ImageLightbox.jsx';
import { BottomSheet } from '../components/ui/BottomSheet.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Input } from '../components/ui/Input.jsx';
import { FALLBACK_SKILLS } from '../components/ui/SkillPicker.jsx';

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
  const [searchParams] = useSearchParams();
  const highlightedPostId = searchParams.get('post');

  const [sort, setSort] = useState('new'); // 'new' | 'top'
  const [activeTag, setActiveTag] = useState('');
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

  const {
    posts,
    setPosts,
    openComments,
    commentsByPost,
    loadingComments,
    commentDrafts,
    submittingComment,
    deletingId,
    copiedId,
    toastMessage,
    lightboxImage,
    setLightboxImage,
    handleVote,
    handleToggleSave,
    handleToggleFollow,
    handleToggleComments,
    handleCommentDraftChange,
    handleSubmitComment,
    handleDeletePost,
    handleShare,
  } = usePostList({ onError: setErrorMessage });

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const data = await studioApi.getFeed({ filter: 'all', sort, tag: activeTag });
      setPosts(data.posts || []);
    } catch (err) {
      setErrorMessage(err.message || 'Could not load feed.');
    } finally {
      setLoading(false);
    }
  }, [sort, activeTag, setPosts]);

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

  return (
    <div className="max-w-2xl mx-auto space-y-5 min-w-0">
      {/* Minimal Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
            Feed
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-0.5">
            Share demos, study notes, and skill breakthroughs.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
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
            className="rounded-full bg-[#121215] border border-white/[0.08] px-3.5 py-2 text-xs font-semibold text-[#FAFAFA] focus:outline-none focus:border-[#6366F1]/80 cursor-pointer"
          >
            <option value="new">Newest</option>
            <option value="top">Top</option>
          </select>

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
            <Flame className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#FAFAFA]">No posts yet</h2>
            <p className="text-sm text-[#A1A1AA] max-w-sm mx-auto">
              {activeTag
                ? `No posts tagged with #${activeTag} yet.`
                : 'Be the first to share a project demo, note, or question with peers.'}
            </p>
          </div>
          <div className="pt-1 flex justify-center gap-2">
            {activeTag ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setActiveTag('')}
              >
                Clear tag filter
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
          {posts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              currentUserId={user?.id}
              isHighlighted={highlightedPostId === post.id}
              onVote={handleVote}
              onToggleSave={handleToggleSave}
              onToggleFollow={handleToggleFollow}
              onDelete={handleDeletePost}
              deleting={deletingId === post.id}
              onTagClick={(tag) =>
                setActiveTag((prev) =>
                  prev.toLowerCase() === tag.toLowerCase() ? '' : tag
                )
              }
              onImageClick={setLightboxImage}
              commentsOpen={Boolean(openComments[post.id])}
              onToggleComments={handleToggleComments}
              comments={commentsByPost[post.id] || []}
              loadingComments={Boolean(loadingComments[post.id])}
              commentDraft={commentDrafts[post.id] || ''}
              onCommentDraftChange={handleCommentDraftChange}
              onSubmitComment={handleSubmitComment}
              submittingComment={Boolean(submittingComment[post.id])}
              onShare={handleShare}
              copied={copiedId === post.id}
            />
          ))}
        </div>
      )}

      {/* Subtle Copy Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-50 flex items-center gap-2 rounded-full bg-[#18181B] border border-[#10B981]/35 px-3.5 py-2 text-xs font-medium text-[#FAFAFA] shadow-xl"
        >
          <Check className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
          <span>{toastMessage}</span>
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

      <ImageLightbox image={lightboxImage} onClose={() => setLightboxImage(null)} />
    </div>
  );
}
