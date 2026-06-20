import type { EmbeddingProvider } from '../types';

const GEMINI_BATCH_SIZE = 100;  // Gemini batchEmbedContents 上限
const OPENAI_BATCH_SIZE = 100;

/**
 * Gemini text-embedding-004 でバッチ埋め込み
 * 1回のAPIコールで最大100テキストを処理
 */
async function embedWithGemini(texts: string[], apiKey: string): Promise<number[][]> {
  const requests = texts.map(text => ({
    model: 'models/gemini-embedding-001',
    content: { parts: [{ text }] },
  }));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ requests }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Gemini Embedding error: ${res.status} ${JSON.stringify(err)}`);
  }

  const data = await res.json();
  return (data.embeddings as { values: number[] }[]).map(e => e.values);
}

/**
 * OpenAI text-embedding-3-small でバッチ埋め込み
 */
async function embedWithOpenAI(texts: string[], apiKey: string): Promise<number[][]> {
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'authorization': `Bearer ${apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: texts,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`OpenAI Embedding error: ${res.status} ${JSON.stringify(err)}`);
  }

  const data = await res.json();
  return (data.data as { embedding: number[]; index: number }[])
    .sort((a, b) => a.index - b.index)
    .map(d => d.embedding);
}

/**
 * テキスト配列をバッチ処理で埋め込みベクトルに変換する
 * @param texts         埋め込みたいテキストの配列
 * @param provider      使用プロバイダー
 * @param apiKey        APIキー
 * @param onProgress    進捗コールバック (処理済み件数, 合計件数)
 */
export async function embedTexts(
  texts: string[],
  provider: EmbeddingProvider,
  apiKey: string,
  onProgress?: (done: number, total: number) => void
): Promise<number[][]> {
  const batchSize = provider === 'openai' ? OPENAI_BATCH_SIZE : GEMINI_BATCH_SIZE;
  const results: number[][] = [];

  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);

    const vectors = provider === 'openai'
      ? await embedWithOpenAI(batch, apiKey)
      : await embedWithGemini(batch, apiKey);

    results.push(...vectors);
    onProgress?.(Math.min(i + batchSize, texts.length), texts.length);

    // レートリミット対策: バッチ間に少し待つ
    if (i + batchSize < texts.length) {
      await new Promise(r => setTimeout(r, 200));
    }
  }

  return results;
}

/**
 * 1テキストを埋め込む（クエリ用）
 */
export async function embedQuery(
  text: string,
  provider: EmbeddingProvider,
  apiKey: string
): Promise<number[]> {
  const vectors = await embedTexts([text], provider, apiKey);
  return vectors[0];
}
