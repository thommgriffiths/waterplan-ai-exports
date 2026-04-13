import chalk from 'chalk';
import { config } from './config.js';

// --- Logger ---

export function createLogger(verbose = false) {
  return {
    info: (...args) => console.log(chalk.blue('[INFO]'), ...args),
    warn: (...args) => console.log(chalk.yellow('[WARN]'), ...args),
    error: (...args) => console.error(chalk.red('[ERROR]'), ...args),
    success: (...args) => console.log(chalk.green('[OK]'), ...args),
    debug: (...args) => {
      if (verbose) console.log(chalk.gray('[DEBUG]'), ...args);
    },
    progress: (current, total, msg) => {
      process.stdout.write(`\r${chalk.cyan(`[${current}/${total}]`)} ${msg}${''.padEnd(20)}`);
    },
    progressDone: () => {
      process.stdout.write('\n');
    },
  };
}

// --- Retry with exponential backoff ---

export async function retryWithBackoff(fn, options = {}) {
  const {
    maxRetries = config.MAX_RETRIES,
    baseDelay = config.RETRY_BASE_DELAY_MS,
    shouldRetry = () => true,
    label = 'operation',
    logger = null,
  } = options;

  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === maxRetries || !shouldRetry(error)) {
        throw error;
      }
      const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 500;
      if (logger) {
        logger.debug(`Retry ${attempt + 1}/${maxRetries} for ${label} in ${Math.round(delay)}ms`);
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError;
}

// --- Text normalization ---

export function normalizeText(text) {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// --- Random User-Agent ---

export function getRandomUserAgent() {
  return config.USER_AGENTS[Math.floor(Math.random() * config.USER_AGENTS.length)];
}
