import type { CodeFile, Chunk } from '../types';

/**
 * コードファイルをチャンクに分割する
 *
 * 戦略:
 * 1. C/C++/Python/JS/TS: 関数・クラス境界での分割を試みる
 * 2. 境界が少ない場合: 固定行数 + オーバーラップで分割
 * 3. 各チャンクにファイルパス・行番号をプレフィックスとして付与
 */

// 関数/クラス開始行を検出するパターン（言語別）
const BOUNDARY_PATTERNS: Record<string, RegExp> = {
  c:          /^[a-zA-Z_][a-zA-Z0-9_\s\*]+\s+\w+\s*\([^;]*\)\s*\{?\s*$/,
  cpp:        /^(?:(?:static|inline|virtual|explicit|constexpr)\s+)*[a-zA-Z_][\w:*&\s<>]+\s*\([^;]*\)\s*(?:const)?\s*\{?\s*$/,
  python:     /^(?:def|class|async def)\s+\w+/,
  javascript: /^(?:(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+\w+|(?:const|let|var)\s+\w+\s*=\s*(?:async\s+)?\(?)/,
  typescript: /^(?:(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+\w+|(?:export\s+)?(?:abstract\s+)?class\s+\w+|(?:const|let)\s+\w+\s*[:=])/,
  java:       /^\s*(?:public|private|protected|static|final|native|synchronized|abstract|transient).*\(.*\)\s*(?:throws\s+\w+)?\s*\{?\s*$/,
  rust:       /^(?:pub\s+)?(?:async\s+)?fn\s+\w+|^(?:pub\s+)?(?:struct|enum|impl|trait)\s+\w+/,
  go:         /^func\s+(?:\(\w+\s+\*?\w+\)\s+)?\w+\s*\(/,
};

function findBoundaries(lines: string[], language: string): number[] {
  const pattern = BOUNDARY_PATTERNS[language];
  if (!pattern) return [];

  const boundaries: number[] = [0];
  for (let i = 1; i < lines.length; i++) {
    if (pattern.test(lines[i].trim())) {
      boundaries.push(i);
    }
  }
  return boundaries;
}

function makeChunk(
  file: CodeFile,
  lines: string[],
  startLine: number,
  endLine: number,
  index: number
): Omit<Chunk, 'vector'> {
  const rawContent = lines.slice(startLine, endLine).join('\n');
  const content = `// File: ${file.path} (L${startLine + 1}–${endLine})\n// Language: ${file.language}\n\n${rawContent}`;

  return {
    id: `${file.path}::${index}`,
    path: file.path,
    language: file.language,
    content,
    rawContent,
    startLine: startLine + 1,
    endLine,
  };
}

export function chunkFile(
  file: CodeFile,
  chunkLines: number,
  overlapLines: number
): Omit<Chunk, 'vector'>[] {
  const lines = file.content.split('\n');
  if (lines.length === 0) return [];

  const chunks: Omit<Chunk, 'vector'>[] = [];

  // 境界を検出して境界ベースで分割を試みる
  const boundaries = findBoundaries(lines, file.language);

  if (boundaries.length > 2) {
    // 境界ベース分割: 隣接する境界をまとめて chunkLines 未満に収める
    let groupStart = 0;
    let chunkIdx = 0;

    for (let i = 1; i <= boundaries.length; i++) {
      const groupEnd = i < boundaries.length ? boundaries[i] : lines.length;
      const size = groupEnd - boundaries[groupStart];

      if (size >= chunkLines || i === boundaries.length) {
        const start = boundaries[groupStart];
        const end = Math.min(groupEnd, lines.length);
        chunks.push(makeChunk(file, lines, start, end, chunkIdx++));
        groupStart = i < boundaries.length ? i : i;
      }
    }
  } else {
    // 固定行数 + オーバーラップで分割
    let i = 0;
    let chunkIdx = 0;
    while (i < lines.length) {
      const start = i;
      const end = Math.min(lines.length, i + chunkLines);
      chunks.push(makeChunk(file, lines, start, end, chunkIdx++));
      i += chunkLines - overlapLines;
    }
  }

  return chunks;
}

export function chunkFiles(
  files: CodeFile[],
  chunkLines: number,
  overlapLines: number
): Omit<Chunk, 'vector'>[] {
  return files.flatMap(f => chunkFile(f, chunkLines, overlapLines));
}
