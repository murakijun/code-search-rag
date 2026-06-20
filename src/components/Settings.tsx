import { useState } from 'react';
import { X, Check, ExternalLink } from 'lucide-react';
import type { AppSettings, EmbeddingProvider, GenerationProvider } from '../types';
import { saveSettings } from '../utils/storage';

interface Props {
  settings: AppSettings;
  onChange: (s: AppSettings) => void;
  onClose: () => void;
}

export default function Settings({ settings, onChange, onClose }: Props) {
  const [form, setForm] = useState({ ...settings });
  const [saved, setSaved] = useState(false);

  function handleSave() {
    saveSettings(form);
    onChange(form);
    setSaved(true);
    setTimeout(() => { setSaved(false); onClose(); }, 1000);
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="card w-full max-w-lg p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-100">設定</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300"><X size={18} /></button>
        </div>

        {/* 埋め込みプロバイダー */}
        <div>
          <label className="text-xs text-gray-400 mb-2 block font-semibold">埋め込み（Embedding）プロバイダー</label>
          <div className="flex gap-2">
            {(['gemini', 'openai'] as EmbeddingProvider[]).map(p => (
              <button key={p}
                onClick={() => setForm({ ...form, embeddingProvider: p })}
                className={`flex-1 py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                  form.embeddingProvider === p
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-gray-800 text-gray-400 border-gray-700 hover:bg-gray-700'
                }`}>
                {p === 'gemini' ? '✨ Gemini (text-embedding-004)' : '🟢 OpenAI (text-embedding-3-small)'}
              </button>
            ))}
          </div>
        </div>

        {/* 生成プロバイダー */}
        <div>
          <label className="text-xs text-gray-400 mb-2 block font-semibold">回答生成プロバイダー</label>
          <div className="flex gap-2">
            {(['gemini', 'claude'] as GenerationProvider[]).map(p => (
              <button key={p}
                onClick={() => setForm({ ...form, generationProvider: p })}
                className={`flex-1 py-2 px-3 rounded-lg border text-sm font-medium transition-colors ${
                  form.generationProvider === p
                    ? 'bg-purple-600 text-white border-purple-600'
                    : 'bg-gray-800 text-gray-400 border-gray-700 hover:bg-gray-700'
                }`}>
                {p === 'gemini' ? '✨ Gemini' : '🤖 Claude (Haiku)'}
              </button>
            ))}
          </div>
        </div>

        {/* APIキー */}
        <div className="space-y-3">
          <label className="text-xs text-gray-400 font-semibold block">APIキー</label>

          <div>
            <label className="text-xs text-gray-500 mb-1 flex items-center gap-2">
              Gemini APIキー
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer"
                className="text-blue-400 underline flex items-center gap-0.5">
                Google AI Studio <ExternalLink size={10} />
              </a>
            </label>
            <input type="password" className="input-field font-mono" placeholder="AIzaSy..."
              value={form.geminiKey} onChange={e => setForm({ ...form, geminiKey: e.target.value })} />
          </div>

          {form.embeddingProvider === 'openai' && (
            <div>
              <label className="text-xs text-gray-500 mb-1 flex items-center gap-2">
                OpenAI APIキー
                <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer"
                  className="text-blue-400 underline flex items-center gap-0.5">
                  Platform <ExternalLink size={10} />
                </a>
              </label>
              <input type="password" className="input-field font-mono" placeholder="sk-..."
                value={form.openaiKey} onChange={e => setForm({ ...form, openaiKey: e.target.value })} />
            </div>
          )}

          {form.generationProvider === 'claude' && (
            <div>
              <label className="text-xs text-gray-500 mb-1 flex items-center gap-2">
                Anthropic APIキー
                <a href="https://console.anthropic.com/" target="_blank" rel="noopener noreferrer"
                  className="text-blue-400 underline flex items-center gap-0.5">
                  Console <ExternalLink size={10} />
                </a>
              </label>
              <input type="password" className="input-field font-mono" placeholder="sk-ant-..."
                value={form.claudeKey} onChange={e => setForm({ ...form, claudeKey: e.target.value })} />
            </div>
          )}
        </div>

        {/* チャンク設定 */}
        <div>
          <label className="text-xs text-gray-400 mb-2 block font-semibold">チャンク設定</label>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-gray-500 mb-1 block">チャンク行数</label>
              <input type="number" className="input-field" min={20} max={200}
                value={form.chunkLines} onChange={e => setForm({ ...form, chunkLines: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">オーバーラップ</label>
              <input type="number" className="input-field" min={0} max={50}
                value={form.overlapLines} onChange={e => setForm({ ...form, overlapLines: Number(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs text-gray-500 mb-1 block">取得チャンク数</label>
              <input type="number" className="input-field" min={1} max={20}
                value={form.topK} onChange={e => setForm({ ...form, topK: Number(e.target.value) })} />
            </div>
          </div>
        </div>

        <p className="text-xs text-gray-600">※ APIキーはlocalStorageに保存されます</p>

        <div className="flex gap-2">
          <button
            className={`btn-primary flex-1 flex items-center justify-center gap-2 ${saved ? 'bg-emerald-600 hover:bg-emerald-600' : ''}`}
            onClick={handleSave}>
            <Check size={14} />{saved ? '保存しました' : '保存'}
          </button>
          <button className="btn-secondary" onClick={onClose}>キャンセル</button>
        </div>
      </div>
    </div>
  );
}
