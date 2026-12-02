import type { InputSource } from '../shared/results.ts';

const LARGE_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

export interface CollectResult {
  sources: InputSource[];
  warnings: string[];
}

function relativeName(file: File): string {
  // webkitRelativePath is set when a folder is chosen via <input webkitdirectory>.
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return rel && rel.length > 0 ? rel : file.name;
}

async function toSource(file: File, name: string, warnings: string[]): Promise<InputSource> {
  if (file.size > LARGE_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(0);
    warnings.push(`${name} is large (${mb} MB); unwrapping may be slow.`);
  }
  return { name, text: await file.text() };
}

/** Reads a FileList (from <input>), preserving folder-relative paths. */
export async function collectFromFiles(files: FileList | File[]): Promise<CollectResult> {
  const warnings: string[] = [];
  const list = Array.from(files);
  const sources = await Promise.all(list.map((f) => toSource(f, relativeName(f), warnings)));
  return { sources, warnings };
}

// --- Drag & drop, including folders via webkitGetAsEntry ---------------------

type FileEntry = FileSystemEntry & {
  isFile: boolean;
  isDirectory: boolean;
  fullPath: string;
};

function fileFromEntry(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

function readDirBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

async function readAllDirEntries(dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = dir.createReader();
  const all: FileSystemEntry[] = [];
  // readEntries returns in batches; keep reading until an empty batch.
  for (;;) {
    const batch = await readDirBatch(reader);
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function walkEntry(entry: FileEntry, warnings: string[]): Promise<InputSource[]> {
  if (entry.isFile) {
    const file = await fileFromEntry(entry as unknown as FileSystemFileEntry);
    const name = entry.fullPath.replace(/^\//, '') || file.name;
    return [await toSource(file, name, warnings)];
  }
  if (entry.isDirectory) {
    const children = await readAllDirEntries(entry as unknown as FileSystemDirectoryEntry);
    const nested = await Promise.all(children.map((c) => walkEntry(c as FileEntry, warnings)));
    return nested.flat();
  }
  return [];
}

/**
 * Reads a drop's DataTransfer. Entries must be captured synchronously (the list
 * is emptied once the drop handler returns), so pass the items immediately.
 */
export async function collectFromDataTransfer(dt: DataTransfer): Promise<CollectResult> {
  const warnings: string[] = [];

  // Capture entries synchronously.
  const roots: FileEntry[] = [];
  const plainFiles: File[] = [];
  const supportsEntries =
    dt.items.length > 0 && typeof dt.items[0]?.webkitGetAsEntry === 'function';

  if (supportsEntries) {
    for (const item of Array.from(dt.items)) {
      if (item.kind !== 'file') continue;
      const entry = item.webkitGetAsEntry();
      if (entry) roots.push(entry as FileEntry);
      else {
        const f = item.getAsFile();
        if (f) plainFiles.push(f);
      }
    }
  } else {
    plainFiles.push(...Array.from(dt.files));
  }

  const nested = await Promise.all(roots.map((e) => walkEntry(e, warnings)));
  const fromEntries = nested.flat();
  const fromPlain = await Promise.all(
    plainFiles.map((f) => toSource(f, f.name, warnings)),
  );

  return { sources: [...fromEntries, ...fromPlain], warnings };
}
