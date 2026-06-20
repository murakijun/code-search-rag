import type { CodeFile, LoadProgress } from '../types';

// スキップするディレクトリ名
const SKIP_DIRS = new Set([
  '.git', 'node_modules', '__pycache__', '.svn', '.hg',
  'build', 'dist', 'out', 'target', 'bin', 'obj',
  '.cache', '.vscode', '.idea', 'venv', '.env',
]);

// 対応する拡張子 → 言語名
const EXT_MAP: Record<string, string> = {
  '.c': 'c', '.h': 'c',
  '.cpp': 'cpp', '.cxx': 'cpp', '.cc': 'cpp',
  '.hpp': 'cpp', '.hxx': 'cpp',
  '.s': 'asm', '.S': 'asm', '.asm': 'asm',
  '.py': 'python',
  '.js': 'javascript', '.mjs': 'javascript',
  '.ts': 'typescript', '.tsx': 'typescript',
  '.java': 'java',
  '.rs': 'rust',
  '.go': 'go',
  '.cs': 'csharp',
  '.rb': 'ruby',
  '.php': 'php',
  '.swift': 'swift',
  '.kt': 'kotlin',
  '.sh': 'bash', '.bash': 'bash', '.zsh': 'bash',
  '.html': 'html', '.htm': 'html',
  '.css': 'css', '.scss': 'scss',
  '.json': 'json',
  '.yaml': 'yaml', '.yml': 'yaml',
  '.xml': 'xml',
  '.toml': 'toml',
  '.md': 'markdown', '.txt': 'text',
  '.cmake': 'cmake', '.mk': 'makefile',
  '.ld': 'linker', '.ldf': 'linker',
};

// Makefileなどの拡張子なしファイル
const SPECIAL_NAMES: Record<string, string> = {
  'makefile': 'makefile', 'Makefile': 'makefile',
  'CMakeLists.txt': 'cmake',
  'Dockerfile': 'dockerfile',
  'Jenkinsfile': 'groovy',
};

const MAX_FILE_SIZE = 1_000_000; // 1MB
const MAX_TOTAL_FILES = 3000;

function getLanguage(name: string): string | null {
  if (SPECIAL_NAMES[name]) return SPECIAL_NAMES[name];
  const ext = '.' + name.split('.').pop()!;
  return EXT_MAP[ext] ?? null;
}

async function readEntries(
  dirHandle: FileSystemDirectoryHandle,
  basePath: string,
  files: CodeFile[],
  onProgress: (p: LoadProgress) => void,
  stats: { loaded: number; skipped: number }
): Promise<void> {
  for await (const entry of (dirHandle as any).values()) {
    if (stats.loaded >= MAX_TOTAL_FILES) break;

    if (entry.kind === 'directory') {
      if (SKIP_DIRS.has(entry.name)) continue;
      await readEntries(
        entry as FileSystemDirectoryHandle,
        basePath ? `${basePath}/${entry.name}` : entry.name,
        files,
        onProgress,
        stats
      );
    } else {
      const language = getLanguage(entry.name);
      if (!language) { stats.skipped++; continue; }

      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        if (file.size > MAX_FILE_SIZE) { stats.skipped++; continue; }

        const content = await file.text();
        const path = basePath ? `${basePath}/${entry.name}` : entry.name;

        files.push({
          path,
          name: entry.name,
          language,
          content,
          size: file.size,
          lineCount: content.split('\n').length,
        });

        stats.loaded++;
        onProgress({ loaded: stats.loaded, skipped: stats.skipped, current: path });
      } catch {
        stats.skipped++;
      }
    }
  }
}

/**
 * フォルダを選択してすべてのコードファイルを読み込む
 */
export async function loadDirectory(
  onProgress: (p: LoadProgress) => void
): Promise<{ files: CodeFile[]; rootName: string }> {
  const dirHandle = await (window as any).showDirectoryPicker({ mode: 'read' });
  const files: CodeFile[] = [];
  const stats = { loaded: 0, skipped: 0 };

  await readEntries(dirHandle, '', files, onProgress, stats);

  return { files, rootName: dirHandle.name };
}
