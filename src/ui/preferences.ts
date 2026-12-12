import { setLang, t } from '../i18n';
import { bridge, type AppSettings, type ImageInsertAction, type ThemeInfo } from '../bridge';
import { openModal, showToast } from './dialogs';

type PrefTab = 'general' | 'editor' | 'image' | 'markdown' | 'appearance' | 'export';

export function showPreferencesModal(
  settings: AppSettings,
  themes: ThemeInfo[],
  onApply: (next: AppSettings) => void
) {
  const draft: AppSettings = { ...settings };
  let activeTab: PrefTab = 'general';

  const layout = document.createElement('div');
  layout.className = 'prefs-layout';

  const nav = document.createElement('div');
  nav.className = 'prefs-nav';

  const content = document.createElement('div');
  content.className = 'prefs-content';

  layout.append(nav, content);

  const closeBtn = document.createElement('button');
  closeBtn.className = 'primary-btn';
  closeBtn.textContent = t('pref.close');

  const close = openModal(t('pref.title'), layout, [closeBtn], 'prefs-modal');
  const modalCard = layout.closest('.modal-card');
  const modalTitleEl = modalCard?.querySelector('.modal-header span') as HTMLElement | null;

  layout.parentElement!.style.padding = '0';
  layout.parentElement!.style.display = 'flex';
  layout.parentElement!.style.overflow = 'hidden';

  const renderNav = () => {
    const tabs: Array<[PrefTab, string]> = [
      ['general', t('pref.tab.general')],
      ['editor', t('pref.tab.editor')],
      ['image', t('pref.tab.image')],
      ['markdown', t('pref.tab.markdown')],
      ['appearance', t('pref.tab.appearance')],
      ['export', t('pref.tab.export')],
    ];
    nav.innerHTML = '';
    tabs.forEach(([id, label]) => {
      const b = document.createElement('button');
      b.className = `prefs-nav-item${activeTab === id ? ' active' : ''}`;
      b.textContent = label;
      b.onclick = () => {
        activeTab = id;
        renderNav();
        renderTab();
      };
      nav.appendChild(b);
    });
  };

  const refreshModalLanguage = () => {
    if (modalTitleEl) modalTitleEl.textContent = t('pref.title');
    closeBtn.textContent = t('pref.close');
    renderNav();
    renderTab();
  };

  const addToggle = (parent: HTMLElement, label: string, checked: boolean, onChange: (v: boolean) => void) => {
    const row = document.createElement('label');
    row.className = 'pref-row';
    row.innerHTML = `<span>${label}</span><input type="checkbox" ${checked ? 'checked' : ''} />`;
    const input = row.querySelector('input')!;
    input.onchange = () => {
      onChange(input.checked);
      onApply({ ...draft });
    };
    parent.appendChild(row);
  };

  const addSelect = (
    parent: HTMLElement,
    label: string,
    value: string,
    options: Array<[string, string]>,
    onChange: (v: string) => void
  ) => {
    const row = document.createElement('div');
    row.className = 'pref-row';
    const sel = document.createElement('select');
    options.forEach(([val, text]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = text;
      if (val === value) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.onchange = () => {
      onChange(sel.value);
      onApply({ ...draft });
    };
    const span = document.createElement('span');
    span.textContent = label;
    row.append(span, sel);
    parent.appendChild(row);
  };

  const addNumber = (
    parent: HTMLElement,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onChange: (v: number) => void
  ) => {
    const row = document.createElement('div');
    row.className = 'pref-row';
    const input = document.createElement('input');
    input.type = 'number';
    input.value = String(value);
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.onchange = () => {
      onChange(parseFloat(input.value) || value);
      onApply({ ...draft });
    };
    const span = document.createElement('span');
    span.textContent = label;
    row.append(span, input);
    parent.appendChild(row);
  };

  const addText = (
    parent: HTMLElement,
    label: string,
    value: string,
    placeholder: string,
    onChange: (v: string) => void
  ) => {
    const row = document.createElement('div');
    row.className = 'pref-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = value;
    input.placeholder = placeholder;
    input.onchange = () => {
      onChange(input.value);
      onApply({ ...draft });
    };
    const span = document.createElement('span');
    span.textContent = label;
    row.append(span, input);
    parent.appendChild(row);
  };

  const renderTab = () => {
    content.innerHTML = '';
    const group = document.createElement('div');
    group.className = 'pref-group';

    if (activeTab === 'general') {
      group.innerHTML = `<h4>${t('pref.sec.general')}</h4>`;
      addSelect(
        group,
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
        }
      );
      addToggle(group, t('pref.autoSave'), draft.auto_save, (v) => (draft.auto_save = v));
      addNumber(
        group,
        t('pref.autoSaveInterval'),
        draft.auto_save_interval_secs,
        5,
        300,
        5,
        (v) => (draft.auto_save_interval_secs = v)
      );
      addSelect(
        group,
        t('pref.defaultEol'),
        draft.default_line_ending,
        [
          ['lf', 'LF (\\n)'],
          ['crlf', 'CRLF (\\r\\n)'],
        ],
        (v) => (draft.default_line_ending = v as 'lf' | 'crlf')
      );
    } else if (activeTab === 'editor') {
      group.innerHTML = `<h4>${t('pref.sec.editor')}</h4>`;
      addNumber(group, t('pref.indentSize'), draft.indent_size, 2, 8, 2, (v) => (draft.indent_size = v));
      addToggle(group, t('pref.smartPunctuation'), draft.smart_punctuation, (v) => (draft.smart_punctuation = v));
      addToggle(group, t('pref.autoPairBrackets'), draft.auto_pair_brackets, (v) => (draft.auto_pair_brackets = v));
      addToggle(group, t('pref.autoPairMarkdown'), draft.auto_pair_markdown, (v) => (draft.auto_pair_markdown = v));
      addToggle(group, t('pref.showLineNumbers'), draft.show_line_numbers_in_code, (v) => (draft.show_line_numbers_in_code = v));
      addToggle(group, t('pref.focusMode'), draft.focus_mode, (v) => (draft.focus_mode = v));
      addToggle(group, t('pref.typewriterMode'), draft.typewriter_mode, (v) => (draft.typewriter_mode = v));
    } else if (activeTab === 'image') {
      group.innerHTML = `<h4>${t('pref.sec.image')}</h4>`;
      addSelect(
        group,
        t('pref.imageAction'),
        draft.image_action,
        [
          ['copy_to_filename_assets', t('pref.imageAction.filenameAssets')],
          ['copy_to_assets_folder', t('pref.imageAction.assets')],
          ['copy_to_custom_folder', t('pref.imageAction.custom')],
          ['keep_original', t('pref.imageAction.keep')],
        ],
        (v) => (draft.image_action = v as ImageInsertAction)
      );
      addText(
        group,
        t('pref.imageCustomFolder'),
        draft.image_custom_folder,
        t('pref.imageCustomPlaceholder'),
        (v) => (draft.image_custom_folder = v)
      );
      addToggle(group, t('pref.imagePreferRelative'), draft.image_prefer_relative, (v) => (draft.image_prefer_relative = v));
      addToggle(group, t('pref.imageApplyLocal'), draft.image_apply_to_local, (v) => (draft.image_apply_to_local = v));
    } else if (activeTab === 'markdown') {
      group.innerHTML = `<h4>${t('pref.sec.markdown')}</h4>`;
      addToggle(group, t('pref.enableInlineMath'), draft.enable_inline_math, (v) => (draft.enable_inline_math = v));
      addToggle(group, t('pref.enableSubscript'), draft.enable_subscript, (v) => (draft.enable_subscript = v));
      addToggle(group, t('pref.enableSuperscript'), draft.enable_superscript, (v) => (draft.enable_superscript = v));
      addToggle(group, t('pref.enableHighlight'), draft.enable_highlight, (v) => (draft.enable_highlight = v));
      addToggle(group, t('pref.enableDiagrams'), draft.enable_diagrams, (v) => (draft.enable_diagrams = v));
      addToggle(group, t('pref.enableEmoji'), draft.enable_emoji, (v) => (draft.enable_emoji = v));
      addToggle(group, t('pref.headingAutoNumber'), draft.heading_auto_number, (v) => (draft.heading_auto_number = v));
    } else if (activeTab === 'appearance') {
      group.innerHTML = `<h4>${t('pref.sec.appearance')}</h4>`;
      addSelect(
        group,
        t('pref.theme'),
        draft.theme,
        themes.map((th) => [th.id, th.name]),
        (v) => (draft.theme = v)
      );
      addNumber(group, t('pref.fontSize'), draft.font_size, 12, 28, 1, (v) => (draft.font_size = v));
      addNumber(group, t('pref.lineHeight'), draft.line_height, 1.2, 2.4, 0.1, (v) => (draft.line_height = v));
      addNumber(group, t('pref.maxWidth'), draft.max_width, 600, 1400, 20, (v) => (draft.max_width = v));
      addText(group, t('pref.bodyFont'), draft.font_family, t('pref.bodyFontPlaceholder'), (v) => (draft.font_family = v));
      addText(group, t('pref.codeFont'), draft.code_font_family, 'JetBrains Mono, Consolas', (v) => (draft.code_font_family = v));
      addToggle(group, t('pref.showStatusBar'), draft.show_status_bar, (v) => (draft.show_status_bar = v));
      addSelect(
        group,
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

      const themeBtnRow = document.createElement('div');
      themeBtnRow.style.marginTop = '12px';
      const openBtn = document.createElement('button');
      openBtn.className = 'secondary-btn';
      openBtn.textContent = t('themes.openFolder');
      openBtn.onclick = () => bridge.openThemesFolder();
      themeBtnRow.appendChild(openBtn);
      group.appendChild(themeBtnRow);
    } else if (activeTab === 'export') {
      group.innerHTML = `<h4>${t('pref.sec.export')}</h4>`;
      const info = document.createElement('p');
      info.style.fontSize = '12.5px';
      info.style.color = 'var(--muted-color)';
      info.style.lineHeight = '1.6';
      info.textContent = t('pref.exportDesc');
      group.appendChild(info);
      addText(group, t('pref.pandocPath'), draft.pandoc_path, t('pref.pandocPlaceholder'), (v) => (draft.pandoc_path = v));

      const detectBtn = document.createElement('button');
      detectBtn.className = 'secondary-btn';
      detectBtn.textContent = t('pref.detectPandoc');
      detectBtn.onclick = async () => {
        const found = await bridge.detectPandoc(draft.pandoc_path);
        showToast(found ? t('pref.pandocFound', { path: found }) : t('pref.pandocNotFound'));
      };
      group.appendChild(detectBtn);
    }

    content.appendChild(group);
  };

  renderNav();
  renderTab();

  closeBtn.onclick = () => {
    showToast(t('pref.saved'));
    close();
  };
}
