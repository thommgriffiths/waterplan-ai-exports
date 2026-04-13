import axios from 'axios';
import { config } from './config.js';
import { getCached, setCache } from './cache.js';
import { retryWithBackoff } from './utils.js';

const BRAVE_SEARCH_URL = 'https://api.search.brave.com/res/v1/web/search';

function sanitizeQuery(query) {
  // Remove search operators that Brave may not support well
  return query
    .replace(/\b(OR|AND)\b/g, '')
    .replace(/site:\S+/g, '')
    .replace(/[()]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300); // Hard limit on query length
}

/**
 * Search the web using Brave Search API.
 * Returns an array of { title, url, snippet, age }.
 */
export async function searchWeb(query, options = {}) {
  const { useCache = true, logger = null } = options;

  // Check cache
  if (useCache) {
    const cached = await getCached('search', query);
    if (cached) {
      logger?.debug(`Cache hit for search: "${query}"`);
      return cached;
    }
  }

  const results = await retryWithBackoff(
    async () => {
      const response = await axios.get(BRAVE_SEARCH_URL, {
        params: {
          q: sanitizeQuery(query),
          count: config.SEARCH_RESULTS_PER_QUERY,
        },
        headers: {
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip',
          'X-Subscription-Token': config.BRAVE_API_KEY,
        },
        timeout: config.REQUEST_TIMEOUT_MS,
      });

      const webResults = response.data?.web?.results || [];
      return webResults.map((r) => ({
        title: r.title || '',
        url: r.url,
        snippet: r.description || '',
        age: r.age || '',
      }));
    },
    {
      label: `Brave search: "${query}"`,
      logger,
      shouldRetry: (err) => {
        const status = err.response?.status;
        // Don't retry auth or client errors
        if (status === 401 || status === 403 || status === 422) return false;
        return true;
      },
    }
  );

  // Cache results
  if (useCache) {
    await setCache('search', query, results);
  }

  return results;
}
