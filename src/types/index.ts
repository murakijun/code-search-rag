// ==================== ファイル ====================
export interface CodeFile {
  path: string;
  name: string;
  language: string;
  content: string;
  size: number;
  lineCount: number;
}

// ==================== チャンク ====================
export interface Chunk {
  id: string;           // `${path}::${index}`
  path: string;
  language: string;
  content: string;      // コンテキスト付き（AIへ送る文字列）
  rawContent: string;   // コードのみ
  startLine: number;
  endLine: number;
  vector: number[];     // 埋め込みベクトル
}

// ベクトルのみの軽量型（全件ロード用）
export interface ChunkVector {
  id: string;
  vector: number[];
}

// 検索結果
export interface RetrievedChunk extends Chunk {
  similarity: number;   // コサイン類似度 0-1
}

// ==================== インデックスメタ ====================
export interface IndexMeta {
  rootName: string;
  totalFiles: number;
  totalChunks: number;
  lastIndexed: string;
  embeddingProvider: EmbeddingProvider;
  dimension: number;
}

// ==================== 設定 ====================
export type EmbeddingProvider = 'gemini' | 'openai';
export type GenerationProvider = 'claude' | 'gemini';

export interface AppSettings {
  embeddingProvider: EmbeddingProvider;
  generationProvider: GenerationProvider;
  geminiKey: string;
  claudeKey: string;
  openaiKey: string;
  topK: number;         // 取得チャンク数
  chunkLines: number;   // チャンク行数
  overlapLines: number; // オーバーラップ行数
}

export const DEFAULT_SETTINGS: AppSettings = {
  embeddingProvider: 'gemini',
  generationProvider: 'gemini',
  geminiKey: '',
  claudeKey: '',
  openaiKey: '',
  topK: 6,
  chunkLines: 60,
  overlapLines: 10,
};

// ==================== チャット ====================
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  retrieved?: RetrievedChunk[];
  timestamp: string;
}

// ==================== 進捗 ====================
export interface LoadProgress {
  loaded: number;
  skipped: number;
  current: string;
}

export interface IndexProgress {
  phase: 'loading' | 'chunking' | 'embedding' | 'saving' | 'done';
  current: number;
  total: number;
  message: string;
}
