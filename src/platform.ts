// File access. In the Tauri desktop build, files are written through a Rust
// command that saves atomically and keeps the previous good save as a .bak.
// In a plain browser (development), files are downloaded / picked instead.

import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { save, open } from '@tauri-apps/plugin-dialog';
import { appStore } from './storage/store';

export const isDesktop = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export interface FileFilter {
  name: string;
  extensions: string[];
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

const textBytes = (s: string) => new TextEncoder().encode(s);

function download(name: string, bytes: Uint8Array, mime: string) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Returns the path written (desktop) or the file name (browser), or null if cancelled. */
export async function saveBytes(defaultName: string, data: Uint8Array | string, filter: FileFilter, mime: string, existingPath?: string | null): Promise<string | null> {
  const bytes = typeof data === 'string' ? textBytes(data) : data;
  if (isDesktop()) {
    const path = existingPath ?? (await save({ defaultPath: defaultName, filters: [filter] }));
    if (!path) return null;
    await invoke('save_file_atomic', { path, dataBase64: toBase64(bytes) });
    return path;
  }
  download(defaultName, bytes, mime);
  return defaultName;
}

export interface OpenedText {
  name: string;
  path: string | null;
  text: string;
  /** desktop only: reads the .bak written by the previous successful save */
  readBackup?: () => Promise<string>;
}

export async function openText(filter: FileFilter): Promise<OpenedText | null> {
  if (isDesktop()) {
    const path = await open({ multiple: false, filters: [filter] });
    if (!path || Array.isArray(path)) return null;
    const text = await invoke<string>('read_text_file', { path });
    return {
      name: path.split(/[\\/]/).pop() ?? path,
      path,
      text,
      readBackup: () => invoke<string>('read_text_file', { path: `${path}.bak` }),
    };
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = filter.extensions.map((e) => `.${e}`).join(',');
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      resolve({ name: f.name, path: null, text: await f.text() });
    };
    input.click();
  });
}

export async function openImageFile(): Promise<{ name: string; dataUrl: string } | null> {
  // Same flow in both builds: the webview's file picker reads the image locally.
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, dataUrl: String(r.result) });
      r.readAsDataURL(f);
    };
    input.click();
  });
}

// ---------- autosave and closing the window ----------
// Desktop: one recovery file in the app's data folder, written atomically by Rust.
// Browser (development): localStorage, which may refuse a very large project.

const AUTOSAVE_KEY = 'scarcies.autosave';

export async function autosaveWrite(text: string): Promise<void> {
  if (isDesktop()) return invoke('autosave_write', { text });
  appStore().set(AUTOSAVE_KEY, text);
}

export async function autosaveRead(): Promise<string | null> {
  if (isDesktop()) return invoke<string | null>('autosave_read');
  return appStore().get(AUTOSAVE_KEY);
}

export async function autosaveClear(): Promise<void> {
  if (isDesktop()) return invoke('autosave_clear');
  appStore().remove(AUTOSAVE_KEY);
}

/**
 * Ask before the app closes. `shouldBlock` returns true to keep the window open
 * (and show the app's own Save changes? prompt). Returns a function that stops listening.
 * Desktop: the window's close button. Browser: the page's leave-site prompt.
 */
export function onCloseRequested(shouldBlock: () => boolean): () => void {
  if (isDesktop()) {
    let stop: (() => void) | null = null;
    let gone = false;
    void getCurrentWindow()
      .onCloseRequested((e) => {
        if (shouldBlock()) e.preventDefault();
      })
      .then((un) => (gone ? un() : (stop = un)));
    return () => {
      gone = true;
      stop?.();
    };
  }
  const before = (e: BeforeUnloadEvent) => {
    if (!shouldBlock()) return;
    e.preventDefault();
    e.returnValue = '';
  };
  window.addEventListener('beforeunload', before);
  return () => window.removeEventListener('beforeunload', before);
}

/** Close the app window now, without asking again (desktop only). */
export async function closeWindowNow(): Promise<void> {
  if (!isDesktop()) return;
  await getCurrentWindow().destroy();
}
