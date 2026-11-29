import { useCallback, useEffect, useState } from 'react';
import { studioApi } from '../api/studio.js';

/**
 * Shared post list interaction state & optimistic handlers for FeedPage and ProfilePage.
 */
export function usePostList({ removeOnUnsave = false, onError } = {}) {
  const [posts, setPosts] = useState([]);
  const [openComments, setOpenComments] = useState({});
  const [commentsByPost, setCommentsByPost] = useState({});
  const [loadingComments, setLoadingComments] = useState({});
  const [commentDrafts, setCommentDrafts] = useState({});
  const [submittingComment, setSubmittingComment] = useState({});
  const [deletingId, setDeletingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [lightboxImage, setLightboxImage] = useState(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(''), 2200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const handleVote = useCallback(async (postId, voteValue) => {
    let snapshot = null;
    setPosts((prev) =>
      prev.map((p) => {
        if (p.id !== postId) return p;
        snapshot = {
          user_vote: p.user_vote,
          likes_count: p.likes_count,
          dislikes_count: p.dislikes_count,
        };
        const nextVote = p.user_vote === voteValue ? 0 : voteValue;
        let nextLikes = p.likes_count;
        let nextDislikes = p.dislikes_count;
        if (p.user_vote === 1) nextLikes = Math.max(0, nextLikes - 1);
        if (p.user_vote === -1) nextDislikes = Math.max(0, nextDislikes - 1);
        if (nextVote === 1) nextLikes += 1;
        if (nextVote === -1) nextDislikes += 1;
        return {
          ...p,
          user_vote: nextVote,
          likes_count: nextLikes,
          dislikes_count: nextDislikes,
        };
      })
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
      if (snapshot) {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, ...snapshot } : p))
        );
      }
    }
  }, []);

  const handleToggleSave = useCallback(
    async (postId) => {
      let prevSaved = false;
      let removedPost = null;

      setPosts((prev) => {
        const target = prev.find((p) => p.id === postId);
        if (!target) return prev;
        prevSaved = target.is_saved;
        if (removeOnUnsave && prevSaved) {
          removedPost = target;
          return prev.filter((p) => p.id !== postId);
        }
        return prev.map((p) =>
          p.id === postId ? { ...p, is_saved: !prevSaved } : p
        );
      });

      try {
        const res = await studioApi.savePost(postId);
        if (removeOnUnsave && !res.is_saved) {
          setPosts((prev) => prev.filter((p) => p.id !== postId));
        } else {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId ? { ...p, is_saved: res.is_saved } : p
            )
          );
        }
      } catch {
        if (removedPost) {
          setPosts((prev) => [removedPost, ...prev]);
        } else {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId ? { ...p, is_saved: prevSaved } : p
            )
          );
        }
      }
    },
    [removeOnUnsave]
  );

  const handleToggleFollow = useCallback(async (authorId, currentFollowing) => {
    const optimistic = !currentFollowing;
    setPosts((prev) =>
      prev.map((p) =>
        p.user_id === authorId ? { ...p, author_is_following: optimistic } : p
      )
    );

    try {
      const res = await studioApi.toggleFollow(authorId);
      setPosts((prev) =>
        prev.map((p) =>
          p.user_id === authorId
            ? { ...p, author_is_following: Boolean(res.following) }
            : p
        )
      );
      return res;
    } catch (err) {
      setPosts((prev) =>
        prev.map((p) =>
          p.user_id === authorId
            ? { ...p, author_is_following: currentFollowing }
            : p
        )
      );
      onError?.(err.message || 'Could not update follow status.');
      return null;
    }
  }, [onError]);

  const handleToggleComments = useCallback(
    async (postId) => {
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
    },
    [openComments, commentsByPost]
  );

  const handleCommentDraftChange = useCallback((postId, value) => {
    setCommentDrafts((prev) => ({ ...prev, [postId]: value }));
  }, []);

  const handleSubmitComment = useCallback(
    async (event, postId) => {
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
                ? {
                    ...p,
                    comments_count: res.comments_count ?? p.comments_count + 1,
                  }
                : p
            )
          );
          setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
        }
      } catch (err) {
        onError?.(err.message || 'Could not post comment.');
      } finally {
        setSubmittingComment((prev) => ({ ...prev, [postId]: false }));
      }
    },
    [commentDrafts, onError]
  );

  const handleDeletePost = useCallback(
    async (postId) => {
      setDeletingId(postId);
      try {
        await studioApi.deletePost(postId);
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      } catch (err) {
        onError?.(err.message || 'Could not delete post.');
      } finally {
        setDeletingId(null);
      }
    },
    [onError]
  );

  const handleShare = useCallback(async (postId) => {
    const shareUrl = `${window.location.origin}/feed?post=${postId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(postId);
      setToastMessage('Post link copied to clipboard');
      setTimeout(() => {
        setCopiedId((current) => (current === postId ? null : current));
      }, 2000);
    } catch {
      // Clipboard API unavailable
    }
  }, []);

  return {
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
    setToastMessage,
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
  };
}
