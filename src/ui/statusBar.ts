import { t } from '../i18n';
import type { AppSettings, DocumentStats } from '../bridge';

export interface StatusBarCallbacks {
  onToggleSidebar: () => void;
  onToggleSourceMode: () => void;
  onToggleFocus: () => void;
  onToggleTypewriter: () => void;
  onToggleLineEnding: () => void;
  onZoomReset: () => void;
}

export class StatusBar {
  public el: HTMLElement;
  private popover: HTMLElement;
  private cb: StatusBarCallbacks;
  private stats: DocumentStats | null = null;
  private lineEnding: 'lf' | 'crlf' = 'lf';
  private dirty = false;

  constructor(cb: StatusBarCallbacks) {
    this.cb = cb;
    this.el = document.createElement('footer');
    this.el.className = 'statusbar';

    this.popover = document.createElement('div');
    this.popover.className = 'stats-popover';
    document.body.appendChild(this.popover);

    document.addEventListener('mousedown', (e) => {
      if (
        this.popover.classList.contains('visible') &&
        !this.popover.contains(e.target as Node) &&
        !this.el.contains(e.target as Node)
      ) {
        this.popover.classList.remove('visible');
      }
    });
  }

  public update(settings: AppSettings, stats: DocumentStats, lineEnding: 'lf' | 'crlf', dirty: boolean) {
    this.stats = stats;
    this.lineEnding = lineEnding;
    this.dirty = dirty;
    this.el.classList.toggle('hidden', !settings.show_status_bar);

    this.el.innerHTML = '';

    const left = document.createElement('div');
    left.className = 'status-group';

    const sideBtn = this.makeBtn(settings.sidebar_visible ? '◧' : '▭', t('view.sidebar'), settings.sidebar_visible, this.cb.onToggleSidebar);
    const srcBtn = this.makeBtn(
      settings.source_mode ? `</> ${t('status.sourceMode')}` : '</>',
      `${t('view.sourceMode')} (Ctrl+/)`,
      settings.source_mode,
      this.cb.onToggleSourceMode
    );
    const focusBtn = this.makeBtn(t('status.focus'), 'F8', settings.focus_mode, this.cb.onToggleFocus);
    const twBtn = this.makeBtn(t('status.typewriter'), 'F9', settings.typewriter_mode, this.cb.onToggleTypewriter);
    const saveState = document.createElement('span');
    saveState.style.marginLeft = '4px';
    saveState.style.fontSize = '11.5px';
    saveState.textContent = dirty ? `● ${t('status.unsaved')}` : t('status.saved');

    left.append(sideBtn, srcBtn, focusBtn, twBtn, saveState);

    const right = document.createElement('div');
    right.className = 'status-group';

    const zoomBtn = this.makeBtn(`${Math.round(settings.zoom_level * 100)}%`, t('view.zoomReset'), false, this.cb.onZoomReset);
    const eolBtn = this.makeBtn(lineEnding.toUpperCase(), t('status.toggleEol'), false, this.cb.onToggleLineEnding);

    let wcText = `${stats.words} ${t('status.words')}`;
    if (settings.word_count_unit === 'chars') {
      wcText = `${stats.chars_with_spaces} ${t('status.chars')}`;
    } else if (settings.word_count_unit === 'lines') {
      wcText = `${stats.lines} ${t('status.lines')}`;
    } else if (settings.word_count_unit === 'reading_time') {
      wcText = `${stats.reading_time_minutes}m ${stats.reading_time_seconds}s`;
    }

    const wcBtn = this.makeBtn(wcText, t('status.statsTitle'), false, () => {
      this.renderPopover();
      this.popover.classList.toggle('visible');
    });

    right.append(zoomBtn, eolBtn, wcBtn);
    this.el.append(left, right);

    if (this.popover.classList.contains('visible')) {
      this.renderPopover();
    }
  }

  private renderPopover() {
    if (!this.stats) return;
    const s = this.stats;
    const rt =
      s.reading_time_minutes > 0
        ? `${s.reading_time_minutes} ${t('status.min')} ${s.reading_time_seconds} ${t('status.sec')}`
        : `${s.reading_time_seconds} ${t('status.sec')}`;

    this.popover.innerHTML = `
      <div class="stats-row"><span>${t('status.words')}</span><span class="stats-val">${s.words}</span></div>
      <div class="stats-row"><span>${t('status.cjkLatin')}</span><span class="stats-val">${s.cjk_chars} / ${s.non_cjk_words}</span></div>
      <div class="stats-row"><span>${t('status.chars')}</span><span class="stats-val">${s.chars_with_spaces}</span></div>
      <div class="stats-row"><span>${t('status.charsNoSpaces')}</span><span class="stats-val">${s.chars_without_spaces}</span></div>
      <div class="stats-row"><span>${t('status.lines')}</span><span class="stats-val">${s.lines}</span></div>
      <div class="stats-row"><span>${t('status.paragraphs')}</span><span class="stats-val">${s.paragraphs}</span></div>
      <div class="stats-row"><span>${t('status.readTime')}</span><span class="stats-val">${rt}</span></div>
      <div class="stats-row"><span>${t('status.structure')}</span><span class="stats-val">${s.headings_count} / ${s.code_blocks_count} / ${s.tables_count}</span></div>
    `;
  }

  private makeBtn(label: string, title: string, active: boolean, onClick: () => void) {
    const b = document.createElement('button');
    b.className = `status-btn${active ? ' active' : ''}`;
    b.textContent = label;
    b.title = title;
    b.onclick = onClick;
    return b;
  }
}
