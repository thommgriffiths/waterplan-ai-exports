import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = join(__dirname, '..');

dotenv.config({ path: join(PROJECT_ROOT, '.env') });

export const config = {
  // API Keys
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  BRAVE_API_KEY: process.env.BRAVE_API_KEY,

  // Gemini
  GEMINI_MODEL: 'gemini-2.5-flash',

  // Concurrency
  MAX_LOCATION_CONCURRENCY: 5,
  MAX_DIMENSION_CONCURRENCY: 3,
  MAX_FETCH_CONCURRENCY: 3,

  // Search
  SEARCH_RESULTS_PER_QUERY: 5,
  MIN_SOURCES_PER_DIMENSION: 2,
  QUERIES_PER_DIMENSION: 2,

  // Validation
  FUZZY_MATCH_THRESHOLD: 0.6,

  // HTTP
  REQUEST_TIMEOUT_MS: 15_000,
  MAX_RETRIES: 3,
  RETRY_BASE_DELAY_MS: 1000,
  MAX_PAGE_TEXT_LENGTH: 50_000,

  // Cache
  CACHE_DIR: join(PROJECT_ROOT, '.cache'),
  CACHE_TTL_MS: 24 * 60 * 60 * 1000, // 24 hours

  // Output
  OUTPUT_DIR: join(PROJECT_ROOT, 'output'),

  // Dimensions
  DIMENSIONS: ['water_stress', 'incidents_conflicts', 'regulations'],

  DIMENSION_LABELS: {
    water_stress: 'Water Stress',
    incidents_conflicts: 'Incidents/Conflicts',
    regulations: 'Regulations',
  },

  DIMENSION_EMOJIS: {
    water_stress: '\u{1F4A7}',
    incidents_conflicts: '\u{26A0}\u{FE0F}',
    regulations: '\u{1F4DC}',
  },

  // User-Agent rotation pool
  USER_AGENTS: [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:125.0) Gecko/20100101 Firefox/125.0',
  ],
};
