import dns from 'node:dns/promises';
import net from 'node:net';

const URL_REGEX = /https?:\/\/[^\s<>"'`)\]]+/gi;
const MAX_URLS_PER_MESSAGE = 3;
const FETCH_TIMEOUT_MS = 2000;
const MAX_HTML_BYTES = 256 * 1024;

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  const cleaned = ip.toLowerCase().trim();
  if (cleaned.startsWith('::ffff:')) {
    return isPrivateIPv4(cleaned.slice(7));
  }
  const version = net.isIP(cleaned);
  if (version === 4) return isPrivateIPv4(cleaned);
  if (version === 6) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // ULA fc00::/7
    if (cleaned.startsWith('fe8') || cleaned.startsWith('fe9') || cleaned.startsWith('fea') || cleaned.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return null;
  }

  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host) ? null : parsed;
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) return null;
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str = '') {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .trim();
}

function matchMetaContent(html, attrNames) {
  for (const name of attrNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp(
        `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`,
        'i'
      ),
      new RegExp(
        `<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${escaped}["'][^>]*>`,
        'i'
      ),
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m && m[1]) {
        return decodeHtmlEntities(m[1]).slice(0, 400);
      }
    }
  }
  return '';
}

function parseOpenGraph(html, finalUrl) {
  const ogTitle = matchMetaContent(html, ['og:title', 'twitter:title']);
  const titleMatch = html.match(/<title[^>]*>([^<]{1,300})<\/title>/i);
  const title = ogTitle || (titleMatch ? decodeHtmlEntities(titleMatch[1]) : '');

  const description = matchMetaContent(html, [
    'og:description',
    'twitter:description',
    'description',
  ]);
  const rawImage = matchMetaContent(html, ['og:image', 'twitter:image']);
  const siteName = matchMetaContent(html, ['og:site_name']);

  let image = '';
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, finalUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        image = resolved.toString();
      }
    } catch {
      image = '';
    }
  }

  if (!title && !description && !image) return null;

  return {
    url: finalUrl,
    title: title || finalUrl,
    description: description || '',
    image: image || null,
    siteName: siteName || new URL(finalUrl).hostname,
  };
}

async function fetchSinglePreview(rawUrl) {
  let currentUrl = rawUrl;
  let response = null;

  for (let hop = 0; hop < 3; hop += 1) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    if (!safeUrl) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      response = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'SkillMateBot/2.0 (+https://skillmate.app)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
    } catch {
      clearTimeout(timer);
      return null;
    }
    clearTimeout(timer);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return null;
      try {
        currentUrl = new URL(location, safeUrl).toString();
      } catch {
        return null;
      }
      continue;
    }
    break;
  }

  if (!response || !response.ok) return null;
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
    return null;
  }

  try {
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks = [];
    let total = 0;
    while (total < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
    reader.cancel().catch(() => {});
    const html = Buffer.concat(chunks).toString('utf8');
    return parseOpenGraph(html, currentUrl);
  } catch {
    return null;
  }
}

export function extractUrls(text = '') {
  if (!text) return [];
  const matches = text.match(URL_REGEX) || [];
  const unique = [];
  const seen = new Set();
  for (const m of matches) {
    const cleaned = m.replace(/[.,;!?]+$/, '');
    if (seen.has(cleaned)) continue;
    seen.add(cleaned);
    unique.push(cleaned);
    if (unique.length >= MAX_URLS_PER_MESSAGE) break;
  }
  return unique;
}

/**
 * Extracts SSRF-safe OpenGraph link previews for URLs found in message text.
 */
export async function extractLinkPreviews(text, suppressEmbeds = false) {
  if (suppressEmbeds) return [];
  const urls = extractUrls(text);
  if (urls.length === 0) return [];

  const results = await Promise.allSettled(urls.map((u) => fetchSinglePreview(u)));
  return results
    .filter((r) => r.status === 'fulfilled' && r.value)
    .map((r) => r.value);
}
