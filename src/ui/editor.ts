import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers, highlightSpecialChars } from '@codemirror/view';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { sql, PLSQL } from '@codemirror/lang-sql';
import { tags as t } from '@lezer/highlight';

/**
 * Highlight colours are expressed as CSS custom properties so a single set of
 * variables in style.css drives both light and dark themes (via
 * prefers-color-scheme) without shipping a second JS theme.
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

export interface OutputEditor {
  readonly view: EditorView;
  setContent(text: string): void;
  getContent(): string;
  destroy(): void;
}

/** Creates a read-only, virtualized CodeMirror 6 viewer with PL/SQL highlighting. */
export function createOutputEditor(parent: HTMLElement): OutputEditor {
  const state = EditorState.create({
    doc: '',
    extensions: [
      lineNumbers(),
      highlightSpecialChars(),
      syntaxHighlighting(highlightStyle),
      sql({ dialect: PLSQL }),
      EditorState.readOnly.of(true),
      EditorView.editable.of(false),
      EditorView.contentAttributes.of({ 'aria-label': 'Unwrapped PL/SQL source', tabindex: '0' }),
    ],
  });

  const view = new EditorView({ state, parent });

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
