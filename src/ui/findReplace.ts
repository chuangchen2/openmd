import { t } from '../i18n';
import { svgIcon } from './icons';

export interface FindReplaceCallbacks {
  onQuery: (q: string, cs: boolean, ww: boolean, rx: boolean) => { total: number; current: number };
  onNext: (delta: number) => { total: number; current: number };
  onReplace: (replacement: string) => { total: number; current: number };
  onReplaceAll: (replacement: string) => number;
  onClose: () => void;
}

export class FindReplaceBar {
  public el: HTMLElement;
  private toggleReplaceBtn: HTMLButtonElement;
  private findInput: HTMLInputElement;
  private replaceInput: HTMLInputElement;
  private replaceRow: HTMLElement;
  private countEl: HTMLElement;
  private btnCase: HTMLButtonElement;
  private btnWord: HTMLButtonElement;
  private btnRegex: HTMLButtonElement;
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private repBtn: HTMLButtonElement;
  private repAllBtn: HTMLButtonElement;
  private replaceExpanded = false;
  private caseSensitive = false;
  private wholeWord = false;
  private useRegex = false;
  private cb: FindReplaceCallbacks;

  constructor(cb: FindReplaceCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'find-bar';

    this.toggleReplaceBtn = document.createElement('button');
    this.toggleReplaceBtn.type = 'button';
    this.toggleReplaceBtn.className = 'icon-btn find-toggle-replace';
    this.toggleReplaceBtn.innerHTML = svgIcon('chevronRight', 13);
    this.toggleReplaceBtn.title = t('find.toggleReplace');
    this.toggleReplaceBtn.onclick = () => this.setReplaceExpanded(!this.replaceExpanded);

    const rowsWrap = document.createElement('div');
    rowsWrap.className = 'find-rows-wrap';

    const row1 = document.createElement('div');
    row1.className = 'find-row';

    const inputWrap = document.createElement('div');
    inputWrap.className = 'find-input-wrap';

    this.findInput = document.createElement('input');
    this.findInput.className = 'find-input';
    this.findInput.placeholder = t('find.placeholder');

    this.btnCase = this.makeFlag('Aa', t('find.case'), (active) => {
      this.caseSensitive = active;
      this.triggerQuery();
    });
    this.btnWord = this.makeFlag('W', t('find.word'), (active) => {
      this.wholeWord = active;
      this.triggerQuery();
    });
    this.btnRegex = this.makeFlag('.*', t('find.regex'), (active) => {
      this.useRegex = active;
      this.triggerQuery();
    });

    const flagWrap = document.createElement('div');
    flagWrap.className = 'find-flags-inline';
    flagWrap.append(this.btnCase, this.btnWord, this.btnRegex);
    inputWrap.append(this.findInput, flagWrap);

    const navWrap = document.createElement('div');
    navWrap.className = 'find-controls-group';

    this.countEl = document.createElement('span');
    this.countEl.className = 'find-count';
    this.countEl.textContent = '0/0';

    this.prevBtn = document.createElement('button');
    this.prevBtn.type = 'button';
    this.prevBtn.className = 'icon-btn find-icon-btn';
    this.prevBtn.innerHTML = svgIcon('chevronUp', 14);
    this.prevBtn.title = t('find.prev');
    this.prevBtn.onclick = () => this.updateCount(this.cb.onNext(-1));

    this.nextBtn = document.createElement('button');
    this.nextBtn.type = 'button';
    this.nextBtn.className = 'icon-btn find-icon-btn';
    this.nextBtn.innerHTML = svgIcon('chevronDown', 14);
    this.nextBtn.title = t('find.next');
    this.nextBtn.onclick = () => this.updateCount(this.cb.onNext(1));

    const sep = document.createElement('span');
    sep.className = 'find-sep';

    this.closeBtn = document.createElement('button');
    this.closeBtn.type = 'button';
    this.closeBtn.className = 'icon-btn find-icon-btn find-close-btn';
    this.closeBtn.innerHTML = svgIcon('x', 14);
    this.closeBtn.title = t('find.close');
    this.closeBtn.onclick = () => this.hide();

    navWrap.append(this.countEl, this.prevBtn, this.nextBtn, sep, this.closeBtn);
    row1.append(inputWrap, navWrap);

    this.replaceRow = document.createElement('div');
    this.replaceRow.className = 'find-row find-replace-row';

    const repInputWrap = document.createElement('div');
    repInputWrap.className = 'find-input-wrap';

    this.replaceInput = document.createElement('input');
    this.replaceInput.className = 'find-input';
    this.replaceInput.placeholder = t('replace.placeholder');
    repInputWrap.appendChild(this.replaceInput);

    const repActions = document.createElement('div');
    repActions.className = 'find-controls-group';

    this.repBtn = document.createElement('button');
    this.repBtn.type = 'button';
    this.repBtn.className = 'secondary-btn find-action-btn';
    this.repBtn.textContent = t('find.replace');
    this.repBtn.onclick = () => this.updateCount(this.cb.onReplace(this.replaceInput.value));

    this.repAllBtn = document.createElement('button');
    this.repAllBtn.type = 'button';
    this.repAllBtn.className = 'secondary-btn find-action-btn';
    this.repAllBtn.textContent = t('find.replaceAll');
    this.repAllBtn.onclick = () => {
      this.cb.onReplaceAll(this.replaceInput.value);
      this.triggerQuery();
    };

    repActions.append(this.repBtn, this.repAllBtn);
    this.replaceRow.append(repInputWrap, repActions);

    rowsWrap.append(row1, this.replaceRow);
    this.el.append(this.toggleReplaceBtn, rowsWrap);

    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.hide();
      }
    });
    this.findInput.addEventListener('input', () => this.triggerQuery());
    this.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.updateCount(this.cb.onNext(e.shiftKey ? -1 : 1));
      } else if (e.key === 'Escape') {
        this.hide();
      }
    });
    this.replaceInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.updateCount(this.cb.onReplace(this.replaceInput.value));
      } else if (e.key === 'Escape') {
        this.hide();
      }
    });
  }

  private setReplaceExpanded(expanded: boolean) {
    this.replaceExpanded = expanded;
    this.replaceRow.style.display = expanded ? 'grid' : 'none';
    this.toggleReplaceBtn.innerHTML = svgIcon(expanded ? 'chevronDown' : 'chevronRight', 13);
    this.toggleReplaceBtn.classList.toggle('active', expanded);
  }

  public refreshLabels() {
    this.toggleReplaceBtn.title = t('find.toggleReplace');
    this.findInput.placeholder = t('find.placeholder');
    this.replaceInput.placeholder = t('replace.placeholder');
    this.btnCase.title = t('find.case');
    this.btnWord.title = t('find.word');
    this.btnRegex.title = t('find.regex');
    this.prevBtn.title = t('find.prev');
    this.nextBtn.title = t('find.next');
    this.closeBtn.title = t('find.close');
    this.repBtn.textContent = t('find.replace');
    this.repAllBtn.textContent = t('find.replaceAll');
  }

  private makeFlag(label: string, title: string, onToggle: (active: boolean) => void) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'flag-btn find-flag-btn';
    btn.textContent = label;
    btn.title = title;
    btn.onclick = () => {
      btn.classList.toggle('active');
      onToggle(btn.classList.contains('active'));
    };
    return btn;
  }

  private triggerQuery() {
    const res = this.cb.onQuery(
      this.findInput.value,
      this.caseSensitive,
      this.wholeWord,
      this.useRegex
    );
    this.updateCount(res);
  }

  private updateCount(res: { total: number; current: number }) {
    this.countEl.textContent = res.total === 0 ? '0/0' : `${res.current}/${res.total}`;
  }

  public show(withReplace: boolean) {
    this.setReplaceExpanded(withReplace);
    this.el.classList.add('visible');
    this.findInput.focus();
    this.findInput.select();
    if (this.findInput.value) this.triggerQuery();
  }

  public hide() {
    this.el.classList.remove('visible');
    this.cb.onClose();
  }
}
