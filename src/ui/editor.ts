import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers, highlightSpecialChars } from '@codemirror/view';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { sql, PLSQL } from '@codemirror/lang-sql';
import { tags as t } from '@lezer/highlight';

/**
 * Highlight colours are expressed as CSS custom properties so a single set of
 * variables in style.css drives both light and dark themes. Custom properties
 * inherit through the shadow boundary, so they still resolve inside the editor.
 */
const highlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--cm-keyword)' },
  { tag: [t.string, t.special(t.string)], color: 'var(--cm-string)' },
  { tag: [t.lineComment, t.blockComment], color: 'var(--cm-comment)', fontStyle: 'italic' },
  { tag: [t.number, t.bool, t.null], color: 'var(--cm-number)' },
  { tag: [t.operator, t.derefOperator, t.punctuation], color: 'var(--cm-operator)' },
  { tag: [t.typeName, t.className, t.definitionKeyword], color: 'var(--cm-type)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--cm-function)' },
]);

/**
 * The editor's own theme (background, gutters, font). Defined here rather than
 * in the global stylesheet because the editor lives in a shadow root (so that
 * CodeMirror injects its styles via adoptedStyleSheets and never an inline
 * <style>, which the strict CSP would block).
 */
const editorTheme = EditorView.theme({
  '&': {
    backgroundColor: 'var(--editor-bg)',
    color: 'var(--text)',
    maxHeight: '65vh',
    fontSize: '0.86rem',
  },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.5' },
  '.cm-gutters': {
    backgroundColor: 'var(--gutter-bg)',
    color: 'var(--gutter-fg)',
    border: 'none',
    borderRight: '1px solid var(--border)',
  },
  '.cm-activeLineGutter': { backgroundColor: 'var(--gutter-bg)' },
  '.cm-content': { caretColor: 'var(--text)' },
  '&.cm-focused': { outline: '2px solid var(--focus)', outlineOffset: '-2px' },
});

export interface OutputEditor {
  readonly view: EditorView;
  setContent(text: string): void;
  getContent(): string;
  destroy(): void;
}

/** Creates a read-only, virtualized CodeMirror 6 viewer with PL/SQL highlighting. */
export function createOutputEditor(host: HTMLElement): OutputEditor {
  // Shadow root => style-mod uses adoptedStyleSheets (CSP-safe), not <style>.
  const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });

  const state = EditorState.create({
    doc: '',
    extensions: [
      lineNumbers(),
      highlightSpecialChars(),
      syntaxHighlighting(highlightStyle),
      editorTheme,
      sql({ dialect: PLSQL }),
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorView.contentAttributes.of({ 'aria-label': 'Unwrapped PL/SQL source', tabindex: '0' }),
    ],
  });

  const view = new EditorView({ state, parent: shadow });

  return {
    view,
    setContent(text: string): void {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    getContent(): string {
      return view.state.doc.toString();
    },
    destroy(): void {
      view.destroy();
    },
  };
}
