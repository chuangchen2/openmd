import { t } from '../i18n';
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

  const tabs: Array<[PrefTab, string]> = [
    ['general', t('pref.tab.general')],
    ['editor', t('pref.tab.editor')],
    ['image', t('pref.tab.image')],
    ['markdown', t('pref.tab.markdown')],
    ['appearance', t('pref.tab.appearance')],
    ['export', t('pref.tab.export')],
  ];

  const renderNav = () => {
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
      group.innerHTML = '<h4>General</h4>';
      addSelect(
        group,
        'Language / 语言',
        draft.language,
        [
          ['zh-CN', '简体中文'],
          ['en', 'English'],
        ],
        (v) => (draft.language = v)
      );
      addToggle(group, 'Auto Save (自动保存)', draft.auto_save, (v) => (draft.auto_save = v));
      addNumber(
        group,
        'Auto Save Interval (seconds)',
        draft.auto_save_interval_secs,
        5,
        300,
        5,
        (v) => (draft.auto_save_interval_secs = v)
      );
      addSelect(
        group,
        'Default Line Ending',
        draft.default_line_ending,
        [
          ['lf', 'LF (\\n)'],
          ['crlf', 'CRLF (\\r\\n)'],
        ],
        (v) => (draft.default_line_ending = v as 'lf' | 'crlf')
      );
    } else if (activeTab === 'editor') {
      group.innerHTML = '<h4>Editor Behavior</h4>';
      addNumber(group, 'Indent Size (spaces)', draft.indent_size, 2, 8, 2, (v) => (draft.indent_size = v));
      addToggle(group, 'Smart Punctuation (— – …)', draft.smart_punctuation, (v) => (draft.smart_punctuation = v));
      addToggle(group, 'Auto Pair Brackets & Quotes', draft.auto_pair_brackets, (v) => (draft.auto_pair_brackets = v));
      addToggle(group, 'Show Line Numbers in Code Fences', draft.show_line_numbers_in_code, (v) => (draft.show_line_numbers_in_code = v));
      addToggle(group, 'Focus Mode (F8)', draft.focus_mode, (v) => (draft.focus_mode = v));
      addToggle(group, 'Typewriter Mode (F9)', draft.typewriter_mode, (v) => (draft.typewriter_mode = v));
    } else if (activeTab === 'image') {
      group.innerHTML = '<h4>When Inserting or Pasting Images</h4>';
      addSelect(
        group,
        'Image Action',
        draft.image_action,
        [
          ['copy_to_filename_assets', 'Copy to ./${filename}.assets'],
          ['copy_to_assets_folder', 'Copy to ./assets'],
          ['copy_to_custom_folder', 'Copy to Custom Folder'],
          ['keep_original', 'No special action (keep original)'],
        ],
        (v) => (draft.image_action = v as ImageInsertAction)
      );
      addText(
        group,
        'Custom Image Folder',
        draft.image_custom_folder,
        './assets or ./${filename}.assets',
        (v) => (draft.image_custom_folder = v)
      );
      addToggle(group, 'Prefer Relative Path if Possible', draft.image_prefer_relative, (v) => (draft.image_prefer_relative = v));
      addToggle(group, 'Apply Above Rules to Local Images', draft.image_apply_to_local, (v) => (draft.image_apply_to_local = v));
    } else if (activeTab === 'markdown') {
      group.innerHTML = '<h4>Markdown Extended Syntax</h4>';
      addToggle(group, 'Inline Math ($...$)', draft.enable_inline_math, (v) => (draft.enable_inline_math = v));
      addToggle(group, 'Subscript (~sub~)', draft.enable_subscript, (v) => (draft.enable_subscript = v));
      addToggle(group, 'Superscript (^sup^)', draft.enable_superscript, (v) => (draft.enable_superscript = v));
      addToggle(group, 'Highlight (==mark==)', draft.enable_highlight, (v) => (draft.enable_highlight = v));
      addToggle(group, 'Diagrams (Mermaid)', draft.enable_diagrams, (v) => (draft.enable_diagrams = v));
      addToggle(group, 'Emoji Shortcodes (:rocket:)', draft.enable_emoji, (v) => (draft.enable_emoji = v));
      addToggle(group, 'Auto Number Headings (1.1, 1.2)', draft.heading_auto_number, (v) => (draft.heading_auto_number = v));
    } else if (activeTab === 'appearance') {
      group.innerHTML = '<h4>Theme & Typography</h4>';
      addSelect(
        group,
        'Theme',
        draft.theme,
        themes.map((th) => [th.id, th.name]),
        (v) => (draft.theme = v)
      );
      addNumber(group, 'Font Size (px)', draft.font_size, 12, 28, 1, (v) => (draft.font_size = v));
      addNumber(group, 'Line Height', draft.line_height, 1.2, 2.4, 0.1, (v) => (draft.line_height = v));
      addNumber(group, 'Writing Max Width (px)', draft.max_width, 600, 1400, 20, (v) => (draft.max_width = v));
      addText(group, 'Body Font Family', draft.font_family, 'Theme default', (v) => (draft.font_family = v));
      addText(group, 'Code Font Family', draft.code_font_family, 'JetBrains Mono, Consolas', (v) => (draft.code_font_family = v));
      addToggle(group, 'Show Status Bar', draft.show_status_bar, (v) => (draft.show_status_bar = v));
      addSelect(
        group,
        'Word Count Display Unit',
        draft.word_count_unit,
        [
          ['words', 'Words (CJK + Latin)'],
          ['chars', 'Characters'],
          ['lines', 'Lines'],
          ['reading_time', 'Reading Time'],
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
      group.innerHTML = '<h4>Export & Pandoc Integration</h4>';
      const info = document.createElement('p');
      info.style.fontSize = '12.5px';
      info.style.color = 'var(--muted-color)';
      info.textContent =
        'HTML, PDF (Print), Word (.docx), EPUB 3 (.epub), LaTeX (.tex), RTF, RST, MediaWiki, Plain Text, and AST JSON are natively built-in using pure Rust — no Pandoc required. Optionally configure Pandoc below for extra formats (ODT/OPML):';
      group.appendChild(info);
      addText(group, 'Pandoc Executable Path', draft.pandoc_path, 'pandoc (auto-detect)', (v) => (draft.pandoc_path = v));

      const detectBtn = document.createElement('button');
      detectBtn.className = 'secondary-btn';
      detectBtn.textContent = 'Detect Pandoc';
      detectBtn.onclick = async () => {
        const found = await bridge.detectPandoc(draft.pandoc_path);
        showToast(found ? `Pandoc found: ${found}` : 'Pandoc not found on PATH');
      };
      group.appendChild(detectBtn);
    }

    content.appendChild(group);
  };

  renderNav();
  renderTab();

  const closeBtn = document.createElement('button');
  closeBtn.className = 'primary-btn';
  closeBtn.textContent = t('pref.close');

  const close = openModal(t('pref.title'), layout, [closeBtn], 'prefs-modal');
  // Remove default body padding so prefs-layout fills cleanly
  layout.parentElement!.style.padding = '0';
  layout.parentElement!.style.display = 'flex';
  layout.parentElement!.style.overflow = 'hidden';

  closeBtn.onclick = () => {
    showToast(t('pref.saved'));
    close();
  };
}
