import { useState, useCallback } from 'react';
import { FolderOpen, RefreshCw, Database, CheckCircle } from 'lucide-react';
import type { IndexMeta, IndexProgress, AppSettings } from '../types';
import { loadDirectory } from '../utils/fileSystem';
import { chunkFiles } from '../utils/chunker';
import { embedTexts } from '../utils/embeddings';
import { saveChunks, saveMeta, clearStore } from '../utils/vectorStore';

interface Props {
  meta: IndexMeta | null;
  settings: AppSettings;
  onComplete: (meta: IndexMeta) => void;
}

function ProgressBar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="w-full bg-gray-800 rounded-full h-2">
      <div
        className="bg-blue-500 h-2 rounded-full transition-all duration-300"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export default function Indexer({ meta, settings, onComplete }: Props) {
  const [progress, setProgress] = useState<IndexProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const getEmbedKey = () =>
    settings.embeddingProvider === 'openai' ? settings.openaiKey : settings.geminiKey;

  const handleIndex = useCallback(async () => {
    const embedKey = getEmbedKey();
    if (!embedKey) {
      setError('埋め込み用のAPIキーを設定してください（設定アイコンから）');
      return;
    }

    setError(null);

    try {
      // Phase 1: ファイル読み込み
      setProgress({ phase: 'loading', current: 0, total: 0, message: 'フォルダを選択してください...' });
      const { files, rootName } = await loadDirectory(p => {
        setProgress({ phase: 'loading', current: p.loaded, total: p.loaded, message: `読み込み中: ${p.current}` });
      });

      // Phase 2: チャンク分割
      setProgress({ phase: 'chunking', current: 0, total: files.length, message: 'チャンク分割中...' });
      const rawChunks = chunkFiles(files, settings.chunkLines, settings.overlapLines);
      setProgress({ phase: 'chunking', current: files.length, total: files.length, message: `${rawChunks.length} チャンクを生成` });

      // Phase 3: 埋め込み
      const texts = rawChunks.map(c => c.content);
      const vectors: number[][] = [];

      setProgress({ phase: 'embedding', current: 0, total: rawChunks.length, message: 'エンベディング中...' });

      const allVectors = await embedTexts(
        texts,
        settings.embeddingProvider,
        embedKey,
        (done, total) => {
          setProgress({ phase: 'embedding', current: done, total, message: `エンベディング中 ${done}/${total}` });
        }
      );
      vectors.push(...allVectors);

      // Phase 4: IndexedDBに保存
      setProgress({ phase: 'saving', current: 0, total: 1, message: 'インデックスを保存中...' });
      await clearStore();

      const chunks = rawChunks.map((c, i) => ({ ...c, vector: vectors[i] }));
      await saveChunks(chunks);

      const newMeta: IndexMeta = {
        rootName,
        totalFiles: files.length,
        totalChunks: chunks.length,
        lastIndexed: new Date().toISOString(),
        embeddingProvider: settings.embeddingProvider,
        dimension: vectors[0]?.length ?? 0,
      };
      await saveMeta(newMeta);

      setProgress({ phase: 'done', current: 1, total: 1, message: 'インデックス完了' });
      setTimeout(() => { setProgress(null); onComplete(newMeta); }, 800);

    } catch (err: any) {
      if (err?.name === 'AbortError') { setProgress(null); return; }
      setError(err?.message ?? 'インデックス作成に失敗しました');
      setProgress(null);
    }
  }, [settings, onComplete]);

  // 進捗中の表示
  if (progress) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-6 p-8">
        <div className="w-full max-w-md space-y-4">
          <div className="flex items-center gap-3">
            {progress.phase === 'done'
              ? <CheckCircle size={20} className="text-emerald-400" />
              : <RefreshCw size={20} className="text-blue-400 animate-spin" />
            }
            <span className="text-sm text-gray-300">{progress.message}</span>
          </div>

          {progress.total > 0 && (
            <>
              <ProgressBar value={progress.current} max={progress.total} />
              <p className="text-xs text-gray-600 text-right">
                {progress.current} / {progress.total}
                {progress.total > 0 && ` (${Math.round(progress.current / progress.total * 100)}%)`}
              </p>
            </>
          )}

          <div className="flex gap-2 text-xs">
            {(['loading', 'chunking', 'embedding', 'saving'] as const).map((phase, i) => (
              <div key={phase} className="flex items-center gap-1">
                <div className={`w-2 h-2 rounded-full ${
                  progress.phase === phase ? 'bg-blue-400 animate-pulse' :
                  ['loading', 'chunking', 'embedding', 'saving'].indexOf(progress.phase) > i
                    ? 'bg-emerald-400' : 'bg-gray-700'
                }`} />
                <span className={progress.phase === phase ? 'text-blue-400' : 'text-gray-600'}>
                  {['読込', '分割', '埋込', '保存'][i]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center h-full gap-6 p-8 text-center">
      <div className="w-16 h-16 bg-blue-900/40 rounded-2xl flex items-center justify-center">
        <Database size={32} className="text-blue-400" />
      </div>

      {meta ? (
        <div className="space-y-2">
          <p className="text-gray-300 font-medium">「{meta.rootName}」のインデックスが存在します</p>
          <div className="text-xs text-gray-600 space-y-0.5">
            <p>{meta.totalFiles} ファイル · {meta.totalChunks.toLocaleString()} チャンク</p>
            <p>埋め込み: {meta.embeddingProvider} · 次元数: {meta.dimension}</p>
            <p>最終更新: {new Date(meta.lastIndexed).toLocaleString('ja-JP')}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-gray-300 font-medium">RAGインデックスを作成</p>
          <p className="text-xs text-gray-600 max-w-sm">
            ソースコードフォルダを選択すると、ファイルを分割・埋め込みベクトルに変換してIndexedDBに保存します
          </p>
        </div>
      )}

      {error && (
        <p className="text-red-400 text-sm bg-red-950 border border-red-800 rounded-lg px-4 py-2 max-w-sm">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        <button className="btn-primary flex items-center gap-2" onClick={handleIndex}>
          <FolderOpen size={16} />
          {meta ? '別フォルダを再インデックス' : 'フォルダを選択してインデックス作成'}
        </button>
        {meta && (
          <button className="btn-secondary flex items-center gap-2" onClick={() => onComplete(meta)}>
            既存インデックスを使用
          </button>
        )}
      </div>

      <p className="text-xs text-gray-700">
        ※ インデックスはブラウザのIndexedDBに保存されます（ページを閉じても維持）
      </p>
    </div>
  );
}
