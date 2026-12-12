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
  private caseSensitive = false;
  private wholeWord = false;
  private useRegex = false;
  private cb: FindReplaceCallbacks;

  constructor(cb: FindReplaceCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'find-bar';

    const row1 = document.createElement('div');
    row1.className = 'find-row';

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

    this.countEl = document.createElement('span');
    this.countEl.className = 'find-count';
    this.countEl.textContent = '0/0';

    this.prevBtn = document.createElement('button');
    this.prevBtn.className = 'icon-btn find-icon-btn';
    this.prevBtn.innerHTML = svgIcon('chevronUp', 14);
    this.prevBtn.title = t('find.prev');
    this.prevBtn.onclick = () => this.updateCount(this.cb.onNext(-1));

    this.nextBtn = document.createElement('button');
    this.nextBtn.className = 'icon-btn find-icon-btn';
    this.nextBtn.innerHTML = svgIcon('chevronDown', 14);
    this.nextBtn.title = t('find.next');
    this.nextBtn.onclick = () => this.updateCount(this.cb.onNext(1));

    this.closeBtn = document.createElement('button');
    this.closeBtn.className = 'icon-btn find-icon-btn find-close-btn';
    this.closeBtn.innerHTML = svgIcon('x', 14);
    this.closeBtn.title = t('find.close');
    this.closeBtn.onclick = () => this.hide();

    row1.append(
      this.findInput,
      this.btnCase,
      this.btnWord,
      this.btnRegex,
      this.countEl,
      this.prevBtn,
      this.nextBtn,
      this.closeBtn
    );

    this.replaceRow = document.createElement('div');
    this.replaceRow.className = 'find-row';

    this.replaceInput = document.createElement('input');
    this.replaceInput.className = 'find-input';
    this.replaceInput.placeholder = t('replace.placeholder');

    this.repBtn = document.createElement('button');
    this.repBtn.className = 'secondary-btn find-action-btn';
    this.repBtn.textContent = t('find.replace');
    this.repBtn.onclick = () => this.updateCount(this.cb.onReplace(this.replaceInput.value));

    this.repAllBtn = document.createElement('button');
    this.repAllBtn.className = 'secondary-btn find-action-btn';
    this.repAllBtn.textContent = t('find.replaceAll');
    this.repAllBtn.onclick = () => {
      this.cb.onReplaceAll(this.replaceInput.value);
      this.triggerQuery();
    };

    this.replaceRow.append(this.replaceInput, this.repBtn, this.repAllBtn);
    this.el.append(row1, this.replaceRow);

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
      if (e.key === 'Escape') this.hide();
    });
  }

  public refreshLabels() {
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
    this.replaceRow.style.display = withReplace ? 'flex' : 'none';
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
