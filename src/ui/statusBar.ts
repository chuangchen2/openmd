import { t } from '../i18n';
import {
  SUPPORTED_ENCODINGS,
  type AppSettings,
  type DocumentStats,
  type EncodingInfo,
} from '../bridge';
import { svgIcon } from './icons';

export interface StatusBarCallbacks {
  onToggleSidebar: () => void;
  onToggleSourceMode: () => void;
  onToggleFocus: () => void;
  onToggleTypewriter: () => void;
  onToggleLineEnding: () => void;
  onSelectEncoding: (encodingId: string) => void;
  onZoomReset: () => void;
}

export class StatusBar {
  public el: HTMLElement;
  private statsPopover: HTMLElement;
  private encodingPopover: HTMLElement;
  private cb: StatusBarCallbacks;
  private stats: DocumentStats | null = null;
  private encodings: EncodingInfo[] = SUPPORTED_ENCODINGS;
  private currentEncoding = 'utf-8';
  private hasFilePath = false;

  constructor(cb: StatusBarCallbacks) {
    this.cb = cb;
    this.el = document.createElement('footer');
    this.el.className = 'statusbar';

    this.statsPopover = document.createElement('div');
    this.statsPopover.className = 'stats-popover';
    document.body.appendChild(this.statsPopover);

    this.encodingPopover = document.createElement('div');
    this.encodingPopover.className = 'encoding-popover';
    document.body.appendChild(this.encodingPopover);

    document.addEventListener('mousedown', (e) => {
      const target = e.target as Node;
      if (
        this.statsPopover.classList.contains('visible') &&
        !this.statsPopover.contains(target) &&
        !this.el.contains(target)
      ) {
        this.statsPopover.classList.remove('visible');
      }
      if (
        this.encodingPopover.classList.contains('visible') &&
        !this.encodingPopover.contains(target) &&
        !this.el.contains(target)
      ) {
        this.encodingPopover.classList.remove('visible');
      }
    });
  }

  public setEncodings(list: EncodingInfo[]) {
    if (list.length > 0) this.encodings = list;
  }

  private getEncodingLabel(id: string): string {
    const found = this.encodings.find((e) => e.id === id);
    return found ? found.label : id.toUpperCase();
  }

  public update(
    settings: AppSettings,
    stats: DocumentStats,
    lineEnding: 'lf' | 'crlf',
    encoding: string,
    hasFilePath: boolean,
    dirty: boolean
  ) {
    this.stats = stats;
    this.currentEncoding = encoding || 'utf-8';
    this.hasFilePath = hasFilePath;
    this.el.classList.toggle('hidden', !settings.show_status_bar);

    this.el.innerHTML = '';

    const left = document.createElement('div');
    left.className = 'status-group';

    const sideBtn = this.makeBtnHtml(
      svgIcon('panelLeft', 14),
      `${t('view.sidebar')} (Ctrl+Shift+L)`,
      settings.sidebar_visible,
      this.cb.onToggleSidebar
    );
    // Keep Source Mode button compact (no width shift when toggling!)
    const srcBtn = this.makeBtnHtml(
      svgIcon('code2', 14),
      `${settings.source_mode ? t('status.wysiwygMode') : t('status.sourceMode')} (Ctrl+/)`,
      settings.source_mode,
      this.cb.onToggleSourceMode
    );
    const focusBtn = this.makeBtnHtml(
      `${svgIcon('focus', 13)}<span>${t('status.focus')}</span>`,
      `${t('view.focusMode')} (F8)`,
      settings.focus_mode,
      this.cb.onToggleFocus
    );
    const twBtn = this.makeBtnHtml(
      `${svgIcon('typewriter', 13)}<span>${t('status.typewriter')}</span>`,
      `${t('view.typewriterMode')} (F9)`,
      settings.typewriter_mode,
      this.cb.onToggleTypewriter
    );

    const sepL1 = document.createElement('span');
    sepL1.className = 'status-sep';
    const sepL2 = document.createElement('span');
    sepL2.className = 'status-sep';

    const saveState = document.createElement('span');
    saveState.className = `status-save-pill${dirty ? ' dirty' : ''}`;
    saveState.textContent = dirty ? t('status.unsaved') : t('status.saved');

    left.append(sideBtn, srcBtn, sepL1, focusBtn, twBtn, sepL2, saveState);

    const right = document.createElement('div');
    right.className = 'status-group';

    const zoomBtn = this.makeBtn(
      `${Math.round(settings.zoom_level * 100)}%`,
      `${t('view.zoomReset')} (Ctrl+Wheel)`,
      false,
      this.cb.onZoomReset
    );
    const eolBtn = this.makeBtn(
      lineEnding.toUpperCase(),
      t('status.toggleEol'),
      false,
      this.cb.onToggleLineEnding
    );
    const encBtn = this.makeBtn(
      this.getEncodingLabel(this.currentEncoding),
      t('status.encodingTooltip'),
      false,
      () => {
        this.statsPopover.classList.remove('visible');
        this.renderEncodingPopover();
        this.encodingPopover.classList.toggle('visible');
      }
    );
    encBtn.classList.add('status-encoding-btn');

    let wcText = `${stats.words} ${t('status.words')}`;
    if (settings.word_count_unit === 'chars') {
      wcText = `${stats.chars_with_spaces} ${t('status.chars')}`;
    } else if (settings.word_count_unit === 'lines') {
      wcText = `${stats.lines} ${t('status.lines')}`;
    } else if (settings.word_count_unit === 'reading_time') {
      wcText = `${stats.reading_time_minutes}m ${stats.reading_time_seconds}s`;
    }

    const wcBtn = this.makeBtn(wcText, t('status.statsTitle'), false, () => {
      this.encodingPopover.classList.remove('visible');
      this.renderStatsPopover();
      this.statsPopover.classList.toggle('visible');
    });
    wcBtn.classList.add('status-wc-btn');

    const sepR = document.createElement('span');
    sepR.className = 'status-sep';

    right.append(zoomBtn, eolBtn, encBtn, sepR, wcBtn);
    this.el.append(left, right);

    if (this.statsPopover.classList.contains('visible')) {
      this.renderStatsPopover();
    }
    if (this.encodingPopover.classList.contains('visible')) {
      this.renderEncodingPopover();
    }
  }

  private renderEncodingPopover() {
    this.encodingPopover.innerHTML = '';

    const title = document.createElement('div');
    title.className = 'encoding-popover-title';
    title.textContent = this.hasFilePath
      ? t('status.reopenEncodingTitle')
      : t('status.setEncodingTitle');
    this.encodingPopover.appendChild(title);

    for (const enc of this.encodings) {
      const btn = document.createElement('button');
      const isActive = enc.id === this.currentEncoding;
      btn.className = `encoding-option${isActive ? ' active' : ''}`;
      btn.innerHTML = `<span class="menu-check">${isActive ? svgIcon('check', 13) : ''}</span><span>${enc.label}</span>`;
      btn.onclick = () => {
        this.encodingPopover.classList.remove('visible');
        this.cb.onSelectEncoding(enc.id);
      };
      this.encodingPopover.appendChild(btn);
    }
  }

  private renderStatsPopover() {
    if (!this.stats) return;
    const s = this.stats;
    const rt =
      s.reading_time_minutes > 0
        ? `${s.reading_time_minutes} ${t('status.min')} ${s.reading_time_seconds} ${t('status.sec')}`
        : `${s.reading_time_seconds} ${t('status.sec')}`;

    this.statsPopover.innerHTML = `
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

  private makeBtnHtml(html: string, title: string, active: boolean, onClick: () => void) {
    const b = document.createElement('button');
    b.className = `status-btn${active ? ' active' : ''}`;
    b.innerHTML = html;
    b.title = title;
    b.onclick = onClick;
    return b;
  }
}
