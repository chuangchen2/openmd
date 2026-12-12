import { setLang, t } from '../i18n';
import { bridge, isTauri, type AppSettings, type ImageInsertAction, type ThemeInfo } from '../bridge';
import { openModal, showToast } from './dialogs';
import { svgIcon, type IconName } from './icons';

type PrefTab = 'general' | 'editor' | 'image' | 'markdown' | 'appearance' | 'export';

const THEME_SWATCHES: Record<string, { bg: string; side: string; text: string; accent: string }> = {
  github: { bg: '#ffffff', side: '#f6f8fa', text: '#24292f', accent: '#0969da' },
  night: { bg: '#232730', side: '#1b1f27', text: '#d6dce6', accent: '#61afef' },
  newsprint: { bg: '#f4f1ea', side: '#e8e3d9', text: '#241b15', accent: '#0b5a8a' },
  pixyll: { bg: '#ffffff', side: '#f5f7fa', text: '#333840', accent: '#0070d8' },
  whitey: { bg: '#fcfbf8', side: '#f3f0e9', text: '#383530', accent: '#3d7ab8' },
  gothic: { bg: '#fcfdfe', side: '#edf2f6', text: '#293038', accent: '#0e7490' },
};

export function showPreferencesModal(
  settings: AppSettings,
  themes: ThemeInfo[],
  onApply: (next: AppSettings) => void
) {
  const draft: AppSettings = { ...settings };
  let activeTab: PrefTab = 'general';

  const layout = document.createElement('div');
  layout.className = 'prefs-layout';

  const navWrap = document.createElement('div');
  navWrap.className = 'prefs-nav';

  const navList = document.createElement('div');
  navList.className = 'prefs-nav-list';

  const navFooter = document.createElement('div');
  navFooter.className = 'prefs-nav-hint';

  navWrap.append(navList, navFooter);

  const content = document.createElement('div');
  content.className = 'prefs-content';

  layout.append(navWrap, content);

  // Auto-saving Preferences modal: no redundant footer Close button
  openModal(t('pref.title'), layout, undefined, 'prefs-modal');
  const modalCard = layout.closest('.modal-card');
  const modalTitleEl = modalCard?.querySelector('.modal-header span') as HTMLElement | null;

  layout.parentElement!.style.padding = '0';
  layout.parentElement!.style.display = 'flex';
  layout.parentElement!.style.overflow = 'hidden';

  const renderNav = () => {
    const tabs: Array<[PrefTab, IconName, string]> = [
      ['general', 'sliders', t('pref.tab.general')],
      ['editor', 'pencil', t('pref.tab.editor')],
      ['image', 'image', t('pref.tab.image')],
      ['markdown', 'hash', t('pref.tab.markdown')],
      ['appearance', 'palette', t('pref.tab.appearance')],
      ['export', 'download', t('pref.tab.export')],
    ];
    navList.innerHTML = '';
    tabs.forEach(([id, icon, label]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `prefs-nav-item${activeTab === id ? ' active' : ''}`;
      b.innerHTML = `${svgIcon(icon, 15)}<span>${label}</span>`;
      b.onclick = () => {
        activeTab = id;
        renderNav();
        renderTab();
      };
      navList.appendChild(b);
    });
    navFooter.textContent = t('pref.autoSaveHint');
  };

  const refreshModalLanguage = () => {
    if (modalTitleEl) modalTitleEl.textContent = t('pref.title');
    renderNav();
    renderTab();
  };

  const makeSection = (parent: HTMLElement, title: string): HTMLElement => {
    const sec = document.createElement('div');
    sec.className = 'pref-group';
    const h = document.createElement('div');
    h.className = 'pref-section-title';
    h.textContent = title;
    const card = document.createElement('div');
    card.className = 'pref-card';
    sec.append(h, card);
    parent.appendChild(sec);
    return card;
  };

  const makeLabelBlock = (label: string, desc?: string): HTMLElement => {
    const left = document.createElement('div');
    left.className = 'pref-label-block';
    const titleEl = document.createElement('span');
    titleEl.className = 'pref-label';
    titleEl.textContent = label;
    left.appendChild(titleEl);
    if (desc) {
      const d = document.createElement('span');
      d.className = 'pref-desc';
      d.textContent = desc;
      left.appendChild(d);
    }
    return left;
  };

  const addToggle = (
    card: HTMLElement,
    label: string,
    checked: boolean,
    onChange: (v: boolean) => void,
    desc?: string
  ) => {
    const row = document.createElement('label');
    row.className = 'pref-row pref-row-toggle';
    const sw = document.createElement('span');
    sw.className = 'pref-switch';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    const track = document.createElement('span');
    track.className = 'pref-switch-track';
    sw.append(input, track);

    input.onchange = () => {
      onChange(input.checked);
      onApply({ ...draft });
    };
    row.append(makeLabelBlock(label, desc), sw);
    card.appendChild(row);
  };

  const addSelect = (
    card: HTMLElement,
    label: string,
    value: string,
    options: Array<[string, string]>,
    onChange: (v: string) => void,
    desc?: string
  ) => {
    const row = document.createElement('div');
    row.className = 'pref-row';
    const wrap = document.createElement('div');
    wrap.className = 'pref-select-wrap';
    const sel = document.createElement('select');
    sel.className = 'pref-select';
    options.forEach(([val, text]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = text;
      if (val === value) opt.selected = true;
      sel.appendChild(opt);
    });
    const caret = document.createElement('span');
    caret.className = 'pref-select-caret';
    caret.innerHTML = svgIcon('chevronDown', 13);

    sel.onchange = () => {
      onChange(sel.value);
      onApply({ ...draft });
    };
    wrap.append(sel, caret);
    row.append(makeLabelBlock(label, desc), wrap);
    card.appendChild(row);
  };

  const addSlider = (
    card: HTMLElement,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    unit: string,
    onChange: (v: number) => void,
    desc?: string
  ) => {
    const row = document.createElement('div');
    row.className = 'pref-row';

    const ctrl = document.createElement('div');
    ctrl.className = 'pref-slider-wrap';

    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'pref-slider';
    range.min = String(min);
    range.max = String(max);
    range.step = String(step);
    range.value = String(value);

    const badge = document.createElement('span');
    badge.className = 'pref-value-badge';
    const formatVal = (v: number) => (step < 1 ? `${v.toFixed(1)}${unit}` : `${Math.round(v)}${unit}`);
    badge.textContent = formatVal(value);

    range.oninput = () => {
      const num = parseFloat(range.value);
      badge.textContent = formatVal(num);
      onChange(num);
      onApply({ ...draft });
    };

    ctrl.append(range, badge);
    row.append(makeLabelBlock(label, desc), ctrl);
    card.appendChild(row);
  };

  const addText = (
    card: HTMLElement,
    label: string,
    value: string,
    placeholder: string,
    onChange: (v: string) => void,
    opts?: { desc?: string; wide?: boolean; browseBtn?: () => void }
  ) => {
    const row = document.createElement('div');
    row.className = 'pref-row';
    const right = document.createElement('div');
    right.className = 'pref-input-group';

    const input = document.createElement('input');
    input.type = 'text';
    input.className = `pref-text-input${opts?.wide ? ' wide' : ''}`;
    input.value = value;
    input.placeholder = placeholder;
    input.onchange = () => {
      onChange(input.value);
      onApply({ ...draft });
    };
    right.appendChild(input);

    if (opts?.browseBtn) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'secondary-btn pref-inline-btn';
      b.textContent = t('pref.browse');
      b.onclick = opts.browseBtn;
      right.appendChild(b);
    }

    row.append(makeLabelBlock(label, opts?.desc), right);
    card.appendChild(row);
    return input;
  };

  const renderTab = () => {
    content.innerHTML = '';

    if (activeTab === 'general') {
      const card = makeSection(content, t('pref.sec.general'));
      addSelect(
        card,
        t('pref.language'),
        draft.language,
        [
          ['zh-CN', '简体中文'],
          ['en', 'English'],
        ],
        (v) => {
          draft.language = v;
          setLang(v);
          refreshModalLanguage();
        },
        t('pref.languageDesc')
      );
      addToggle(card, t('pref.autoSave'), draft.auto_save, (v) => (draft.auto_save = v), t('pref.autoSaveDesc'));
      addSlider(
        card,
        t('pref.autoSaveInterval'),
        draft.auto_save_interval_secs,
        5,
        180,
        5,
        's',
        (v) => (draft.auto_save_interval_secs = v)
      );
      addSelect(
        card,
        t('pref.defaultEol'),
        draft.default_line_ending,
        [
          ['lf', 'LF (\\n)'],
          ['crlf', 'CRLF (\\r\\n)'],
        ],
        (v) => (draft.default_line_ending = v as 'lf' | 'crlf'),
        t('pref.defaultEolDesc')
      );
    } else if (activeTab === 'editor') {
      const card = makeSection(content, t('pref.sec.editor'));
      addSlider(card, t('pref.indentSize'), draft.indent_size, 2, 8, 2, ' sp', (v) => (draft.indent_size = v));
      addToggle(
        card,
        t('pref.smartPunctuation'),
        draft.smart_punctuation,
        (v) => (draft.smart_punctuation = v),
        t('pref.smartPunctuationDesc')
      );
      addToggle(
        card,
        t('pref.autoPairBrackets'),
        draft.auto_pair_brackets,
        (v) => (draft.auto_pair_brackets = v),
        t('pref.autoPairBracketsDesc')
      );
      addToggle(
        card,
        t('pref.autoPairMarkdown'),
        draft.auto_pair_markdown,
        (v) => (draft.auto_pair_markdown = v),
        t('pref.autoPairMarkdownDesc')
      );
      addToggle(card, t('pref.showLineNumbers'), draft.show_line_numbers_in_code, (v) => (draft.show_line_numbers_in_code = v));
      addToggle(card, t('pref.focusMode'), draft.focus_mode, (v) => (draft.focus_mode = v), t('pref.focusModeDesc'));
      addToggle(card, t('pref.typewriterMode'), draft.typewriter_mode, (v) => (draft.typewriter_mode = v), t('pref.typewriterModeDesc'));
    } else if (activeTab === 'image') {
      const card = makeSection(content, t('pref.sec.image'));
      addSelect(
        card,
        t('pref.imageAction'),
        draft.image_action,
        [
          ['copy_to_filename_assets', t('pref.imageAction.filenameAssets')],
          ['copy_to_assets_folder', t('pref.imageAction.assets')],
          ['copy_to_custom_folder', t('pref.imageAction.custom')],
          ['keep_original', t('pref.imageAction.keep')],
        ],
        (v) => {
          draft.image_action = v as ImageInsertAction;
          renderTab();
        }
      );
      // Only show custom image folder input when "Copy to Custom Folder" is active
      if (draft.image_action === 'copy_to_custom_folder') {
        addText(
          card,
          t('pref.imageCustomFolder'),
          draft.image_custom_folder,
          t('pref.imageCustomPlaceholder'),
          (v) => (draft.image_custom_folder = v),
          { wide: true }
        );
      }
      addToggle(card, t('pref.imagePreferRelative'), draft.image_prefer_relative, (v) => (draft.image_prefer_relative = v));
      addToggle(card, t('pref.imageApplyLocal'), draft.image_apply_to_local, (v) => (draft.image_apply_to_local = v));
    } else if (activeTab === 'markdown') {
      const card = makeSection(content, t('pref.sec.markdown'));
      addToggle(card, t('pref.enableInlineMath'), draft.enable_inline_math, (v) => (draft.enable_inline_math = v));
      addToggle(card, t('pref.enableSubscript'), draft.enable_subscript, (v) => (draft.enable_subscript = v));
      addToggle(card, t('pref.enableSuperscript'), draft.enable_superscript, (v) => (draft.enable_superscript = v));
      addToggle(card, t('pref.enableHighlight'), draft.enable_highlight, (v) => (draft.enable_highlight = v));
      addToggle(card, t('pref.enableDiagrams'), draft.enable_diagrams, (v) => (draft.enable_diagrams = v));
      addToggle(card, t('pref.enableEmoji'), draft.enable_emoji, (v) => (draft.enable_emoji = v));
      addToggle(card, t('pref.headingAutoNumber'), draft.heading_auto_number, (v) => (draft.heading_auto_number = v));
    } else if (activeTab === 'appearance') {
      // Visual Theme Swatch Grid
      const themeSec = document.createElement('div');
      themeSec.className = 'pref-group';
      const themeHeader = document.createElement('div');
      themeHeader.className = 'pref-section-header-row';
      const thTitle = document.createElement('div');
      thTitle.className = 'pref-section-title';
      thTitle.textContent = t('pref.theme');
      const openDirBtn = document.createElement('button');
      openDirBtn.type = 'button';
      openDirBtn.className = 'pref-link-btn';
      openDirBtn.innerHTML = `${svgIcon('folderOpen', 12)}<span>${t('themes.openFolder')}</span>`;
      openDirBtn.onclick = () => bridge.openThemesFolder();
      themeHeader.append(thTitle, openDirBtn);

      const grid = document.createElement('div');
      grid.className = 'theme-swatch-grid';
      themes.forEach((th) => {
        const sw = THEME_SWATCHES[th.id] || {
          bg: th.is_dark ? '#1f232a' : '#ffffff',
          side: th.is_dark ? '#181b21' : '#f4f5f7',
          text: th.is_dark ? '#d6dce6' : '#24292f',
          accent: th.is_dark ? '#61afef' : '#0969da',
        };
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `theme-swatch-card${draft.theme === th.id ? ' active' : ''}`;
        btn.innerHTML = `
          <div class="theme-swatch-preview" style="background:${sw.bg}">
            <div class="theme-swatch-side" style="background:${sw.side}"></div>
            <div class="theme-swatch-lines">
              <span class="swatch-h1" style="background:${sw.accent}"></span>
              <span class="swatch-line" style="background:${sw.text}"></span>
              <span class="swatch-line short" style="background:${sw.text}"></span>
            </div>
          </div>
          <div class="theme-swatch-name">${th.name}</div>
        `;
        btn.onclick = () => {
          draft.theme = th.id;
          onApply({ ...draft });
          renderTab();
        };
        grid.appendChild(btn);
      });
      themeSec.append(themeHeader, grid);
      content.appendChild(themeSec);

      const typoCard = makeSection(content, t('pref.sec.typography'));
      addSlider(typoCard, t('pref.fontSize'), draft.font_size, 12, 26, 1, 'px', (v) => (draft.font_size = v));
      addSlider(typoCard, t('pref.lineHeight'), draft.line_height, 1.2, 2.3, 0.1, '', (v) => (draft.line_height = v));
      addSlider(typoCard, t('pref.maxWidth'), draft.max_width, 600, 1280, 20, 'px', (v) => (draft.max_width = v));

      const uiCard = makeSection(content, t('pref.sec.fontsAndUi'));
      addText(uiCard, t('pref.bodyFont'), draft.font_family, t('pref.bodyFontPlaceholder'), (v) => (draft.font_family = v), { wide: true });
      addText(uiCard, t('pref.codeFont'), draft.code_font_family, 'JetBrains Mono, Consolas', (v) => (draft.code_font_family = v), { wide: true });
      addToggle(uiCard, t('pref.showStatusBar'), draft.show_status_bar, (v) => (draft.show_status_bar = v));
      addSelect(
        uiCard,
        t('pref.wordCountUnit'),
        draft.word_count_unit,
        [
          ['words', t('pref.wc.words')],
          ['chars', t('pref.wc.chars')],
          ['lines', t('pref.wc.lines')],
          ['reading_time', t('pref.wc.readingTime')],
        ],
        (v) => (draft.word_count_unit = v as AppSettings['word_count_unit'])
      );
    } else if (activeTab === 'export') {
      const card = makeSection(content, t('pref.sec.export'));
      const info = document.createElement('div');
      info.className = 'pref-export-info';
      info.textContent = t('pref.exportDesc');
      card.appendChild(info);

      let pathInput!: HTMLInputElement;
      pathInput = addText(
        card,
        t('pref.pandocPath'),
        draft.pandoc_path,
        t('pref.pandocPlaceholder'),
        (v) => (draft.pandoc_path = v),
        {
          wide: true,
          browseBtn: async () => {
            if (!isTauri()) {
              showToast('Desktop mode required to browse local executable');
              return;
            }
            const picked = await bridge.openFileDialog();
            if (picked) {
              draft.pandoc_path = picked;
              pathInput.value = picked;
              onApply({ ...draft });
            }
          },
        }
      );

      const actionRow = document.createElement('div');
      actionRow.className = 'pref-row';
      const spacer = document.createElement('span');
      spacer.className = 'pref-desc';
      spacer.textContent = 'Pandoc CLI';
      const detectBtn = document.createElement('button');
      detectBtn.type = 'button';
      detectBtn.className = 'secondary-btn pref-inline-btn';
      detectBtn.textContent = t('pref.detectPandoc');
      detectBtn.onclick = async () => {
        const found = await bridge.detectPandoc(draft.pandoc_path);
        showToast(found ? t('pref.pandocFound', { path: found }) : t('pref.pandocNotFound'));
      };
      actionRow.append(spacer, detectBtn);
      card.appendChild(actionRow);
    }
  };

  renderNav();
  renderTab();
}
