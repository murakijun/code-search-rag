import { useState, useRef, useEffect } from 'react';
import { Send, Bot, User, ChevronDown, ChevronUp, Trash2, BarChart2 } from 'lucide-react';
import type { ChatMessage, RetrievedChunk, AppSettings, IndexMeta } from '../types';
import { embedQuery } from '../utils/embeddings';
import { similaritySearch } from '../utils/vectorStore';
import { queryAI } from '../utils/aiApi';
import { genId } from '../utils/storage';

// シンプルなMarkdownレンダラー
function renderMarkdown(text: string): React.ReactNode[] {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts.map((part, i) => {
    if (part.startsWith('```')) {
      const lines = part.slice(3).split('\n');
      const lang = lines[0].trim();
      const code = lines.slice(1, -1).join('\n');
      return (
        <pre key={i} className="my-2 text-xs text-gray-300">
          {lang && <div className="text-gray-600 text-xs mb-1">{lang}</div>}
          <code>{code}</code>
        </pre>
      );
    }
    return (
      <span key={i}>
        {part.split(/(`[^`]+`)/g).map((s, j) =>
          s.startsWith('`') && s.endsWith('`')
            ? <code key={j}>{s.slice(1, -1)}</code>
            : s.split('\n').map((line, k, arr) => (
                <span key={k}>{line}{k < arr.length - 1 && <br />}</span>
              ))
        )}
      </span>
    );
  });
}

// 類似度バー
function SimilarityBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 70 ? 'bg-emerald-500' : pct >= 40 ? 'bg-yellow-500' : 'bg-gray-600';
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 bg-gray-700 rounded-full h-1.5">
        <div className={`${color} h-1.5 rounded-full`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-gray-500">{pct}%</span>
    </div>
  );
}

// 取得チャンク一覧
function RetrievedChunks({ chunks }: { chunks: RetrievedChunk[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button
        className="text-xs text-gray-600 hover:text-gray-400 flex items-center gap-1.5"
        onClick={() => setOpen(!open)}
      >
        <BarChart2 size={11} />
        参照チャンク {chunks.length}件
        {open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {chunks.map((c, i) => (
            <div key={c.id} className="bg-gray-900 rounded-lg p-3 border border-gray-800">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-mono text-blue-400 truncate">{c.path}</span>
                <span className="text-xs text-gray-600 shrink-0 ml-2">L{c.startLine}–{c.endLine}</span>
              </div>
              <SimilarityBar value={c.similarity} />
              {i === 0 && (
                <pre className="mt-2 text-xs text-gray-500 max-h-24 overflow-hidden leading-relaxed">
                  {c.rawContent.slice(0, 200)}{c.rawContent.length > 200 ? '...' : ''}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface Props {
  settings: AppSettings;
  meta: IndexMeta;
}

export default function ChatInterface({ settings, meta }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText]);

  function getEmbedKey() {
    return settings.embeddingProvider === 'openai' ? settings.openaiKey : settings.geminiKey;
  }

  function getGenKey() {
    return settings.generationProvider === 'claude' ? settings.claudeKey : settings.geminiKey;
  }

  async function handleSend() {
    const q = input.trim();
    if (!q || isLoading) return;

    const embedKey = getEmbedKey();
    const genKey   = getGenKey();

    if (!embedKey) { setError('埋め込み用APIキーを設定してください'); return; }
    if (!genKey)   { setError('生成用APIキーを設定してください'); return; }

    const userMsg: ChatMessage = {
      id: genId(), role: 'user', content: q, timestamp: new Date().toISOString(),
    };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);
    setError(null);

    let retrieved: RetrievedChunk[] = [];
    try {
      // クエリを埋め込み → 類似チャンクを取得
      const queryVec = await embedQuery(q, settings.embeddingProvider, embedKey);
      retrieved = await similaritySearch(queryVec, settings.topK);

      // AIに回答を生成させる
      let accumulated = '';
      setStreamText('');

      await queryAI(
        q, retrieved, messages,
        settings.generationProvider, genKey,
        meta.rootName, meta.totalChunks,
        chunk => { accumulated += chunk; setStreamText(accumulated); }
      );

      setMessages(prev => [...prev, {
        id: genId(),
        role: 'assistant',
        content: accumulated,
        retrieved,
        timestamp: new Date().toISOString(),
      }]);
      setStreamText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'エラーが発生しました');
      setStreamText('');
    } finally {
      setIsLoading(false);
    }
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  return (
    <div className="flex flex-col h-full">
      {/* メッセージ一覧 */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center text-gray-600 space-y-4">
            <Bot size={40} className="text-gray-700" />
            <div>
              <p className="text-sm text-gray-500 mb-1">「{meta.rootName}」について質問できます</p>
              <p className="text-xs text-gray-700">
                {meta.totalChunks.toLocaleString()} チャンク · {meta.embeddingProvider} 埋め込み
              </p>
            </div>
            <div className="text-xs space-y-1 w-full max-w-sm">
              {['この関数の役割を説明してください', '割り込み処理はどこで実装されていますか？', 'エラーハンドリングの方法を教えてください'].map(ex => (
                <button key={ex}
                  className="block w-full text-left bg-gray-800 hover:bg-gray-700 rounded-lg px-3 py-2 text-gray-400 hover:text-gray-200 transition-colors"
                  onClick={() => setInput(ex)}
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map(msg => (
          <div key={msg.id} className={`flex gap-3 fade-in ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5
              ${msg.role === 'user' ? 'bg-blue-600' : 'bg-gray-700'}`}>
              {msg.role === 'user' ? <User size={14} /> : <Bot size={14} className="text-blue-400" />}
            </div>
            <div className={`max-w-[80%] ${msg.role === 'user' ? 'items-end flex flex-col' : ''}`}>
              <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed
                ${msg.role === 'user'
                  ? 'bg-blue-600 text-white rounded-tr-sm'
                  : 'bg-gray-800 text-gray-200 rounded-tl-sm'}`}>
                {msg.role === 'user' ? msg.content : renderMarkdown(msg.content)}
              </div>
              {msg.retrieved && msg.retrieved.length > 0 && (
                <RetrievedChunks chunks={msg.retrieved} />
              )}
              <p className="text-xs text-gray-700 mt-1">{new Date(msg.timestamp).toLocaleTimeString('ja-JP')}</p>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex gap-3">
            <div className="w-7 h-7 rounded-full bg-gray-700 flex items-center justify-center shrink-0">
              <Bot size={14} className="text-blue-400" />
            </div>
            <div className="bg-gray-800 rounded-2xl rounded-tl-sm px-4 py-3 max-w-[80%]">
              {streamText
                ? <div className="text-sm text-gray-200 leading-relaxed">{renderMarkdown(streamText)}</div>
                : <div className="flex items-center gap-1 py-1">
                    <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
                  </div>
              }
            </div>
          </div>
        )}

        {error && (
          <div className="bg-red-950 border border-red-800 rounded-xl px-4 py-3 text-sm text-red-400">{error}</div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* 入力エリア */}
      <div className="shrink-0 border-t border-gray-800 px-4 py-3">
        {messages.length > 0 && (
          <div className="flex justify-end mb-2">
            <button className="text-xs text-gray-700 hover:text-gray-500 flex items-center gap-1"
              onClick={() => setMessages([])}>
              <Trash2 size={11} /> 会話をクリア
            </button>
          </div>
        )}
        <div className="flex gap-2 items-end">
          <textarea
            className="input-field flex-1 resize-none min-h-[42px] max-h-36 leading-relaxed"
            placeholder="コードについて質問する... (Shift+Enterで改行)"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKey}
            rows={1}
          />
          <button
            className="btn-primary shrink-0 h-[42px] w-[42px] flex items-center justify-center !px-0"
            onClick={handleSend} disabled={!input.trim() || isLoading}>
            <Send size={16} />
          </button>
        </div>
        <p className="text-xs text-gray-700 mt-1.5">
          埋込: {settings.embeddingProvider} · 生成: {settings.generationProvider} · Top-{settings.topK}
        </p>
      </div>
    </div>
  );
}
