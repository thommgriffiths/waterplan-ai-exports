import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';

function hashKey(key) {
  return createHash('sha256').update(key).digest('hex');
}

function getCachePath(namespace, key) {
  return join(config.CACHE_DIR, namespace, `${hashKey(key)}.json`);
}

export async function getCached(namespace, key) {
  try {
    const path = getCachePath(namespace, key);
    const raw = await readFile(path, 'utf-8');
    const entry = JSON.parse(raw);
    if (Date.now() - entry.timestamp > (entry.ttl || config.CACHE_TTL_MS)) {
      await rm(path, { force: true });
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

export async function setCache(namespace, key, data) {
  try {
    const dir = join(config.CACHE_DIR, namespace);
    await mkdir(dir, { recursive: true });
    const path = getCachePath(namespace, key);
    const tmpPath = path + '.tmp';
    const entry = {
      key,
      timestamp: Date.now(),
      ttl: config.CACHE_TTL_MS,
      data,
    };
    await writeFile(tmpPath, JSON.stringify(entry), 'utf-8');
    await rename(tmpPath, path);
  } catch {
    // Cache write failures are non-fatal
  }
}

export async function clearCache() {
  try {
    await rm(config.CACHE_DIR, { recursive: true, force: true });
  } catch {
    // Ignore
  }
}

// No-op cache for when caching is disabled
export const noopCache = {
  getCached: async () => null,
  setCache: async () => {},
  clearCache: async () => {},
};
