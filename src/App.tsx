import { useState, useEffect } from 'react';
import { Database, Settings as SettingsIcon, RefreshCw, Code2 } from 'lucide-react';
import type { IndexMeta, AppSettings } from './types';
import { loadSettings } from './utils/storage';
import { loadMeta } from './utils/vectorStore';
import Indexer from './components/Indexer';
import ChatInterface from './components/ChatInterface';
import Settings from './components/Settings';

type View = 'indexer' | 'chat';

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [meta, setMeta] = useState<IndexMeta | null>(null);
  const [view, setView] = useState<View>('indexer');
  const [showSettings, setShowSettings] = useState(false);
  const [metaLoaded, setMetaLoaded] = useState(false);

  // 起動時にIndexedDBからメタデータを読み込む
  useEffect(() => {
    loadMeta().then(m => {
      setMeta(m);
      if (m) setView('chat');
      setMetaLoaded(true);
    });
  }, []);

  function handleIndexed(newMeta: IndexMeta) {
    setMeta(newMeta);
    setView('chat');
  }

  if (!metaLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      {/* ヘッダー */}
      <header className="h-11 border-b border-gray-800 flex items-center px-4 gap-3 shrink-0 bg-gray-900">
        <div className="flex items-center gap-2">
          <Code2 size={16} className="text-blue-500" />
          <span className="text-sm font-bold text-gray-200">コード検索 RAG</span>
          {meta && (
            <span className="text-xs text-gray-600">
              · {meta.rootName} · {meta.totalChunks.toLocaleString()}チャンク
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {/* タブ切替 */}
          {meta && (
            <>
              <button
                onClick={() => setView('chat')}
                className={`text-xs px-3 py-1.5 rounded-lg transition-colors ${
                  view === 'chat' ? 'bg-gray-700 text-gray-200' : 'text-gray-600 hover:text-gray-400'
                }`}
              >
                AIチャット
              </button>
              <button
                onClick={() => setView('indexer')}
                className={`text-xs px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${
                  view === 'indexer' ? 'bg-gray-700 text-gray-200' : 'text-gray-600 hover:text-gray-400'
                }`}
              >
                <RefreshCw size={11} /> 再インデックス
              </button>
            </>
          )}
          <button
            className="w-8 h-8 rounded-lg bg-gray-800 flex items-center justify-center text-gray-400 hover:text-gray-200 hover:bg-gray-700 transition-colors"
            onClick={() => setShowSettings(true)}
          >
            <SettingsIcon size={15} />
          </button>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="flex-1 overflow-hidden">
        {view === 'indexer' || !meta ? (
          <Indexer meta={meta} settings={settings} onComplete={handleIndexed} />
        ) : (
          <ChatInterface settings={settings} meta={meta} />
        )}
      </main>

      {/* 設定モーダル */}
      {showSettings && (
        <Settings settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)} />
      )}

      {/* インデックス未作成時の案内 */}
      {!meta && view === 'chat' && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-950/80 z-10">
          <div className="card p-6 text-center space-y-4">
            <Database size={32} className="text-gray-600 mx-auto" />
            <p className="text-gray-400 text-sm">まずインデックスを作成してください</p>
            <button className="btn-primary" onClick={() => setView('indexer')}>
              インデックスを作成
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
