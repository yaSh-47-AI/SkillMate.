import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = Router();
router.use(requireAuth);

const MAX_MEDIA_BYTES = 25 * 1024 * 1024; // 25MB

const IMAGE_MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const VIDEO_MIME_EXT = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_MEDIA_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (IMAGE_MIME_EXT[file.mimetype] || VIDEO_MIME_EXT[file.mimetype]) {
      return cb(null, true);
    }
    return cb(
      new AppError(
        'Unsupported media format. Upload JPG, PNG, WEBP, GIF, MP4, or WEBM.',
        400,
        'INVALID_MEDIA_TYPE'
      )
    );
  },
});

function handleSingleMediaUpload(req, res, next) {
  upload.single('media')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError('Media file exceeds the 25MB limit.', 400, 'FILE_TOO_LARGE')
        );
      }
      return next(new AppError(err.message, 400, 'UPLOAD_ERROR'));
    }
    return next(err);
  });
}

async function uploadToSupabaseStorage(file, userId) {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceKey) {
    throw new AppError(
      'Media uploads require SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to be configured on the server.',
      503,
      'STORAGE_NOT_CONFIGURED'
    );
  }

  const isImage = Boolean(IMAGE_MIME_EXT[file.mimetype]);
  const mediaType = isImage ? 'image' : 'video';
  const ext = IMAGE_MIME_EXT[file.mimetype] || VIDEO_MIME_EXT[file.mimetype] || 'bin';
  const baseUrl = supabaseUrl.replace(/\/$/, '');
  const objectPath = `${userId}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const uploadUrl = `${baseUrl}/storage/v1/object/post-media/${objectPath}`;

  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': file.mimetype,
      'x-upsert': 'true',
    },
    body: file.buffer,
  });

  if (!response.ok) {
    const errorDetail = await response.text().catch(() => '');
    throw new AppError(
      `Failed to upload media to Supabase Storage (${response.status}). ${errorDetail}`.trim(),
      502,
      'STORAGE_UPLOAD_FAILED'
    );
  }

  return {
    mediaUrl: `${baseUrl}/storage/v1/object/public/post-media/${objectPath}`,
    mediaType,
  };
}

const uuidSchema = z.string().uuid('Invalid post id.');

const voteSchema = z.object({
  vote: z.union([z.literal(1), z.literal(-1)]),
});

const commentSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Comment cannot be empty.')
    .max(2000, 'Comment must be 2000 characters or fewer.'),
});

function formatPostRow(row) {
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
    author: {
      id: row.author_id,
      fullName: row.author_name,
      college: row.author_college || '',
      avatarUrl: row.author_avatar_url || null,
    },
  };
}

/**
 * GET /api/feed?filter=all|saved&sort=new|top&tag=...
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = req.query.filter === 'saved' ? 'saved' : 'all';
    const sort = req.query.sort === 'top' ? 'top' : 'new';
    const tag = typeof req.query.tag === 'string' ? req.query.tag.trim() : '';

    const params = [req.user.id];
    const whereClauses = [];

    if (filter === 'saved') {
      whereClauses.push(
        'EXISTS (SELECT 1 FROM post_saves ps_f WHERE ps_f.post_id = p.id AND ps_f.user_id = $1)'
      );
    }

    if (tag) {
      params.push(tag);
      whereClauses.push(`LOWER(p.skill_tag) = LOWER($${params.length})`);
    }

    const whereSql = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const orderSql =
      sort === 'top'
        ? 'ORDER BY (COALESCE(v.likes_count, 0) - COALESCE(v.dislikes_count, 0)) DESC, p.created_at DESC'
        : 'ORDER BY p.created_at DESC';

    const result = await query(
      `
      SELECT
        p.id,
        p.user_id,
        p.title,
        p.body,
        p.media_url,
        p.media_type,
        p.skill_tag,
        p.created_at,
        u.id AS author_id,
        u.full_name AS author_name,
        u.college AS author_college,
        u.avatar_url AS author_avatar_url,
        COALESCE(v.likes_count, 0) AS likes_count,
        COALESCE(v.dislikes_count, 0) AS dislikes_count,
        COALESCE(c.comments_count, 0) AS comments_count,
        COALESCE(uv.vote, 0) AS user_vote,
        (ps.post_id IS NOT NULL) AS is_saved
      FROM posts p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN (
        SELECT
          post_id,
          COUNT(*) FILTER (WHERE vote = 1) AS likes_count,
          COUNT(*) FILTER (WHERE vote = -1) AS dislikes_count
        FROM post_votes
        GROUP BY post_id
      ) v ON v.post_id = p.id
      LEFT JOIN (
        SELECT post_id, COUNT(*) AS comments_count
        FROM post_comments
        GROUP BY post_id
      ) c ON c.post_id = p.id
      LEFT JOIN post_votes uv
        ON uv.post_id = p.id AND uv.user_id = $1
      LEFT JOIN post_saves ps
        ON ps.post_id = p.id AND ps.user_id = $1
      ${whereSql}
      ${orderSql}
      LIMIT 60
      `,
      params
    );

    res.json({
      posts: result.rows.map(formatPostRow),
    });
  })
);

/**
 * POST /api/feed
 */
router.post(
  '/',
  handleSingleMediaUpload,
  asyncHandler(async (req, res) => {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    const rawTag =
      typeof req.body.skill_tag === 'string' ? req.body.skill_tag.trim() : '';
    const skillTag = rawTag ? rawTag.slice(0, 40) : null;

    if (title.length < 2 || title.length > 200) {
      throw new AppError(
        'Title must be between 2 and 200 characters.',
        400,
        'VALIDATION_ERROR'
      );
    }

    if (body.length > 5000) {
      throw new AppError(
        'Description must be 5000 characters or fewer.',
        400,
        'VALIDATION_ERROR'
      );
    }

    if (!body && !req.file) {
      throw new AppError(
        'Add a description or attach an image/video to post.',
        400,
        'VALIDATION_ERROR'
      );
    }

    let mediaUrl = null;
    let mediaType = null;

    if (req.file) {
      const uploaded = await uploadToSupabaseStorage(req.file, req.user.id);
      mediaUrl = uploaded.mediaUrl;
      mediaType = uploaded.mediaType;
    }

    const insertRes = await query(
      `
      INSERT INTO posts (user_id, title, body, media_url, media_type, skill_tag)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, user_id, title, body, media_url, media_type, skill_tag, created_at
      `,
      [req.user.id, title, body, mediaUrl, mediaType, skillTag]
    );

    const userRes = await query(
      'SELECT id, full_name, college, avatar_url FROM users WHERE id = $1',
      [req.user.id]
    );
    const author = userRes.rows[0];
    const created = insertRes.rows[0];

    res.status(201).json({
      post: {
        ...created,
        likes_count: 0,
        dislikes_count: 0,
        comments_count: 0,
        user_vote: 0,
        is_saved: false,
        author: {
          id: author.id,
          fullName: author.full_name,
          college: author.college || '',
          avatarUrl: author.avatar_url || null,
        },
      },
    });
  })
);

/**
 * POST /api/feed/:id/vote
 */
router.post(
  '/:id/vote',
  asyncHandler(async (req, res) => {
    const postId = uuidSchema.parse(req.params.id);
    const { vote } = voteSchema.parse(req.body);

    const outcome = await withTransaction(async (client) => {
      const postCheck = await client.query('SELECT id FROM posts WHERE id = $1', [
        postId,
      ]);
      if (postCheck.rowCount === 0) {
        throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
      }

      const existing = await client.query(
        'SELECT vote FROM post_votes WHERE post_id = $1 AND user_id = $2',
        [postId, req.user.id]
      );

      let userVote = vote;
      if (existing.rowCount > 0 && Number(existing.rows[0].vote) === vote) {
        await client.query(
          'DELETE FROM post_votes WHERE post_id = $1 AND user_id = $2',
          [postId, req.user.id]
        );
        userVote = 0;
      } else {
        await client.query(
          `
          INSERT INTO post_votes (post_id, user_id, vote)
          VALUES ($1, $2, $3)
          ON CONFLICT (post_id, user_id)
          DO UPDATE SET vote = EXCLUDED.vote
          `,
          [postId, req.user.id, vote]
        );
      }

      const countsRes = await client.query(
        `
        SELECT
          COUNT(*) FILTER (WHERE vote = 1) AS likes_count,
          COUNT(*) FILTER (WHERE vote = -1) AS dislikes_count
        FROM post_votes
        WHERE post_id = $1
        `,
        [postId]
      );

      return {
        postId,
        user_vote: userVote,
        likes_count: Number(countsRes.rows[0].likes_count || 0),
        dislikes_count: Number(countsRes.rows[0].dislikes_count || 0),
      };
    });

    res.json(outcome);
  })
);

/**
 * POST /api/feed/:id/save
 */
router.post(
  '/:id/save',
  asyncHandler(async (req, res) => {
    const postId = uuidSchema.parse(req.params.id);

    const outcome = await withTransaction(async (client) => {
      const postCheck = await client.query('SELECT id FROM posts WHERE id = $1', [
        postId,
      ]);
      if (postCheck.rowCount === 0) {
        throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
      }

      const deleted = await client.query(
        'DELETE FROM post_saves WHERE post_id = $1 AND user_id = $2 RETURNING post_id',
        [postId, req.user.id]
      );

      if (deleted.rowCount > 0) {
        return { postId, is_saved: false };
      }

      await client.query(
        'INSERT INTO post_saves (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [postId, req.user.id]
      );
      return { postId, is_saved: true };
    });

    res.json(outcome);
  })
);

/**
 * GET /api/feed/:id/comments
 */
router.get(
  '/:id/comments',
  asyncHandler(async (req, res) => {
    const postId = uuidSchema.parse(req.params.id);

    const postCheck = await query('SELECT id FROM posts WHERE id = $1', [postId]);
    if (postCheck.rowCount === 0) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    const result = await query(
      `
      SELECT
        c.id,
        c.post_id,
        c.user_id,
        c.content,
        c.created_at,
        u.full_name AS author_name,
        u.college AS author_college,
        u.avatar_url AS author_avatar_url
      FROM post_comments c
      JOIN users u ON u.id = c.user_id
      WHERE c.post_id = $1
      ORDER BY c.created_at ASC
      `,
      [postId]
    );

    res.json({
      comments: result.rows.map((row) => ({
        id: row.id,
        post_id: row.post_id,
        user_id: row.user_id,
        content: row.content,
        created_at: row.created_at,
        author: {
          id: row.user_id,
          fullName: row.author_name,
          college: row.author_college || '',
          avatarUrl: row.author_avatar_url || null,
        },
      })),
    });
  })
);

/**
 * POST /api/feed/:id/comments
 */
router.post(
  '/:id/comments',
  asyncHandler(async (req, res) => {
    const postId = uuidSchema.parse(req.params.id);
    const { content } = commentSchema.parse(req.body);

    const postCheck = await query('SELECT id FROM posts WHERE id = $1', [postId]);
    if (postCheck.rowCount === 0) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    const insertRes = await query(
      `
      INSERT INTO post_comments (post_id, user_id, content)
      VALUES ($1, $2, $3)
      RETURNING id, post_id, user_id, content, created_at
      `,
      [postId, req.user.id, content]
    );

    const [userRes, countRes] = await Promise.all([
      query('SELECT full_name, college, avatar_url FROM users WHERE id = $1', [
        req.user.id,
      ]),
      query('SELECT COUNT(*) AS count FROM post_comments WHERE post_id = $1', [
        postId,
      ]),
    ]);

    const author = userRes.rows[0];
    const row = insertRes.rows[0];

    res.status(201).json({
      comment: {
        id: row.id,
        post_id: row.post_id,
        user_id: row.user_id,
        content: row.content,
        created_at: row.created_at,
        author: {
          id: req.user.id,
          fullName: author.full_name,
          college: author.college || '',
          avatarUrl: author.avatar_url || null,
        },
      },
      comments_count: Number(countRes.rows[0].count || 0),
    });
  })
);

/**
 * DELETE /api/feed/:id
 */
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const postId = uuidSchema.parse(req.params.id);

    const existing = await query('SELECT id, user_id FROM posts WHERE id = $1', [
      postId,
    ]);
    if (existing.rowCount === 0) {
      throw new AppError('Post not found.', 404, 'POST_NOT_FOUND');
    }

    if (existing.rows[0].user_id !== req.user.id) {
      throw new AppError(
        'You can only delete your own posts.',
        403,
        'FORBIDDEN'
      );
    }

    await query('DELETE FROM posts WHERE id = $1', [postId]);
    res.json({ deleted: true, id: postId });
  })
);

export default router;
