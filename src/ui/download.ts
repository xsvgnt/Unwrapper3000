/** Triggers a client-side download of in-memory data. No network involved. */
export function downloadBlob(filename: string, data: Uint8Array | string, mime: string): void {
  // Copy typed arrays into a plain ArrayBuffer-backed view for Blob typing.
  const part: BlobPart = typeof data === 'string' ? data : new Uint8Array(data);
  const blob = new Blob([part], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The last path segment of a possibly-folder-relative name. */
export function basename(name: string): string {
  const parts = name.split(/[\\/]/);
  return parts[parts.length - 1] || name;
}
