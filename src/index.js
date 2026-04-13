#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import { Command } from 'commander';
import chalk from 'chalk';
import { config } from './config.js';
import { processAllLocations } from './researcher.js';
import { writeReports, generateMarkdownReport } from './reporter.js';
import { createLogger } from './utils.js';

const program = new Command();

program
  .name('waterplan')
  .description('Automated water risk research tool with multi-source validation')
  .version('1.0.0')
  .option('-l, --locations <items>', 'Semicolon-separated list of locations')
  .option('-f, --file <path>', 'Path to a text file with one location per line')
  .option('-o, --output <path>', 'Output directory', config.OUTPUT_DIR)
  .option('--format <type>', 'Output format: markdown, csv, both', 'both')
  .option('--concurrency <n>', 'Max parallel locations', String(config.MAX_LOCATION_CONCURRENCY))
  .option('--no-cache', 'Disable caching')
  .option('--no-critique', 'Disable AI self-critique step')
  .option('--verbose', 'Verbose logging');

program.parse();

const opts = program.opts();

async function main() {
  const logger = createLogger(opts.verbose);

  // Validate API keys
  if (!config.GEMINI_API_KEY) {
    logger.error('GEMINI_API_KEY is not set. Add it to your .env file.');
    process.exit(1);
  }
  if (!config.BRAVE_API_KEY) {
    logger.error('BRAVE_API_KEY is not set. Add it to your .env file.');
    process.exit(1);
  }

  // Parse locations
  let locations = [];

  if (opts.locations) {
    locations = opts.locations
      .split(';')
      .map((l) => l.trim())
      .filter(Boolean);
  } else if (opts.file) {
    try {
      const content = await readFile(opts.file, 'utf-8');
      locations = content
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'));
    } catch (err) {
      logger.error(`Could not read file "${opts.file}": ${err.message}`);
      process.exit(1);
    }
  } else {
    // Default example locations from the spec
    locations = [
      'Plant in Mexicali, Mexico',
      'Plant in Monterrey, Mexico',
      'Factory in Chandler, Arizona, USA',
    ];
    logger.info('No locations specified. Using default example locations.');
  }

  if (locations.length === 0) {
    logger.error('No locations to process.');
    process.exit(1);
  }

  logger.info(`Processing ${locations.length} location(s)...`);
  logger.info(`Concurrency: ${opts.concurrency} | Cache: ${opts.cache} | Critique: ${opts.critique}`);
  console.log('');

  const startTime = Date.now();

  // Process all locations
  const results = await processAllLocations(locations, {
    concurrency: parseInt(opts.concurrency, 10),
    useCache: opts.cache,
    critique: opts.critique,
    logger,
  });

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log('');
  logger.success(`Research complete in ${elapsed}s`);

  // Print markdown report to console
  const markdown = generateMarkdownReport(results);
  console.log('\n' + markdown);

  // Write reports to files
  const paths = await writeReports(results, {
    format: opts.format,
    outputDir: opts.output,
  });

  console.log('');
  logger.success('Reports saved:');
  if (paths.markdownPath) logger.info(`  Markdown: ${paths.markdownPath}`);
  if (paths.csvPath) logger.info(`  CSV: ${paths.csvPath}`);
}

main().catch((err) => {
  console.error(chalk.red(`\nFatal error: ${err.message}`));
  if (opts.verbose) console.error(err.stack);
  process.exit(1);
});
