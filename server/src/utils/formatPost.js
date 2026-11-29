/**
 * Formats a post DB row (with aggregated counts and author fields) into the API shape
 * shared by /api/feed and /api/users/:username.
 */
export function formatPostRow(row) {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    body: row.body,
    media_url: row.media_url,
    media_type: row.media_type,
    skill_tag: row.skill_tag,
    created_at: row.created_at,
    likes_count: Number(row.likes_count || 0),
    dislikes_count: Number(row.dislikes_count || 0),
    comments_count: Number(row.comments_count || 0),
    user_vote: Number(row.user_vote || 0),
    is_saved: Boolean(row.is_saved),
    author_is_following: Boolean(row.author_is_following),
    author: {
      id: row.author_id,
      fullName: row.author_name,
      username: row.author_username || '',
      college: row.author_college || '',
      avatarUrl: row.author_avatar_url || null,
    },
  };
}
