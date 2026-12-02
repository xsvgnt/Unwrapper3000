import type { EncodingOption } from '../core/types.ts';
import {
  combinedSource,
  type InputSource,
  type SourceResult,
} from '../shared/results.ts';
import { el, clear } from './dom.ts';
import { createOutputEditor, type OutputEditor } from './editor.ts';
import { UnwrapWorker } from './worker-client.ts';
import { collectFromDataTransfer, collectFromFiles } from './files.ts';
import { buildZip } from './zip.ts';
import { downloadBlob, basename } from './download.ts';

const STATUS_LABEL: Record<SourceResult['status'], string> = {
  ok: 'OK',
  partial: 'Partial',
  error: 'Error',
};

interface Notice {
  kind: 'error' | 'warn';
  message: string;
}

export class App {
  private readonly root: HTMLElement;
  private readonly worker = new UnwrapWorker();

  private results: SourceResult[] = [];
  private activeIndex = -1;
  private encoding: EncodingOption = 'auto';
  private lastSources: InputSource[] = [];
  private collectWarnings: string[] = [];

  private pasteInput!: HTMLTextAreaElement;
  private encodingSelect!: HTMLSelectElement;
  private fileInput!: HTMLInputElement;
  private folderInput!: HTMLInputElement;
  private dropZone!: HTMLElement;
  private unwrapButton!: HTMLButtonElement;
  private tabs: HTMLButtonElement[] = [];
  private panels: Record<string, HTMLElement> = {};

  private progressEl!: HTMLElement;
  private progressBar!: HTMLProgressElement;
  private progressText!: HTMLElement;
  private noticesEl!: HTMLElement;
  private toolbarEl!: HTMLElement;
  private zipButton!: HTMLButtonElement;
  private listEl!: HTMLElement;

  private detailMetaEl!: HTMLElement;
  private downloadButton!: HTMLButtonElement;
  private copyButton!: HTMLButtonElement;
  private editorHost!: HTMLElement;
  private editor!: OutputEditor;
  private emptyState!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  mount(): void {
    clear(this.root);
    this.root.append(this.buildHeader(), this.buildMain(), this.buildFooter());
    this.editor = createOutputEditor(this.editorHost);
    this.selectTab('paste');
    this.updateOutputVisibility();
  }

  // --- structure -----------------------------------------------------------

  private buildHeader(): HTMLElement {
    return el('header', { class: 'app-header' }, [
      el('h1', {}, ['PL/SQL Unwrapper']),
      el('p', { class: 'tagline' }, [
        'Unwrap Oracle PL/SQL in your browser. Your code never leaves this device.',
      ]),
    ]);
  }

  private buildMain(): HTMLElement {
    const tablist = this.buildTabs();
    const pastePanel = this.buildPastePanel();
    const filesPanel = this.buildFilesPanel();
    this.panels = { paste: pastePanel, files: filesPanel };

    const encodingToolbar = this.buildEncodingToolbar();

    this.progressBar = el('progress', { class: 'progress-bar', max: '100', value: '0' }) as HTMLProgressElement;
    this.progressText = el('span', { class: 'progress-text' });
    this.progressEl = el('div', { class: 'progress', role: 'status', 'aria-live': 'polite', hidden: 'hidden' }, [
      this.progressBar,
      this.progressText,
    ]);

    this.noticesEl = el('div', { class: 'notices', role: 'status', 'aria-live': 'polite' });

    this.zipButton = el('button', { type: 'button', class: 'btn' }, ['Download all as ZIP']);
    this.zipButton.addEventListener('click', () => this.onDownloadZip());
    const toolbarSummary = el('span', { class: 'toolbar-summary' });
    this.toolbarEl = el('div', { class: 'results-toolbar', hidden: 'hidden' }, [
      toolbarSummary,
      el('span', { class: 'spacer' }),
      this.zipButton,
    ]);

    this.listEl = el('ul', { class: 'results-list', 'aria-label': 'Files', hidden: 'hidden' });

    const outputSection = this.buildOutputSection();

    return el('main', { class: 'app-main' }, [
      tablist,
      pastePanel,
      filesPanel,
      encodingToolbar,
      this.progressEl,
      this.noticesEl,
      this.toolbarEl,
      this.listEl,
      outputSection,
    ]);
  }

  private buildTabs(): HTMLElement {
    const mkTab = (id: string, label: string): HTMLButtonElement => {
      const tab = el('button', {
        type: 'button',
        class: 'tab',
        role: 'tab',
        id: `tab-${id}`,
        'aria-controls': `panel-${id}`,
        'aria-selected': 'false',
      }, [label]) as HTMLButtonElement;
      tab.dataset['tab'] = id;
      tab.addEventListener('click', () => this.selectTab(id));
      tab.addEventListener('keydown', (e) => this.onTabKey(e));
      this.tabs.push(tab);
      return tab;
    };
    return el('div', { class: 'tablist', role: 'tablist', 'aria-label': 'Input mode' }, [
      mkTab('paste', 'Paste'),
      mkTab('files', 'Files'),
    ]);
  }

  private buildPastePanel(): HTMLElement {
    const label = el('label', { class: 'field-label', for: 'paste-input' }, ['Paste wrapped PL/SQL']);
    this.pasteInput = el('textarea', {
      id: 'paste-input',
      class: 'paste-input',
      rows: '10',
      spellcheck: 'false',
      autocomplete: 'off',
      autocapitalize: 'off',
      placeholder: 'CREATE OR REPLACE PACKAGE BODY ... wrapped\na000000\n...',
    });

    this.unwrapButton = el('button', { type: 'button', class: 'btn btn-primary' }, ['Unwrap']);
    this.unwrapButton.addEventListener('click', () => void this.onPasteUnwrap());

    const clearBtn = el('button', { type: 'button', class: 'btn' }, ['Clear']);
    clearBtn.addEventListener('click', () => {
      this.pasteInput.value = '';
      this.pasteInput.focus();
    });

    return el('section', {
      class: 'panel',
      id: 'panel-paste',
      role: 'tabpanel',
      'aria-labelledby': 'tab-paste',
    }, [label, this.pasteInput, el('div', { class: 'controls' }, [this.unwrapButton, clearBtn])]);
  }

  private buildFilesPanel(): HTMLElement {
    this.fileInput = el('input', { type: 'file', id: 'file-input', multiple: 'multiple', class: 'visually-hidden' }) as HTMLInputElement;
    this.fileInput.addEventListener('change', () => void this.onFileInput(this.fileInput));

    this.folderInput = el('input', { type: 'file', id: 'folder-input', multiple: 'multiple', class: 'visually-hidden' }) as HTMLInputElement;
    this.folderInput.setAttribute('webkitdirectory', '');
    this.folderInput.addEventListener('change', () => void this.onFileInput(this.folderInput));

    const selectFiles = el('button', { type: 'button', class: 'btn btn-primary' }, ['Select files']);
    selectFiles.addEventListener('click', () => this.fileInput.click());
    const selectFolder = el('button', { type: 'button', class: 'btn' }, ['Select folder']);
    selectFolder.addEventListener('click', () => this.folderInput.click());

    this.dropZone = el('div', { class: 'dropzone', 'aria-hidden': 'true' }, [
      el('p', { class: 'dropzone-hint' }, ['Drop files or folders here']),
      el('div', { class: 'controls controls-center' }, [selectFiles, selectFolder]),
    ]);
    this.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.dropZone.classList.add('dragover');
    });
    this.dropZone.addEventListener('dragleave', () => this.dropZone.classList.remove('dragover'));
    this.dropZone.addEventListener('drop', (e) => void this.onDrop(e));

    return el('section', {
      class: 'panel',
      id: 'panel-files',
      role: 'tabpanel',
      'aria-labelledby': 'tab-files',
      hidden: 'hidden',
    }, [this.dropZone, this.fileInput, this.folderInput]);
  }

  private buildEncodingToolbar(): HTMLElement {
    this.encodingSelect = el('select', { id: 'encoding', class: 'encoding-select' }, [
      el('option', { value: 'auto' }, ['Encoding: auto (UTF-8 → windows-1252)']),
      el('option', { value: 'utf-8' }, ['UTF-8']),
      el('option', { value: 'windows-1252' }, ['windows-1252']),
      el('option', { value: 'iso-8859-15' }, ['ISO-8859-15']),
    ]) as HTMLSelectElement;
    this.encodingSelect.addEventListener('change', () => void this.onEncodingChange());
    return el('div', { class: 'encoding-toolbar' }, [
      el('label', { class: 'encoding-label', for: 'encoding' }, ['Text encoding']),
      this.encodingSelect,
    ]);
  }

  private buildOutputSection(): HTMLElement {
    this.detailMetaEl = el('div', { class: 'detail-meta' });
    this.downloadButton = el('button', { type: 'button', class: 'btn', hidden: 'hidden' }, ['Download']);
    this.downloadButton.addEventListener('click', () => this.onDownloadActive());
    this.copyButton = el('button', { type: 'button', class: 'btn btn-copy', hidden: 'hidden' }, ['Copy']);
    this.copyButton.addEventListener('click', () => void this.onCopy());
    this.editorHost = el('div', { class: 'editor-host' });
    this.emptyState = el('p', { class: 'empty-state' }, ['Unwrapped source will appear here.']);

    const detailBar = el('div', { class: 'detail-bar' }, [
      this.detailMetaEl,
      el('span', { class: 'spacer' }),
      this.downloadButton,
      this.copyButton,
    ]);
    return el('section', { class: 'output-section', 'aria-label': 'Output' }, [
      detailBar,
      this.emptyState,
      this.editorHost,
    ]);
  }

  private buildFooter(): HTMLElement {
    const version = el('span', { class: 'version' }, [`v${__APP_VERSION__}`]);
    return el('footer', { class: 'app-footer' }, [
      el('p', { class: 'privacy' }, [
        el('strong', {}, ['Your code never leaves this device. Works offline.']),
        ' See ',
        el('a', { href: 'https://github.com/plsql-unwrap/plsql-unwrap#how-to-verify-it-works-locally', rel: 'noopener' }, ['How to verify']),
        '.',
      ]),
      el('p', { class: 'legal' }, [
        'Unwrapping third-party code may be prohibited by that code’s license. ',
        'You are responsible for having the right to unwrap anything you process here.',
      ]),
      el('p', { class: 'credit' }, [
        'Algorithm and substitution table: public-domain work by Niels Teusink (2010). ',
        'Prior art: the Trivadis PL/SQL Unwrapper for SQL Developer. ',
        version,
      ]),
    ]);
  }

  // --- tabs ----------------------------------------------------------------

  private selectTab(id: string): void {
    for (const tab of this.tabs) {
      const selected = tab.dataset['tab'] === id;
      tab.setAttribute('aria-selected', selected ? 'true' : 'false');
      tab.classList.toggle('tab-active', selected);
      tab.tabIndex = selected ? 0 : -1;
    }
    for (const [key, panel] of Object.entries(this.panels)) panel.hidden = key !== id;
  }

  private onTabKey(e: KeyboardEvent): void {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const idx = this.tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    const next = e.key === 'ArrowRight' ? (idx + 1) % this.tabs.length : (idx - 1 + this.tabs.length) % this.tabs.length;
    const tab = this.tabs[next]!;
    this.selectTab(tab.dataset['tab']!);
    tab.focus();
  }

  // --- input handlers ------------------------------------------------------

  private async onPasteUnwrap(): Promise<void> {
    const text = this.pasteInput.value;
    if (text.trim().length === 0) {
      this.collectWarnings = [];
      this.lastSources = [];
      this.results = [];
      this.renderAll([{ kind: 'error', message: 'Nothing to unwrap — paste some wrapped PL/SQL first.' }]);
      return;
    }
    this.collectWarnings = [];
    this.lastSources = [{ name: 'Pasted input', text }];
    await this.process();
  }

  private async onFileInput(input: HTMLInputElement): Promise<void> {
    if (!input.files || input.files.length === 0) return;
    const { sources, warnings } = await collectFromFiles(input.files);
    input.value = '';
    await this.processSources(sources, warnings);
  }

  private async onDrop(e: DragEvent): Promise<void> {
    e.preventDefault();
    this.dropZone.classList.remove('dragover');
    if (!e.dataTransfer) return;
    const { sources, warnings } = await collectFromDataTransfer(e.dataTransfer);
    await this.processSources(sources, warnings);
  }

  private async processSources(sources: InputSource[], warnings: string[]): Promise<void> {
    if (sources.length === 0) {
      this.renderAll([{ kind: 'error', message: 'No readable files were found in that drop/selection.' }]);
      return;
    }
    this.collectWarnings = warnings;
    this.lastSources = sources;
    await this.process();
  }

  private async onEncodingChange(): Promise<void> {
    this.encoding = this.encodingSelect.value as EncodingOption;
    if (this.lastSources.length > 0) await this.process();
  }

  // --- processing ----------------------------------------------------------

  private async process(): Promise<void> {
    if (this.worker.isBusy) return;
    this.setProcessing(true);
    this.showProgress(0, this.lastSources.length);
    try {
      this.results = await this.worker.run(this.lastSources, this.encoding, (done, total) =>
        this.showProgress(done, total),
      );
    } catch (err) {
      this.results = [];
      this.renderAll([{ kind: 'error', message: `Unwrapping failed: ${(err as Error).message}` }]);
      this.setProcessing(false);
      this.hideProgress();
      return;
    }
    this.setProcessing(false);
    this.hideProgress();
    this.renderResultsToolbar();
    this.renderList();
    this.showActive(this.results.length > 0 ? 0 : -1);
  }

  private setProcessing(on: boolean): void {
    this.unwrapButton.disabled = on;
  }

  private showProgress(done: number, total: number): void {
    this.progressEl.hidden = false;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    this.progressBar.value = pct;
    this.progressText.textContent = total > 1 ? `Processing ${done} / ${total} files…` : 'Unwrapping…';
  }

  private hideProgress(): void {
    this.progressEl.hidden = true;
  }

  // --- rendering -----------------------------------------------------------

  private renderResultsToolbar(): void {
    const anyUnits = this.results.some((r) => r.result.units.length > 0);
    const many = this.results.length > 1;
    this.toolbarEl.hidden = !many;
    this.zipButton.disabled = !anyUnits;
    const summary = this.toolbarEl.querySelector('.toolbar-summary');
    if (summary) {
      const totalUnits = this.results.reduce((n, r) => n + r.result.units.length, 0);
      summary.textContent = `${this.results.length} files · ${totalUnits} units`;
    }
  }

  private renderList(): void {
    clear(this.listEl);
    const many = this.results.length > 1;
    this.listEl.hidden = !many;
    if (!many) return;
    this.results.forEach((r, i) => {
      const btn = el('button', {
        type: 'button',
        class: `result-item status-${r.status}`,
        'aria-pressed': i === this.activeIndex ? 'true' : 'false',
      }, [
        el('span', { class: `badge badge-${r.status}` }, [STATUS_LABEL[r.status]]),
        el('span', { class: 'result-name' }, [r.name]),
        el('span', { class: 'result-units' }, [
          `${r.result.units.length} unit${r.result.units.length === 1 ? '' : 's'}`,
        ]),
      ]);
      btn.addEventListener('click', () => this.showActive(i));
      this.listEl.append(el('li', { class: 'result-row' }, [btn]));
    });
  }

  private showActive(index: number): void {
    this.activeIndex = index;
    clear(this.detailMetaEl);

    if (index < 0 || index >= this.results.length) {
      this.editor.setContent('');
      this.updateOutputVisibility();
      this.renderNotices(this.collectNotices());
      this.refreshListPressed();
      return;
    }

    const r = this.results[index]!;
    this.editor.setContent(combinedSource(r.result));

    const unitWord = `${r.result.units.length} unit${r.result.units.length === 1 ? '' : 's'}`;
    this.detailMetaEl.append(
      el('span', { class: `badge badge-${r.status}` }, [STATUS_LABEL[r.status]]),
      el('span', { class: 'detail-name' }, [r.name]),
      el('span', {}, [unitWord]),
    );
    const mismatched = r.result.units.filter((u) => u.hashStatus === 'mismatch').length;
    if (mismatched > 0) {
      this.detailMetaEl.append(el('span', { class: 'badge badge-warn' }, [`${mismatched} hash mismatch`]));
    }

    this.updateOutputVisibility();
    this.renderNotices(this.collectNotices());
    this.refreshListPressed();
  }

  private collectNotices(): Notice[] {
    const notices: Notice[] = this.collectWarnings.map((w) => ({ kind: 'warn' as const, message: w }));
    const r = this.results[this.activeIndex]?.result;
    if (r) {
      for (const e of r.errors) notices.push({ kind: 'error', message: e.message });
      for (const w of r.warnings) notices.push({ kind: 'warn', message: w });
    }
    return notices;
  }

  private refreshListPressed(): void {
    this.listEl
      .querySelectorAll<HTMLButtonElement>('.result-item')
      .forEach((item, i) => item.setAttribute('aria-pressed', i === this.activeIndex ? 'true' : 'false'));
  }

  private updateOutputVisibility(): void {
    const hasContent = this.editor.getContent().length > 0;
    this.emptyState.hidden = hasContent;
    this.editorHost.hidden = !hasContent;
    this.copyButton.hidden = !hasContent;
    this.downloadButton.hidden = !hasContent;
  }

  private renderAll(notices: Notice[]): void {
    this.renderResultsToolbar();
    this.renderList();
    this.showActive(this.results.length > 0 ? 0 : -1);
    this.renderNotices(notices);
  }

  private renderNotices(notices: Notice[]): void {
    clear(this.noticesEl);
    for (const n of notices) {
      this.noticesEl.append(el('div', { class: `notice notice-${n.kind}` }, [n.message]));
    }
  }

  // --- output actions ------------------------------------------------------

  private async onCopy(): Promise<void> {
    const content = this.editor.getContent();
    if (content.length === 0) return;
    try {
      await navigator.clipboard.writeText(content);
      this.flashButton(this.copyButton, 'Copied', 'Copy');
    } catch {
      this.flashButton(this.copyButton, 'Copy failed', 'Copy');
    }
  }

  private onDownloadActive(): void {
    const r = this.results[this.activeIndex];
    if (!r || r.result.units.length === 0) return;
    const name = r.name === 'Pasted input' ? 'unwrapped.sql' : basename(r.name);
    downloadBlob(name, combinedSource(r.result), 'text/plain;charset=utf-8');
  }

  private onDownloadZip(): void {
    if (this.results.length === 0) return;
    const zip = buildZip(this.results);
    downloadBlob('unwrapped.zip', zip, 'application/zip');
  }

  private flashButton(button: HTMLButtonElement, message: string, original: string): void {
    button.textContent = message;
    window.setTimeout(() => {
      button.textContent = original;
    }, 1500);
  }
}
