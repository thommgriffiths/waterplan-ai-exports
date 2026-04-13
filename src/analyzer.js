import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from './config.js';
import { retryWithBackoff } from './utils.js';

let genAI;
let model;

function getModel() {
  if (!model) {
    genAI = new GoogleGenerativeAI(config.GEMINI_API_KEY);
    model = genAI.getGenerativeModel({ model: config.GEMINI_MODEL });
  }
  return model;
}

async function generateJSON(systemPrompt, userPrompt, options = {}) {
  const { logger = null } = options;

  return retryWithBackoff(
    async () => {
      const m = getModel();
      const result = await m.generateContent({
        contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0,
        },
      });

      const text = result.response.text();
      try {
        return JSON.parse(text);
      } catch {
        // Try to extract JSON from markdown code blocks
        const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (match) return JSON.parse(match[1].trim());
        throw new Error(`Invalid JSON response: ${text.slice(0, 200)}`);
      }
    },
    {
      label: 'Gemini API call',
      logger,
      maxRetries: 2,
      shouldRetry: (err) => {
        // Retry on rate limits and server errors
        const status = err.status || err.response?.status;
        if (status === 429 || status >= 500) return true;
        if (err.message?.includes('overloaded')) return true;
        return false;
      },
    }
  );
}

/**
 * Generate targeted search queries for a location + dimension.
 * Returns an array of 2 query strings.
 */
export async function generateSearchQueries(location, dimension, options = {}) {
  const dimensionDescriptions = {
    water_stress: 'water stress levels, water scarcity, physical water risk, drought risk, baseline water stress scores',
    incidents_conflicts: 'water-related incidents, conflicts, protests, strikes, crises, droughts, contamination events, community disputes over water',
    regulations: 'water regulations, water use permits, industrial water use laws, water rights, environmental regulations for water, effluent standards',
  };

  const systemPrompt = `You are a water risk research assistant. Generate exactly 2 web search queries to find information about a specific water risk dimension for a given location.

Rules:
- Each query should target DIFFERENT types of sources (e.g., one for government/NGO data, one for news/academic sources)
- Queries must be specific to the location
- Keep queries SHORT and SIMPLE — maximum 8-10 words each
- Do NOT use search operators like OR, AND, site:, quotes, or parentheses
- Use plain natural language only
- Make queries in English

Respond with a JSON object: { "queries": ["query1", "query2"] }`;

  const userPrompt = `Location: ${location}
Dimension: ${dimension} - ${dimensionDescriptions[dimension]}

Generate 2 search queries.`;

  const result = await generateJSON(systemPrompt, userPrompt, options);
  return result.queries || [];
}

/**
 * Analyze search results and their page texts to extract structured findings.
 * Returns { summary, sources: [{ url, sourceTitle, data, excerpt }] }
 */
export async function analyzeResults(location, dimension, pairedResults, options = {}) {
  const dimensionLabels = {
    water_stress: 'Water Stress',
    incidents_conflicts: 'Incidents/Conflicts',
    regulations: 'Regulations',
  };

  // Build context from paired results (search result + page text)
  const sourcesContext = pairedResults
    .map(([searchResult, pageResult], i) => {
      const pageText = pageResult.success
        ? pageResult.text.slice(0, 8000) // Limit per source to fit context
        : '[Page content unavailable]';
      return `--- SOURCE ${i + 1} ---
Title: ${searchResult.title}
URL: ${searchResult.url}
Snippet: ${searchResult.snippet}
Page Content:
${pageText}
--- END SOURCE ${i + 1} ---`;
    })
    .join('\n\n');

  const systemPrompt = `You are a water risk research analyst. Analyze the provided web sources to extract findings about a specific water risk dimension for a location.

CRITICAL RULES:
1. You MUST select at least 2 sources (if available) that are most relevant and authoritative.
2. For each source, provide a concise data summary.
3. The "excerpt" field MUST be an EXACT quote copied verbatim from the provided Page Content. Do NOT paraphrase, summarize, or invent text.
4. If a source's page content is unavailable, still include it but note the limitation.
5. If fewer than 2 relevant sources exist, say so honestly in the summary.

Respond with JSON:
{
  "summary": "Overall finding for this dimension in 1-2 sentences",
  "sources": [
    {
      "url": "the source URL",
      "sourceTitle": "title of the source",
      "data": "concise data point or finding",
      "excerpt": "EXACT verbatim quote from the page content that supports this finding"
    }
  ]
}`;

  const userPrompt = `Location: ${location}
Dimension: ${dimensionLabels[dimension]}

Available sources:
${sourcesContext}

Analyze these sources and extract findings with verbatim excerpts.`;

  try {
    return await generateJSON(systemPrompt, userPrompt, options);
  } catch (err) {
    return {
      summary: `Analysis failed: ${err.message}`,
      sources: [],
    };
  }
}

/**
 * Self-critique: evaluate whether a source genuinely supports the claim.
 * Returns { relevant, confidence, reasoning }
 */
export async function critiqueSource(location, dimension, source, pageText, options = {}) {
  const systemPrompt = `You are a data quality reviewer. Evaluate whether a cited source genuinely supports a water risk claim for a specific location.

Consider:
1. Does the source actually contain information about this SPECIFIC location (not just the general region)?
2. Is the data relevant to the specific dimension being researched?
3. Is the excerpt faithful to the source content?
4. Is the source authoritative and credible?

Respond with JSON:
{
  "relevant": true/false,
  "confidence": "HIGH" | "MEDIUM" | "LOW",
  "reasoning": "Brief explanation of your assessment"
}`;

  const pageSnippet = pageText ? pageText.slice(0, 5000) : '[Page content unavailable]';

  const userPrompt = `Location: ${location}
Dimension: ${dimension}
Claim: ${source.data}
Source: ${source.sourceTitle} (${source.url})
Excerpt: "${source.excerpt}"

Page content (first 5000 chars):
${pageSnippet}

Evaluate this source.`;

  try {
    return await generateJSON(systemPrompt, userPrompt, options);
  } catch {
    return { relevant: true, confidence: 'MEDIUM', reasoning: 'Critique unavailable due to API error' };
  }
}
