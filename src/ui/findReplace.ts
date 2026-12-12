import { t } from '../i18n';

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

    const btnCase = this.makeFlag('Aa', t('find.case'), (active) => {
      this.caseSensitive = active;
      this.triggerQuery();
    });
    const btnWord = this.makeFlag('W', t('find.word'), (active) => {
      this.wholeWord = active;
      this.triggerQuery();
    });
    const btnRegex = this.makeFlag('.*', t('find.regex'), (active) => {
      this.useRegex = active;
      this.triggerQuery();
    });

    this.countEl = document.createElement('span');
    this.countEl.className = 'find-count';
    this.countEl.textContent = '0/0';

    const prevBtn = document.createElement('button');
    prevBtn.className = 'icon-btn';
    prevBtn.textContent = '▲';
    prevBtn.onclick = () => this.updateCount(this.cb.onNext(-1));

    const nextBtn = document.createElement('button');
    nextBtn.className = 'icon-btn';
    nextBtn.textContent = '▼';
    nextBtn.onclick = () => this.updateCount(this.cb.onNext(1));

    const closeBtn = document.createElement('button');
    closeBtn.className = 'icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.onclick = () => this.hide();

    row1.append(this.findInput, btnCase, btnWord, btnRegex, this.countEl, prevBtn, nextBtn, closeBtn);

    this.replaceRow = document.createElement('div');
    this.replaceRow.className = 'find-row';

    this.replaceInput = document.createElement('input');
    this.replaceInput.className = 'find-input';
    this.replaceInput.placeholder = t('replace.placeholder');

    const repBtn = document.createElement('button');
    repBtn.className = 'secondary-btn';
    repBtn.style.padding = '4px 9px';
    repBtn.style.fontSize = '12px';
    repBtn.textContent = t('find.replace');
    repBtn.onclick = () => this.updateCount(this.cb.onReplace(this.replaceInput.value));

    const repAllBtn = document.createElement('button');
    repAllBtn.className = 'secondary-btn';
    repAllBtn.style.padding = '4px 9px';
    repAllBtn.style.fontSize = '12px';
    repAllBtn.textContent = t('find.replaceAll');
    repAllBtn.onclick = () => {
      this.cb.onReplaceAll(this.replaceInput.value);
      this.triggerQuery();
    };

    this.replaceRow.append(this.replaceInput, repBtn, repAllBtn);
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

  private makeFlag(label: string, title: string, onToggle: (active: boolean) => void) {
    const btn = document.createElement('button');
    btn.className = 'flag-btn';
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
