import { unwrap } from '../core/unwrap.ts';
import type { EncodingOption, UnwrapResult } from '../core/types.ts';
import { el, clear } from './dom.ts';
import { createOutputEditor, type OutputEditor } from './editor.ts';

export interface InputSource {
  name: string;
  text: string;
}

export interface SourceResult {
  name: string;
  status: 'ok' | 'partial' | 'error';
  result: UnwrapResult;
}

function statusOf(r: UnwrapResult): SourceResult['status'] {
  if (r.units.length === 0) return 'error';
  if (r.errors.length > 0 || r.warnings.length > 0) return 'partial';
  return 'ok';
}

const STATUS_LABEL: Record<SourceResult['status'], string> = {
  ok: 'OK',
  partial: 'Partial',
  error: 'Error',
};

/**
 * Runs the unwrap for each source. In milestone 3 this is on the main thread;
 * milestone 4 replaces the body with a Web Worker without changing callers.
 */
async function runUnwrap(sources: InputSource[], encoding: EncodingOption): Promise<SourceResult[]> {
  const out: SourceResult[] = [];
  for (const source of sources) {
    const result = await unwrap(source.text, { encoding });
    out.push({ name: source.name, status: statusOf(result), result });
  }
  return out;
}

function combinedSource(result: UnwrapResult): string {
  return result.units.map((u) => u.source).join('\n');
}

export class App {
  private readonly root: HTMLElement;
  private results: SourceResult[] = [];
  private activeIndex = -1;
  private encoding: EncodingOption = 'auto';
  private lastSources: InputSource[] = [];

  private pasteInput!: HTMLTextAreaElement;
  private encodingSelect!: HTMLSelectElement;
  private listEl!: HTMLElement;
  private noticesEl!: HTMLElement;
  private detailMetaEl!: HTMLElement;
  private editorHost!: HTMLElement;
  private editor!: OutputEditor;
  private copyButton!: HTMLButtonElement;
  private emptyState!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  mount(): void {
    clear(this.root);
    this.root.append(this.buildHeader(), this.buildMain(), this.buildFooter());
    this.editor = createOutputEditor(this.editorHost);
    this.updateOutputVisibility();
  }

  private buildHeader(): HTMLElement {
    return el('header', { class: 'app-header' }, [
      el('h1', {}, ['PL/SQL Unwrapper']),
      el('p', { class: 'tagline' }, [
        'Unwrap Oracle PL/SQL in your browser. Your code never leaves this device.',
      ]),
    ]);
  }

  private buildMain(): HTMLElement {
    const label = el('label', { class: 'field-label', for: 'paste-input' }, [
      'Paste wrapped PL/SQL',
    ]);
    this.pasteInput = el('textarea', {
      id: 'paste-input',
      class: 'paste-input',
      rows: '10',
      spellcheck: 'false',
      autocomplete: 'off',
      autocapitalize: 'off',
      placeholder: 'CREATE OR REPLACE PACKAGE BODY ... wrapped\na000000\n...',
    });

    const unwrapBtn = el('button', { type: 'button', class: 'btn btn-primary' }, ['Unwrap']);
    unwrapBtn.addEventListener('click', () => void this.onPasteUnwrap());

    const clearBtn = el('button', { type: 'button', class: 'btn' }, ['Clear']);
    clearBtn.addEventListener('click', () => {
      this.pasteInput.value = '';
      this.pasteInput.focus();
    });

    this.encodingSelect = el('select', { id: 'encoding', class: 'encoding-select' }, [
      el('option', { value: 'auto' }, ['Encoding: auto']),
      el('option', { value: 'utf-8' }, ['UTF-8']),
      el('option', { value: 'windows-1252' }, ['windows-1252']),
      el('option', { value: 'iso-8859-15' }, ['ISO-8859-15']),
    ]) as HTMLSelectElement;
    this.encodingSelect.addEventListener('change', () => void this.onEncodingChange());
    const encodingLabel = el('label', { class: 'encoding-label', for: 'encoding' }, [
      'Text encoding',
    ]);

    const controls = el('div', { class: 'controls' }, [
      unwrapBtn,
      clearBtn,
      el('span', { class: 'spacer' }),
      encodingLabel,
      this.encodingSelect,
    ]);

    const inputSection = el('section', { class: 'input-section', 'aria-label': 'Input' }, [
      label,
      this.pasteInput,
      controls,
    ]);

    this.noticesEl = el('div', { class: 'notices', role: 'status', 'aria-live': 'polite' });

    this.listEl = el('ul', { class: 'results-list', 'aria-label': 'Files', hidden: 'hidden' });

    this.detailMetaEl = el('div', { class: 'detail-meta' });
    this.copyButton = el('button', { type: 'button', class: 'btn btn-copy', hidden: 'hidden' }, [
      'Copy',
    ]);
    this.copyButton.addEventListener('click', () => void this.onCopy());
    this.editorHost = el('div', { class: 'editor-host' });
    this.emptyState = el('p', { class: 'empty-state' }, [
      'Unwrapped source will appear here.',
    ]);

    const detailBar = el('div', { class: 'detail-bar' }, [this.detailMetaEl, this.copyButton]);
    const outputSection = el('section', { class: 'output-section', 'aria-label': 'Output' }, [
      detailBar,
      this.emptyState,
      this.editorHost,
    ]);

    return el('main', { class: 'app-main' }, [
      inputSection,
      this.noticesEl,
      this.listEl,
      outputSection,
    ]);
  }

  private buildFooter(): HTMLElement {
    const version = el('span', { class: 'version' }, [`v${__APP_VERSION__}`]);
    return el('footer', { class: 'app-footer' }, [
      el('p', { class: 'privacy' }, [
        el('strong', {}, ['Your code never leaves this device. Works offline.']),
        ' See ',
        el('a', { href: 'https://github.com/plsql-unwrap/plsql-unwrap#how-to-verify-it-works-locally', rel: 'noopener' }, [
          'How to verify',
        ]),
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

  // --- behaviour -----------------------------------------------------------

  private async onPasteUnwrap(): Promise<void> {
    const text = this.pasteInput.value;
    if (text.trim().length === 0) {
      this.lastSources = [];
      this.results = [];
      this.renderNotices([{ kind: 'error', message: 'Nothing to unwrap — paste some wrapped PL/SQL first.' }]);
      this.renderList();
      this.showActive(-1);
      return;
    }
    this.lastSources = [{ name: 'Pasted input', text }];
    await this.process();
  }

  private async onEncodingChange(): Promise<void> {
    this.encoding = this.encodingSelect.value as EncodingOption;
    if (this.lastSources.length > 0) await this.process();
  }

  private async process(): Promise<void> {
    this.results = await runUnwrap(this.lastSources, this.encoding);
    this.renderList();
    this.showActive(this.results.length > 0 ? 0 : -1);
    this.renderGlobalNotices();
  }

  private renderGlobalNotices(): void {
    // For a single source, surface its errors/warnings globally too.
    if (this.results.length !== 1) {
      this.renderNotices([]);
      return;
    }
    const r = this.results[0]!.result;
    const notices: Notice[] = [
      ...r.errors.map((e) => ({ kind: 'error' as const, message: e.message })),
      ...r.warnings.map((w) => ({ kind: 'warn' as const, message: w })),
    ];
    this.renderNotices(notices);
  }

  private renderList(): void {
    clear(this.listEl);
    const many = this.results.length > 1;
    this.listEl.hidden = !many;
    if (!many) return;
    this.results.forEach((r, i) => {
      const row = el('li', { class: 'result-row' });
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
      row.append(btn);
      this.listEl.append(row);
    });
  }

  private showActive(index: number): void {
    this.activeIndex = index;
    clear(this.detailMetaEl);

    if (index < 0 || index >= this.results.length) {
      this.editor.setContent('');
      this.updateOutputVisibility();
      this.refreshListPressed();
      return;
    }

    const r = this.results[index]!;
    const content = combinedSource(r.result);
    this.editor.setContent(content);

    const unitWord = `${r.result.units.length} unit${r.result.units.length === 1 ? '' : 's'}`;
    this.detailMetaEl.append(
      el('span', { class: `badge badge-${r.status}` }, [STATUS_LABEL[r.status]]),
      el('span', { class: 'detail-name' }, [r.name]),
      el('span', {}, [unitWord]),
    );
    const mismatched = r.result.units.filter((u) => u.hashStatus === 'mismatch').length;
    if (mismatched > 0) {
      this.detailMetaEl.append(
        el('span', { class: 'badge badge-warn' }, [`${mismatched} hash mismatch`]),
      );
    }

    this.updateOutputVisibility();
    this.refreshListPressed();
  }

  private refreshListPressed(): void {
    const items = this.listEl.querySelectorAll<HTMLButtonElement>('.result-item');
    items.forEach((item, i) => item.setAttribute('aria-pressed', i === this.activeIndex ? 'true' : 'false'));
  }

  private updateOutputVisibility(): void {
    const hasContent = this.editor.getContent().length > 0;
    this.emptyState.hidden = hasContent;
    this.editorHost.hidden = !hasContent;
    this.copyButton.hidden = !hasContent;
  }

  private async onCopy(): Promise<void> {
    const content = this.editor.getContent();
    if (content.length === 0) return;
    try {
      await navigator.clipboard.writeText(content);
      this.flashCopy('Copied');
    } catch {
      this.flashCopy('Copy failed');
    }
  }

  private flashCopy(message: string): void {
    const original = 'Copy';
    this.copyButton.textContent = message;
    window.setTimeout(() => {
      this.copyButton.textContent = original;
    }, 1500);
  }

  private renderNotices(notices: Notice[]): void {
    clear(this.noticesEl);
    for (const n of notices) {
      this.noticesEl.append(el('div', { class: `notice notice-${n.kind}` }, [n.message]));
    }
  }
}

interface Notice {
  kind: 'error' | 'warn';
  message: string;
}
