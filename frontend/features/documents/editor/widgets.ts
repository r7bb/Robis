import { type EditorView, WidgetType } from '@codemirror/view';
import { toggleTaskAt } from './editor-commands.ts';
import { type EditorHost, editorHost, type IssueFound } from './editor-host.ts';

/**
 * What the editor draws in place of Markdown marks on lines not being
 * edited: a bullet, a checklist box, a divider and an issue chip. The text
 * underneath is unchanged; putting the caret on the line shows the marks
 * again.
 */

/** A list item's `- `, drawn as a dot. */
export class BulletWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const dot = document.createElement('span');
    dot.className = 'cm-md-bullet';
    dot.setAttribute('aria-hidden', 'true');
    dot.textContent = '•';
    return dot;
  }

  // A press on the dot puts the caret there, as on any letter.
  override ignoreEvent(): boolean {
    return false;
  }
}

/**
 * A checklist item's `- [ ] `, drawn as a real checkbox: a screen reader
 * hears a checkbox, ticked or not, named by the item's words. A press
 * ticks it in the text (`[ ]` to `[x]`), as one edit everyone sees; the
 * caret stays where it was.
 */
export class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly label: string,
  ) {
    super();
  }

  override eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked && other.label === this.label;
  }

  toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.className = 'cm-md-box';
    box.checked = this.checked;
    box.tabIndex = -1;
    const words = view.state.facet(editorHost)?.words;
    box.setAttribute('aria-label', words ? words.tick(this.label) : this.label);
    // Pressed, the box changes the text, not the caret or the focus.
    box.addEventListener('mousedown', (event) => event.preventDefault());
    box.addEventListener('click', (event) => {
      event.preventDefault();
      toggleTaskAt(view, view.posAtDOM(box));
    });
    return box;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/** A `---` line, drawn as a rule across the page. */
export class RuleWidget extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const rule = document.createElement('span');
    rule.className = 'cm-md-rule';
    rule.setAttribute('role', 'separator');
    return rule;
  }

  override ignoreEvent(): boolean {
    return false;
  }
}

/**
 * An issue key (RB-142), drawn as a chip with the issue's title once it is
 * looked up. A press opens the issue; with Cmd or Ctrl held, in a new tab.
 * A key whose issue is gone reads struck through.
 */
export class IssueChipWidget extends WidgetType {
  constructor(readonly key: string) {
    super();
  }

  override eq(other: IssueChipWidget): boolean {
    return other.key === this.key;
  }

  toDOM(view: EditorView): HTMLElement {
    const chip = document.createElement('a');
    chip.className = 'cm-md-chip';
    chip.dataset.issueKey = this.key;
    const key = document.createElement('span');
    key.className = 'cm-md-chip-key';
    key.textContent = this.key;
    chip.append(key);
    const host = view.state.facet(editorHost);
    if (!host) return chip;
    chip.setAttribute('aria-label', host.words.openIssue(this.key, ''));
    chip.addEventListener('mousedown', (event) => event.preventDefault());
    chip.addEventListener('click', (event) => {
      event.preventDefault();
      host.openIssue(this.key, event.metaKey || event.ctrlKey);
    });
    // A chip no longer shown is only a loose element by then: filling it in is harmless.
    void host.lookupIssue(this.key).then((issue) => {
      showIssue(chip, this.key, issue, host);
      view.requestMeasure();
    });
    return chip;
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

function showIssue(chip: HTMLAnchorElement, key: string, issue: IssueFound, host: EditorHost) {
  if (!issue) {
    chip.classList.add('cm-md-chip-gone');
    chip.title = host.words.missingIssue(key);
    chip.removeAttribute('aria-label');
    return;
  }
  chip.href = host.issueHref(issue.id);
  chip.setAttribute('aria-label', host.words.openIssue(key, issue.title));
  const title = document.createElement('span');
  title.className = 'cm-md-chip-title';
  title.textContent = issue.title;
  chip.append(title);
}
