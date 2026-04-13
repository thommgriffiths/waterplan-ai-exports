import axios from 'axios';
import * as cheerio from 'cheerio';
import { config } from './config.js';
import { getCached, setCache } from './cache.js';
import { getRandomUserAgent, retryWithBackoff } from './utils.js';

const BOT_BLOCK_PATTERNS = [
  'just a moment',
  'checking your browser',
  'access denied',
  'captcha',
  'cloudflare',
  'please verify you are a human',
  'enable javascript and cookies',
];

/**
 * Fetch a URL and extract its visible text content.
 * Returns { success, text, error?, statusCode? }
 */
export async function fetchPageText(url, options = {}) {
  const { useCache = true, logger = null } = options;

  // Check cache
  if (useCache) {
    const cached = await getCached('pages', url);
    if (cached) {
      logger?.debug(`Cache hit for page: ${url}`);
      return cached;
    }
  }

  let result;
  try {
    result = await retryWithBackoff(
      async () => {
        const response = await axios.get(url, {
          headers: {
            'User-Agent': getRandomUserAgent(),
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          timeout: config.REQUEST_TIMEOUT_MS,
          maxRedirects: 5,
          maxContentLength: 5 * 1024 * 1024, // 5MB
          responseType: 'text',
        });

        const contentType = response.headers['content-type'] || '';
        if (!contentType.includes('text/html') && !contentType.includes('text/plain') && !contentType.includes('application/xhtml')) {
          return { success: false, error: `Non-HTML content type: ${contentType}`, statusCode: response.status };
        }

        const html = response.data;

        // Bot block detection
        const lowerHtml = html.toLowerCase();
        if (html.length < 500) {
          const isBlock = BOT_BLOCK_PATTERNS.some((p) => lowerHtml.includes(p));
          if (isBlock) {
            return { success: false, error: 'Bot protection detected', statusCode: response.status };
          }
        }

        // Extract text with cheerio
        const $ = cheerio.load(html);
        $('script, style, noscript, nav, header, footer, iframe, svg').remove();

        let text = $('body').text();
        // Normalize whitespace
        text = text.replace(/\s+/g, ' ').trim();
        // Limit size
        text = text.slice(0, config.MAX_PAGE_TEXT_LENGTH);

        if (!text || text.length < 50) {
          // Check if it's a bot block on the full page
          const isBlock = BOT_BLOCK_PATTERNS.some((p) => lowerHtml.includes(p));
          if (isBlock) {
            return { success: false, error: 'Bot protection detected (minimal content)', statusCode: response.status };
          }
          return { success: false, error: 'Page has insufficient text content', statusCode: response.status };
        }

        return { success: true, text, statusCode: response.status };
      },
      {
        label: `Fetch: ${url}`,
        logger,
        maxRetries: 2,
        shouldRetry: (err) => {
          const status = err.response?.status;
          if (status === 404 || status === 410) return false;
          return true;
        },
      }
    );
  } catch (err) {
    const status = err.response?.status;
    const message = status
      ? `HTTP ${status}: ${err.message}`
      : `Network error: ${err.message}`;
    result = { success: false, error: message, statusCode: status };
  }

  // Cache the result (even failures, to avoid re-fetching broken URLs)
  if (useCache) {
    await setCache('pages', url, result);
  }

  return result;
}
