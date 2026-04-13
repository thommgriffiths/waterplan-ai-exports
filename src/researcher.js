import pLimit from 'p-limit';
import { config } from './config.js';
import { searchWeb } from './search.js';
import { fetchPageText } from './scraper.js';
import { generateSearchQueries, analyzeResults, critiqueSource } from './analyzer.js';
import { validateExcerpt } from './validator.js';

/**
 * Process all locations and return structured results.
 */
export async function processAllLocations(locations, options = {}) {
  const { concurrency = config.MAX_LOCATION_CONCURRENCY, logger } = options;
  const locationLimit = pLimit(concurrency);

  const results = await Promise.all(
    locations.map((location, i) =>
      locationLimit(async () => {
        logger?.progress(i + 1, locations.length, `Processing: ${location}`);
        try {
          const result = await processLocation(location, options);
          return result;
        } catch (err) {
          logger?.error(`Failed to process "${location}": ${err.message}`);
          return {
            location,
            processedAt: new Date().toISOString(),
            error: err.message,
            dimensions: [],
          };
        }
      })
    )
  );

  logger?.progressDone();
  return results;
}

async function processLocation(location, options = {}) {
  const { logger } = options;
  const dimensionLimit = pLimit(config.MAX_DIMENSION_CONCURRENCY);

  const dimensionResults = await Promise.all(
    config.DIMENSIONS.map((dimension) =>
      dimensionLimit(() => processDimension(location, dimension, options))
    )
  );

  return {
    location,
    processedAt: new Date().toISOString(),
    dimensions: dimensionResults,
  };
}

async function processDimension(location, dimension, options = {}) {
  const { useCache = true, critique = true, logger } = options;
  const cacheOpts = { useCache, logger };
  const label = config.DIMENSION_LABELS[dimension];

  try {
    // Step 1: Generate search queries via Gemini
    logger?.debug(`Generating queries for ${location} - ${label}`);
    const queries = await generateSearchQueries(location, dimension, { logger });

    if (!queries || queries.length === 0) {
      return { dimension, summary: 'Failed to generate search queries', sources: [] };
    }

    // Step 2: Search the web (parallel across queries)
    const searchPromises = queries.map((q) => searchWeb(q, cacheOpts));
    const searchResultArrays = await Promise.all(searchPromises);
    const allResults = searchResultArrays.flat();

    // Step 3: Deduplicate by URL
    const seen = new Set();
    const uniqueResults = allResults.filter((r) => {
      if (seen.has(r.url)) return false;
      seen.add(r.url);
      return true;
    });

    if (uniqueResults.length === 0) {
      return { dimension, summary: 'No search results found', sources: [] };
    }

    // Step 4: Fetch page text for top results (parallel, limited)
    const fetchLimit = pLimit(config.MAX_FETCH_CONCURRENCY);
    const topResults = uniqueResults.slice(0, 6);
    const pageResults = await Promise.all(
      topResults.map((r) => fetchLimit(() => fetchPageText(r.url, cacheOpts)))
    );

    // Step 5: Pair results with page texts
    const paired = topResults.map((r, i) => [r, pageResults[i]]);

    // Step 6: Analyze with Gemini
    logger?.debug(`Analyzing results for ${location} - ${label}`);
    const analysis = await analyzeResults(location, dimension, paired, { logger });

    // Step 7: Validate each excerpt
    for (const source of analysis.sources) {
      // Find the matching page text
      const pageResult = pageResults[topResults.findIndex((r) => r.url === source.url)];
      if (pageResult && pageResult.success) {
        source.validation = validateExcerpt(source.excerpt, pageResult.text);
        source.fetchError = null;
      } else {
        source.validation = { valid: false, matchScore: 0, matchType: 'none' };
        source.fetchError = pageResult?.error || 'Could not fetch URL';
      }
    }

    // Step 8: Self-critique (if enabled)
    if (critique) {
      for (const source of analysis.sources) {
        const pageResult = pageResults[topResults.findIndex((r) => r.url === source.url)];
        const pageText = pageResult?.success ? pageResult.text : null;
        source.critique = await critiqueSource(location, dimension, source, pageText, { logger });
      }
    }

    return {
      dimension,
      summary: analysis.summary,
      sources: analysis.sources,
    };
  } catch (err) {
    logger?.warn(`Dimension ${label} failed for "${location}": ${err.message}`);
    return {
      dimension,
      summary: `Research failed: ${err.message}`,
      sources: [],
    };
  }
}
