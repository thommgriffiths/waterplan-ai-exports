import { stringify } from 'csv-stringify/sync';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.js';

/**
 * Generate a structured Markdown report from results.
 */
export function generateMarkdownReport(results) {
  const lines = [];
  lines.push('# Water Risk Research Report');
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('');

  for (const locationResult of results) {
    lines.push('---');
    lines.push('');
    lines.push(`## \u{1F4CD} Location: ${locationResult.location}`);
    lines.push('');

    if (locationResult.error) {
      lines.push(`> **Error:** ${locationResult.error}`);
      lines.push('');
      continue;
    }

    for (const dim of locationResult.dimensions) {
      const emoji = config.DIMENSION_EMOJIS[dim.dimension] || '';
      const label = config.DIMENSION_LABELS[dim.dimension] || dim.dimension;
      lines.push(`### ${emoji} Dimension: ${label}`);
      lines.push('');
      lines.push(`**Summary:** ${dim.summary}`);
      lines.push('');

      if (!dim.sources || dim.sources.length === 0) {
        lines.push('_No sources found for this dimension._');
        lines.push('');
        continue;
      }

      for (let i = 0; i < dim.sources.length; i++) {
        const src = dim.sources[i];
        lines.push(`**Source ${i + 1}: ${src.sourceTitle || 'Unknown'}**`);
        lines.push('');
        lines.push(`- **Data:** ${src.data}`);
        lines.push(`- **Source:** ${src.url}`);
        lines.push(`- **Excerpt:** "${src.excerpt || 'N/A'}"`);

        // Validation status
        if (src.fetchError) {
          lines.push(`- **Validation:** \u274C \`[FAILED VALIDATION]\` - ${src.fetchError}`);
        } else if (src.validation?.valid) {
          const score = src.validation.matchScore;
          const type = src.validation.matchType === 'exact' ? 'EXACT MATCH' : `FUZZY MATCH (score: ${score})`;
          lines.push(`- **Validation:** \u2705 ${type}`);
        } else {
          const score = src.validation?.matchScore || 0;
          lines.push(`- **Validation:** \u274C \`[FAILED VALIDATION]\` - Text excerpt not found in source content (best score: ${score})`);
        }

        // AI Critique
        if (src.critique) {
          const conf = src.critique.confidence || 'N/A';
          const icon = conf === 'HIGH' ? '\u{1F7E2}' : conf === 'MEDIUM' ? '\u{1F7E1}' : '\u{1F534}';
          lines.push(`- **AI Critique:** ${icon} ${conf} confidence - ${src.critique.reasoning || ''}`);
        }

        lines.push('');
      }
    }
  }

  // Summary statistics
  lines.push('---');
  lines.push('');
  lines.push('## Summary Statistics');
  lines.push('');

  let totalSources = 0;
  let validationsPassed = 0;
  let validationsFailed = 0;
  let confidenceHigh = 0;
  let confidenceMedium = 0;
  let confidenceLow = 0;

  for (const loc of results) {
    for (const dim of loc.dimensions || []) {
      for (const src of dim.sources || []) {
        totalSources++;
        if (src.validation?.valid) validationsPassed++;
        else validationsFailed++;
        const conf = src.critique?.confidence;
        if (conf === 'HIGH') confidenceHigh++;
        else if (conf === 'MEDIUM') confidenceMedium++;
        else if (conf === 'LOW') confidenceLow++;
      }
    }
  }

  const total = validationsPassed + validationsFailed;
  const pct = total > 0 ? Math.round((validationsPassed / total) * 100) : 0;

  lines.push(`- **Locations processed:** ${results.length}`);
  lines.push(`- **Total sources cited:** ${totalSources}`);
  lines.push(`- **Validations passed:** ${validationsPassed} (${pct}%)`);
  lines.push(`- **Validations failed:** ${validationsFailed} (${100 - pct}%)`);
  lines.push(`- **AI confidence:** HIGH: ${confidenceHigh}, MEDIUM: ${confidenceMedium}, LOW: ${confidenceLow}`);
  lines.push('');

  return lines.join('\n');
}

/**
 * Generate a CSV report from results.
 */
export function generateCSVReport(results) {
  const rows = [];

  for (const loc of results) {
    for (const dim of loc.dimensions || []) {
      for (const src of dim.sources || []) {
        const validationStatus = src.fetchError
          ? `FAILED: ${src.fetchError}`
          : src.validation?.valid
            ? `PASSED (${src.validation.matchType}, score: ${src.validation.matchScore})`
            : `FAILED: excerpt not found (score: ${src.validation?.matchScore || 0})`;

        rows.push({
          location: loc.location,
          dimension: config.DIMENSION_LABELS[dim.dimension] || dim.dimension,
          data: src.data,
          source_url: src.url,
          source_title: src.sourceTitle || '',
          excerpt: src.excerpt || '',
          validation_status: validationStatus,
          match_score: src.validation?.matchScore || 0,
          ai_confidence: src.critique?.confidence || 'N/A',
          ai_critique: src.critique?.reasoning || '',
        });
      }
    }
  }

  if (rows.length === 0) {
    return 'location,dimension,data,source_url,source_title,excerpt,validation_status,match_score,ai_confidence,ai_critique\n';
  }

  return stringify(rows, { header: true });
}

/**
 * Write reports to the output directory.
 * Returns { markdownPath, csvPath }
 */
export async function writeReports(results, options = {}) {
  const { format = 'both', outputDir = config.OUTPUT_DIR } = options;
  await mkdir(outputDir, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const paths = {};

  if (format === 'markdown' || format === 'both') {
    const md = generateMarkdownReport(results);
    const mdPath = join(outputDir, `report-${timestamp}.md`);
    await writeFile(mdPath, md, 'utf-8');
    paths.markdownPath = mdPath;
  }

  if (format === 'csv' || format === 'both') {
    const csv = generateCSVReport(results);
    const csvPath = join(outputDir, `report-${timestamp}.csv`);
    await writeFile(csvPath, csv, 'utf-8');
    paths.csvPath = csvPath;
  }

  return paths;
}
