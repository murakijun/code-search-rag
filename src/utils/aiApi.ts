import type { RetrievedChunk, ChatMessage, GenerationProvider } from '../types';

function buildPrompt(
  query: string,
  chunks: RetrievedChunk[],
  history: ChatMessage[],
  rootName: string,
  totalChunks: number
): { system: string; user: string } {
  const system = `あなたは熟練したソフトウェアエンジニアです。
ユーザーのコードベース「${rootName}」（${totalChunks}チャンクにインデックス済み）について、
RAG（Retrieval-Augmented Generation）で取得した関連コードを参照して質問に答えます。

回答ルール:
- 提供されたコード抜粋を具体的に参照して回答する
- 関数名・変数名・ファイルパス・行番号を積極的に引用する
- コード引用は \`\`\`言語名 ... \`\`\` 形式で記述する
- 類似度スコアが高いほど関連性が高い
- 提供コードで判断できない点は正直に伝える
- 回答は日本語で行う`;

  const chunksText = chunks.map((c, i) =>
    `### [${i + 1}] ${c.path} L${c.startLine}–${c.endLine} (類似度: ${(c.similarity * 100).toFixed(1)}%)\n\`\`\`${c.language}\n${c.rawContent}\n\`\`\``
  ).join('\n\n');

  const historyText = history.slice(-6)
    .map(m => `${m.role === 'user' ? 'ユーザー' : 'AI'}: ${m.content}`)
    .join('\n');

  const user = [
    `## RAGで取得した関連コード（上位${chunks.length}件）\n${chunksText}`,
    history.length > 0 ? `## 会話履歴\n${historyText}` : '',
    `## 質問\n${query}`,
  ].filter(Boolean).join('\n\n');

  return { system, user };
}

export async function queryWithClaude(
  query: string,
  chunks: RetrievedChunk[],
  history: ChatMessage[],
  apiKey: string,
  rootName: string,
  totalChunks: number,
  onChunk: (text: string) => void
): Promise<void> {
  const { system, user } = buildPrompt(query, chunks, history, rootName, totalChunks);

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 4096,
      stream: true,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Claude API error: ${res.status} ${JSON.stringify(err)}`);
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const line of decoder.decode(value).split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const text = JSON.parse(line.slice(6))?.delta?.text;
        if (text) onChunk(text);
      } catch { /* skip */ }
    }
  }
}

export async function queryWithGemini(
  query: string,
  chunks: RetrievedChunk[],
  history: ChatMessage[],
  apiKey: string,
  rootName: string,
  totalChunks: number,
  onChunk: (text: string) => void
): Promise<void> {
  const { system, user } = buildPrompt(query, chunks, history, rootName, totalChunks);

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?key=${apiKey}&alt=sse`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `${system}\n\n${user}` }] }],
        generationConfig: { maxOutputTokens: 4096 },
      }),
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Gemini API error: ${res.status} ${JSON.stringify(err)}`);
  }

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const line of decoder.decode(value).split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const text = JSON.parse(line.slice(6))?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) onChunk(text);
      } catch { /* skip */ }
    }
  }
}

export async function queryAI(
  query: string,
  chunks: RetrievedChunk[],
  history: ChatMessage[],
  provider: GenerationProvider,
  apiKey: string,
  rootName: string,
  totalChunks: number,
  onChunk: (text: string) => void
): Promise<void> {
  if (provider === 'claude') {
    return queryWithClaude(query, chunks, history, apiKey, rootName, totalChunks, onChunk);
  }
  return queryWithGemini(query, chunks, history, apiKey, rootName, totalChunks, onChunk);
}
