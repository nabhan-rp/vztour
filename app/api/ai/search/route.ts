import { GoogleGenAI } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { checkApiRateLimit, validateApiRequestSecurity } from '@/lib/auth0-config';
import { getCloudflareEnv, readEdgeKvJson, writeEdgeKvJson } from '@/lib/d1-router';
import {
  AI_SEARCH_MODELS,
  buildCuratedAiFallback,
  DEFAULT_WORKERS_AI_MODEL,
  isAllowedAiSearchModel,
  resolveAiSearchModel,
} from '@/lib/pwa-telemetry-and-ai';
import {
  listArticlesPersistent,
  listDestinationsPersistent,
  recordAnalyticsEventPersistent,
} from '@/lib/tour-repository';
import type { AiSearchResponsePayload } from '@/lib/types';

const MAX_QUERY_LEN = 320;

async function tryWorkersAiInference(
  modelId: string,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string | null; mode: 'workers-ai-binding' | 'workers-ai-rest' | null }> {
  const env = getCloudflareEnv();

  // 1. Direct Cloudflare Workers AI Binding ([ai] binding = "AI" in wrangler.toml — free daily neurons on Workers Paid)
  if (env.AI && typeof env.AI.run === 'function') {
    try {
      const result = (await env.AI.run(modelId, {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: 450,
        temperature: 0.25,
      })) as { response?: string; result?: { response?: string } };
      const text =
        (typeof result?.response === 'string' && result.response.trim()) ||
        (typeof result?.result?.response === 'string' && result.result.response.trim()) ||
        null;
      if (text) {
        return { text, mode: 'workers-ai-binding' };
      }
    } catch {
      // fall through to REST or edge synthesis
    }
  }

  // 2. Cloudflare Workers AI REST Fallback (matching search.vz.gay / functions/api/ai-overview.js)
  const accountId = env.CF_ACCOUNT_ID || process.env.CF_ACCOUNT_ID;
  const aiToken = env.CF_AI_TOKEN || env.CF_API_TOKEN || process.env.CF_AI_TOKEN;
  if (accountId && aiToken) {
    try {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${modelId}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${aiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            max_tokens: 450,
            temperature: 0.25,
          }),
        }
      );
      if (res.ok) {
        const json = (await res.json()) as { result?: { response?: string } };
        const text = json?.result?.response?.trim();
        if (text) {
          return { text, mode: 'workers-ai-rest' };
        }
      }
    } catch {
      // fall through
    }
  }

  return { text: null, mode: null };
}

async function tryGeminiServerLiteInference(
  modelId: string,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string | null; errorStatus?: number; errorMessage?: string }> {
  const env = getCloudflareEnv();
  const apiKey = (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return { text: null };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: modelId,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
      },
    });

    const text = (response.text ?? '').trim();
    return { text: text || null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
      return {
        text: null,
        errorStatus: 403,
        errorMessage: 'Kunci GEMINI_API_KEY tidak valid atau belum memiliki akses. Periksa pengaturan Secrets server.',
      };
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      return {
        text: null,
        errorStatus: 429,
        errorMessage: 'Kuota GEMINI_API_KEY sedang penuh. Anda dapat beralih ke model Cloudflare Workers AI (Llama 3.1 8B Fast / Gemma).',
      };
    }
    return { text: null };
  }
}

async function executeAiSearch(query: string, requestedModelId?: string | null): Promise<{
  status: number;
  payload: AiSearchResponsePayload | { ok: false; error: string };
}> {
  if (requestedModelId && !isAllowedAiSearchModel(requestedModelId)) {
    return {
      status: 400,
      payload: {
        ok: false,
        error: 'Model AI tidak termasuk dalam daftar model ringan/hemat kuota yang diizinkan.',
      },
    };
  }

  const selectedModel = resolveAiSearchModel(requestedModelId);
  const normalizedQuery = query.trim().slice(0, MAX_QUERY_LEN);
  const cacheKey = `ai:search:v1:${selectedModel.id}:${normalizedQuery.toLowerCase()}`;

  const cachedRes = await readEdgeKvJson<AiSearchResponsePayload>(cacheKey);
  if (cachedRes.data && cachedRes.data.ok) {
    return {
      status: 200,
      payload: {
        ...cachedRes.data,
        cached: true,
      },
    };
  }

  const [destRes, artRes] = await Promise.all([
    listDestinationsPersistent(),
    listArticlesPersistent(),
  ]);
  const destinations = destRes.items;
  const articles = artRes.items;

  const curated = buildCuratedAiFallback(normalizedQuery, destinations, articles);

  const catalogContext = destinations
    .map(
      (d) =>
        `- ${d.name} (${d.region}, ${d.country} | kategori: ${d.category} | ${d.itineraryDays} hari | Rp ${d.estimatedBudgetIdr.toLocaleString(
          'id-ID'
        )} | kuliner: ${d.foodRecommendation} | budaya: ${d.cultureNote})`
    )
    .join('\n');

  const systemPrompt =
    'Anda adalah asisten kepariwisatan cerdas untuk VZ Tour (tour.vz.gay) dalam ekosistem vz.gay. ' +
    'Berikan jawaban ringkas (3-4 kalimat dalam Bahasa Indonesia), informatif, menyebutkan rekomendasi destinasi, kuliner (foods.vz.gay), budaya (culture.vz.gay), serta tips perjalanan rendah emisi (green.vz.gay). ' +
    'Gunakan konteks katalog berikut:\n' +
    catalogContext;

  const userPrompt = `Pertanyaan wisata pengguna: "${normalizedQuery}". Berikan ringkasan itinerary dan rekomendasi praktis.`;

  let finalAnswer = curated.answer;
  let executionMode: AiSearchResponsePayload['executionMode'] = 'edge-synthesized';

  if (selectedModel.provider === 'workers-ai') {
    const workersOut = await tryWorkersAiInference(selectedModel.id, systemPrompt, userPrompt);
    if (workersOut.text && workersOut.mode) {
      finalAnswer = workersOut.text;
      executionMode = workersOut.mode;
    }
  } else {
    const geminiOut = await tryGeminiServerLiteInference(selectedModel.id, systemPrompt, userPrompt);
    if (geminiOut.errorStatus && geminiOut.errorMessage) {
      return {
        status: geminiOut.errorStatus,
        payload: { ok: false, error: geminiOut.errorMessage },
      };
    }
    if (geminiOut.text) {
      finalAnswer = geminiOut.text;
      executionMode = 'gemini-server-sdk';
    }
  }

  const responsePayload: AiSearchResponsePayload = {
    ok: true,
    query: normalizedQuery,
    modelId: selectedModel.id,
    modelLabel: selectedModel.label,
    provider: selectedModel.provider,
    executionMode,
    cached: false,
    answer: finalAnswer,
    highlights: curated.highlights,
    relatedDestinations: curated.relatedDestinations,
    ecoTip: curated.ecoTip,
    generatedAt: new Date().toISOString(),
  };

  await writeEdgeKvJson(cacheKey, responsePayload, 600);
  await recordAnalyticsEventPersistent(
    'api_request',
    `Penelusuran AI (${selectedModel.id}): ${normalizedQuery.slice(0, 40)}`,
    '/api/ai/search',
    'guest'
  );

  return { status: 200, payload: responsePayload };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get('action') === 'models') {
    const env = getCloudflareEnv();
    return NextResponse.json({
      ok: true,
      defaultModel: env.WORKERS_AI_MODEL || DEFAULT_WORKERS_AI_MODEL,
      hasWorkersAiBinding: Boolean(env.AI && typeof env.AI.run === 'function'),
      hasGeminiServerKey: Boolean(
        (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY) &&
          (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY) !== 'MY_GEMINI_API_KEY'
      ),
      models: AI_SEARCH_MODELS,
    });
  }

  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const rate = checkApiRateLimit(`ai_search_get:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Batas laju penelusuran AI tercapai. Silakan tunggu sebentar.' },
      { status: 429 }
    );
  }

  const query = (searchParams.get('q') || '').trim();
  if (query.length < 2) {
    return NextResponse.json(
      { ok: false, error: 'Masukkan kata kunci atau pertanyaan wisata minimal 2 karakter.' },
      { status: 400 }
    );
  }

  const model = searchParams.get('model');
  const result = await executeAiSearch(query, model);
  return NextResponse.json(result.payload, { status: result.status });
}

export async function POST(request: NextRequest) {
  const sec = validateApiRequestSecurity({
    method: request.method,
    originHeader: request.headers.get('origin'),
    hostHeader: request.headers.get('host'),
    requestedWithHeader: request.headers.get('x-requested-with'),
    requireCustomHeader: true,
  });
  if (!sec.ok) {
    return NextResponse.json({ ok: false, error: sec.reason ?? 'Forbidden' }, { status: 403 });
  }

  const ip =
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const rate = checkApiRateLimit(`ai_search_post:${ip}`, 25, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: 'Batas laju penelusuran AI tercapai. Silakan tunggu sebentar.' },
      { status: 429 }
    );
  }

  let body: { query?: string; model?: string };
  try {
    body = (await request.json()) as { query?: string; model?: string };
  } catch {
    return NextResponse.json({ ok: false, error: 'Format permintaan JSON tidak valid.' }, { status: 400 });
  }

  const query = (body.query || '').trim();
  if (query.length < 2) {
    return NextResponse.json(
      { ok: false, error: 'Masukkan kata kunci atau pertanyaan wisata minimal 2 karakter.' },
      { status: 400 }
    );
  }

  const result = await executeAiSearch(query, body.model);
  return NextResponse.json(result.payload, { status: result.status });
}
