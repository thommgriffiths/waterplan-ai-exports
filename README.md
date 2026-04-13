# Waterplan Water Risk Research CLI

Automated water risk research tool that investigates **Water Stress**, **Incidents/Conflicts**, and **Regulations** for industrial locations worldwide. Uses AI-powered analysis with multi-source validation.

## Features

- **Multi-source research** — 2+ sources per dimension per location
- **Automated validation** — 3-tier fuzzy excerpt matching (exact, Dice coefficient, key phrase)
- **AI self-critique** — Gemini evaluates source relevance with HIGH/MEDIUM/LOW confidence
- **Structured output** — Markdown and CSV reports
- **File-based caching** — avoids duplicate searches across runs (24h TTL)
- **Concurrency control** — scalable to 1,000+ locations via `p-limit`
- **Graceful error handling** — failures produce `[FAILED VALIDATION]` markers, never crashes

## Prerequisites

- **Node.js** >= 20
- **Gemini API key** — free at https://aistudio.google.com/apikey
- **Brave Search API key** — free at https://brave.com/search/api/ (2,000 queries/month)

## Installation

```bash
git clone <repo-url>
cd waterplan-risk-research
npm install
cp .env.example .env
# Edit .env with your API keys
```

## Usage

### Default (3 example locations from spec)

```bash
node src/index.js
```

### Custom locations (semicolon-separated)

```bash
node src/index.js -l "Plant in Mexicali, Mexico; Plant in Monterrey, Mexico; Factory in Chandler, Arizona, USA"
```

### From a file (one location per line)

```bash
node src/index.js -f locations.txt
```

### Options

| Option | Description | Default |
|--------|-------------|---------|
| `-l, --locations <items>` | Semicolon-separated locations | 3 example locations |
| `-f, --file <path>` | File with one location per line | — |
| `-o, --output <path>` | Output directory | `./output` |
| `--format <type>` | `markdown`, `csv`, or `both` | `both` |
| `--concurrency <n>` | Max parallel locations | `5` |
| `--no-cache` | Disable caching | cache enabled |
| `--no-critique` | Skip AI self-critique | critique enabled |
| `--verbose` | Verbose debug logging | off |

## Output

Reports are saved to the `output/` directory:

- **Markdown** (`report-<timestamp>.md`) — human-readable report matching the spec format
- **CSV** (`report-<timestamp>.csv`) — machine-readable with columns: location, dimension, data, source_url, source_title, excerpt, validation_status, match_score, ai_confidence, ai_critique

## Architecture

```
src/
  index.js        CLI entry point (commander)
  config.js       Environment + constants
  researcher.js   Main orchestrator (per-location, per-dimension pipeline)
  search.js       Brave Search API integration + caching
  scraper.js      URL fetching + HTML-to-text (cheerio) + bot-block detection
  analyzer.js     Gemini AI (query generation, analysis, self-critique)
  validator.js    3-tier fuzzy excerpt validation
  reporter.js     Markdown + CSV output generation
  cache.js        File-based JSON caching (SHA-256 keyed, 24h TTL)
  utils.js        Retry logic, logger, User-Agent rotation
```

### Data Flow

```
CLI Input → Researcher (orchestrator)
  → Gemini: generate search queries
  → Brave Search: find sources (cached)
  → Scraper: fetch page content (cached)
  → Gemini: analyze & extract findings with verbatim excerpts
  → Validator: 3-tier excerpt verification
  → Gemini: self-critique source relevance
→ Reporter: Markdown + CSV output
```

### Pipeline per Location

Each location processes 3 dimensions in parallel. Per dimension:
1. **Query generation** — Gemini generates 2 targeted search queries
2. **Web search** — Brave Search returns 5 results per query
3. **Deduplication** — remove duplicate URLs
4. **Page fetch** — fetch top 6 pages with User-Agent rotation
5. **AI analysis** — Gemini extracts data + verbatim excerpts from page content
6. **Validation** — 3-tier matching verifies excerpts against fetched content
7. **Self-critique** — Gemini rates source confidence (HIGH/MEDIUM/LOW)

## Design Decisions

### Why Brave Search?
Free tier (2,000/month), clean REST API, high-quality results. No Google Cloud setup needed.

### Why Gemini 2.0 Flash?
Free tier with generous limits, fast responses, good at structured extraction. Cost-effective for batch processing.

### Why fuzzy matching for validation?
Web pages have encoding differences, dynamic content changes, and whitespace variations. The 3-tier approach (exact → Dice coefficient → key phrases) balances accuracy with practical robustness.

### Anti-hallucination strategy
Page texts are passed directly into the Gemini prompt. The system prompt requires verbatim quotes only. The validation step independently verifies every excerpt against the actual fetched content.

### Scalability to 1,000 locations
Concurrency is controlled via `p-limit` at three levels: locations (default 5), dimensions (3), and page fetches (3). Caching prevents duplicate work across locations in the same region.

## Limitations

- Sites with heavy bot protection (Cloudflare, CAPTCHA) will be flagged as `[FAILED VALIDATION]`
- JavaScript-rendered content is not captured (no headless browser — by design for scalability)
- Brave Search free tier is limited to 2,000 queries/month

## License

MIT
