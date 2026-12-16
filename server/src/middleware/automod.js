import { query } from '../config/db.js';
import { AppError } from '../utils/errors.js';

// Sliding window of recent message timestamps (ms) keyed by `${serverId}:${userId}`
const spamWindowMap = new Map();
const SPAM_WINDOW_MS = 10_000;

function pruneAndRecordRate(serverId, userId, limit) {
  if (!limit || limit <= 0) return false;
  const key = `${serverId}:${userId}`;
  const now = Date.now();
  const cutoff = now - SPAM_WINDOW_MS;
  const recent = (spamWindowMap.get(key) || []).filter((ts) => ts > cutoff);

  const exceeded = recent.length >= limit;
  recent.push(now);
  spamWindowMap.set(key, recent);

  // Prevent unbounded growth across idle keys
  if (spamWindowMap.size > 5000) {
    for (const [k, list] of spamWindowMap.entries()) {
      const filtered = list.filter((ts) => ts > cutoff);
      if (filtered.length === 0) spamWindowMap.delete(k);
      else spamWindowMap.set(k, filtered);
    }
  }

  return exceeded;
}

function findBlockedKeyword(content, keywords) {
  if (!content || !Array.isArray(keywords) || keywords.length === 0) return null;
  const lower = content.toLowerCase();
  for (const rawKw of keywords) {
    const kw = String(rawKw || '').trim().toLowerCase();
    if (!kw) continue;
    if (lower.includes(kw)) {
      return rawKw;
    }
  }
  return null;
}

/**
 * Evaluates active AutoMod rules for a server before a message is persisted.
 * Throws AppError(403, 'AUTOMOD_BLOCKED') for 'block'/'delete' actions, or returns
 * { allowed: true, flagged: true, reason, ruleId } for 'flag' actions.
 */
export async function evaluateAutomod({
  serverId,
  userId,
  content,
  permissions,
  client = null,
}) {
  if (!serverId || permissions?.automod_bypass) {
    return { allowed: true, flagged: false, reason: null, ruleId: null };
  }

  const executor = client ?? { query };
  const rulesRes = await executor.query(
    `SELECT id, name, blocked_keywords, block_spam_rate, action
     FROM automod_rules
     WHERE server_id = $1 AND enabled = TRUE
     ORDER BY created_at ASC`,
    [serverId]
  );

  if (rulesRes.rowCount === 0) {
    return { allowed: true, flagged: false, reason: null, ruleId: null };
  }

  let flaggedReason = null;
  let flaggedRuleId = null;

  for (const rule of rulesRes.rows) {
    const matchedKw = findBlockedKeyword(content, rule.blocked_keywords);
    const spamTriggered =
      rule.block_spam_rate > 0 &&
      pruneAndRecordRate(serverId, userId, rule.block_spam_rate);

    let reason = null;
    if (matchedKw) {
      reason = `Message contains a blocked keyword ("${matchedKw}").`;
    } else if (spamTriggered) {
      reason = `Slow down — message rate exceeds server AutoMod limit (${rule.block_spam_rate} per 10s).`;
    }

    if (!reason) continue;

    if (rule.action === 'block' || rule.action === 'delete') {
      throw new AppError(
        `Blocked by AutoMod (${rule.name}): ${reason}`,
        403,
        'AUTOMOD_BLOCKED',
        { ruleId: rule.id, action: rule.action }
      );
    }

    if (rule.action === 'flag' && !flaggedReason) {
      flaggedReason = reason;
      flaggedRuleId = rule.id;
    }
  }

  return {
    allowed: true,
    flagged: Boolean(flaggedReason),
    reason: flaggedReason,
    ruleId: flaggedRuleId,
  };
}
