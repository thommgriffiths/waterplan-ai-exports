import stringSimilarity from 'string-similarity';
import { normalizeText } from './utils.js';
import { config } from './config.js';

/**
 * Validate that an excerpt exists in the page text using 3-tier matching.
 *
 * Tier 1: Normalized substring match (exact)
 * Tier 2: Sliding window fuzzy match (Dice coefficient)
 * Tier 3: Key phrase extraction fallback
 */
export function validateExcerpt(excerpt, pageText) {
  if (!excerpt || !pageText) {
    return { valid: false, matchScore: 0, matchType: 'none' };
  }

  // Tier 1: Normalized exact substring match
  const normExcerpt = normalizeText(excerpt);
  const normPage = normalizeText(pageText);

  if (normPage.includes(normExcerpt)) {
    return { valid: true, matchScore: 1.0, matchType: 'exact' };
  }

  // Tier 2: Sliding window fuzzy match
  const fuzzyResult = slidingWindowMatch(normExcerpt, normPage);
  if (fuzzyResult.score >= config.FUZZY_MATCH_THRESHOLD) {
    return {
      valid: true,
      matchScore: Math.round(fuzzyResult.score * 100) / 100,
      matchType: 'fuzzy',
      matchedSegment: fuzzyResult.segment,
    };
  }

  // Tier 3: Key phrase extraction
  const phraseResult = keyPhraseMatch(normExcerpt, normPage);
  if (phraseResult.matched) {
    return {
      valid: true,
      matchScore: 0.5,
      matchType: 'fuzzy',
    };
  }

  return {
    valid: false,
    matchScore: Math.round((fuzzyResult.score || 0) * 100) / 100,
    matchType: 'none',
  };
}

function slidingWindowMatch(normExcerpt, normPage) {
  const excerptWords = normExcerpt.split(/\s+/);
  const pageWords = normPage.split(/\s+/);
  const windowSize = excerptWords.length;

  if (windowSize === 0 || pageWords.length < windowSize) {
    return { score: 0, segment: '' };
  }

  let bestScore = 0;
  let bestSegment = '';

  // Step by ~25% of window size for performance
  const step = Math.max(1, Math.floor(windowSize / 4));

  for (let i = 0; i <= pageWords.length - windowSize; i += step) {
    const window = pageWords.slice(i, i + windowSize).join(' ');
    const score = stringSimilarity.compareTwoStrings(normExcerpt, window);
    if (score > bestScore) {
      bestScore = score;
      bestSegment = window;
    }
    // Early exit if we find a great match
    if (bestScore >= 0.85) break;
  }

  return { score: bestScore, segment: bestSegment };
}

function keyPhraseMatch(normExcerpt, normPage) {
  // Extract phrases of 4+ words from the excerpt
  const words = normExcerpt.split(/\s+/);
  const phrases = [];

  // Generate overlapping 4-word phrases
  for (let i = 0; i <= words.length - 4; i++) {
    phrases.push(words.slice(i, i + 4).join(' '));
  }

  if (phrases.length === 0) {
    return { matched: false };
  }

  // Pick 3 evenly-spaced phrases for checking
  const selected = [];
  if (phrases.length <= 3) {
    selected.push(...phrases);
  } else {
    const step = Math.floor(phrases.length / 3);
    selected.push(phrases[0], phrases[step], phrases[step * 2]);
  }

  const matches = selected.filter((phrase) => normPage.includes(phrase));
  return { matched: matches.length >= Math.min(2, selected.length) };
}
