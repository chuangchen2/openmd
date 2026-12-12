import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';

export type ImageInsertAction =
  | 'keep_original'
  | 'copy_to_assets_folder'
  | 'copy_to_filename_assets'
  | 'copy_to_custom_folder';

export interface AppSettings {
  language: string;
  theme: string;
  font_family: string;
  code_font_family: string;
  font_size: number;
  line_height: number;
  max_width: number;
  auto_save: boolean;
  auto_save_interval_secs: number;
  default_line_ending: 'lf' | 'crlf';
  indent_size: number;
  use_tabs: boolean;
  smart_punctuation: boolean;
  auto_pair_brackets: boolean;
  auto_pair_markdown: boolean;
  focus_mode: boolean;
  typewriter_mode: boolean;
  source_mode: boolean;
  show_status_bar: boolean;
  show_line_numbers_in_code: boolean;
  word_count_unit: 'words' | 'chars' | 'lines' | 'reading_time';
  enable_inline_math: boolean;
  enable_subscript: boolean;
  enable_superscript: boolean;
  enable_highlight: boolean;
  enable_diagrams: boolean;
  enable_emoji: boolean;
  enable_html: boolean;
  heading_auto_number: boolean;
  image_action: ImageInsertAction;
  image_custom_folder: string;
  image_prefer_relative: boolean;
  image_apply_to_local: boolean;
  pandoc_path: string;
  recent_files: string[];
  recent_folders: string[];
  last_opened_folder: string | null;
  sidebar_visible: boolean;
  sidebar_tab: string;
  sidebar_width: number;
  zoom_level: number;
}

export interface DocumentStats {
  words: number;
  cjk_chars: number;
  non_cjk_words: number;
  chars_with_spaces: number;
  chars_without_spaces: number;
  lines: number;
  paragraphs: number;
  reading_time_minutes: number;
  reading_time_seconds: number;
  headings_count: number;
  code_blocks_count: number;
  tables_count: number;
  images_count: number;
  links_count: number;
}

export interface HeadingItem {
  level: number;
  text: string;
  slug: string;
  line: number;
}

export interface FileNode {
  name: string;
  path: string;
  is_dir: boolean;
  extension: string | null;
  modified: number | null;
  size: number;
  children: FileNode[];
}

export interface ArticleSummary {
  title: string;
  file_name: string;
  path: string;
  relative_path: string;
  snippet: string;
  modified: number;
  word_count: number;
}

export interface QuickOpenEntry {
  name: string;
  path: string;
  relative_path: string;
  score: number;
}

export interface SearchMatch {
  line: number;
  column: number;
  length: number;
  line_text: string;
}

export interface SearchFileResult {
  file_name: string;
  path: string;
  relative_path: string;
  matches: SearchMatch[];
}

export interface ThemeInfo {
  id: string;
  name: string;
  is_dark: boolean;
  is_builtin: boolean;
  description: string;
  css_path: string | null;
}

export interface EmojiEntry {
  shortcode: string;
  emoji: string;
  category: string;
}

export interface FileReadResult {
  path: string;
  name: string;
  content: string;
  line_ending: 'lf' | 'crlf';
  encoding: string;
}

export interface EncodingInfo {
  id: string;
  label: string;
}

export const SUPPORTED_ENCODINGS: EncodingInfo[] = [
  { id: 'utf-8', label: 'UTF-8' },
  { id: 'utf-8-bom', label: 'UTF-8 with BOM' },
  { id: 'gb18030', label: 'GB18030' },
  { id: 'gbk', label: 'GBK' },
  { id: 'big5', label: 'Big5' },
  { id: 'utf-16le', label: 'UTF-16 LE' },
  { id: 'utf-16be', label: 'UTF-16 BE' },
  { id: 'shift_jis', label: 'Shift_JIS' },
  { id: 'euc-kr', label: 'EUC-KR' },
  { id: 'windows-1252', label: 'Windows-1252' },
  { id: 'iso-8859-1', label: 'ISO-8859-1' },
];

export interface SavedImageResult {
  absolute_path: string;
  markdown_path: string;
}

export interface RecoveryDraft {
  id: string;
  original_path: string | null;
  title: string;
  content: string;
  saved_at: number;
}

export type ExportFormat =
  | 'html'
  | 'html_unstyled'
  | 'docx'
  | 'epub'
  | 'latex'
  | 'rtf'
  | 'rst'
  | 'media_wiki'
  | 'plain_text'
  | 'ast_json'
  | 'pandoc_odt'
  | 'pandoc_opml';

export const isTauri = (): boolean =>
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'zh-CN',
  theme: 'github',
  font_family: '',
  code_font_family: '"JetBrains Mono", "Fira Code", Consolas, monospace',
  font_size: 16,
  line_height: 1.7,
  max_width: 860,
  auto_save: true,
  auto_save_interval_secs: 30,
  default_line_ending: 'lf',
  indent_size: 2,
  use_tabs: false,
  smart_punctuation: false,
  auto_pair_brackets: true,
  auto_pair_markdown: true,
  focus_mode: false,
  typewriter_mode: false,
  source_mode: false,
  show_status_bar: true,
  show_line_numbers_in_code: true,
  word_count_unit: 'words',
  enable_inline_math: true,
  enable_subscript: true,
  enable_superscript: true,
  enable_highlight: true,
  enable_diagrams: true,
  enable_emoji: true,
  enable_html: true,
  heading_auto_number: false,
  image_action: 'copy_to_filename_assets',
  image_custom_folder: './assets',
  image_prefer_relative: true,
  image_apply_to_local: true,
  pandoc_path: '',
  recent_files: [],
  recent_folders: [],
  last_opened_folder: null,
  sidebar_visible: true,
  sidebar_tab: 'outline',
  sidebar_width: 260,
  zoom_level: 1.0,
};

const BUILTIN_THEMES: ThemeInfo[] = [
  { id: 'github', name: 'GitHub', is_dark: false, is_builtin: true, description: 'Clean modern documentation theme', css_path: null },
  { id: 'night', name: 'Night', is_dark: true, is_builtin: true, description: 'Dark charcoal theme for night writing', css_path: null },
  { id: 'newsprint', name: 'Newsprint', is_dark: false, is_builtin: true, description: 'Editorial serif paper theme', css_path: null },
  { id: 'pixyll', name: 'Pixyll', is_dark: false, is_builtin: true, description: 'Minimalist typographic theme', css_path: null },
  { id: 'whitey', name: 'Whitey', is_dark: false, is_builtin: true, description: 'Warm minimal paper theme', css_path: null },
  { id: 'gothic', name: 'Gothic', is_dark: false, is_builtin: true, description: 'Geometric high-contrast sans-serif', css_path: null },
];

const FALLBACK_EMOJIS: EmojiEntry[] = [
  { shortcode: 'smile', emoji: '😄', category: 'smileys' },
  { shortcode: 'rocket', emoji: '🚀', category: 'tech' },
  { shortcode: 'fire', emoji: '🔥', category: 'symbols' },
  { shortcode: 'sparkles', emoji: '✨', category: 'symbols' },
  { shortcode: 'tada', emoji: '🎉', category: 'symbols' },
  { shortcode: 'heart', emoji: '❤️', category: 'symbols' },
  { shortcode: 'thumbsup', emoji: '👍', category: 'gestures' },
  { shortcode: 'bulb', emoji: '💡', category: 'status' },
  { shortcode: 'warning', emoji: '⚠️', category: 'status' },
  { shortcode: 'check', emoji: '✅', category: 'status' },
  { shortcode: 'x', emoji: '❌', category: 'status' },
  { shortcode: 'memo', emoji: '📝', category: 'tech' },
  { shortcode: 'crab', emoji: '🦀', category: 'nature' },
  { shortcode: 'star', emoji: '⭐', category: 'symbols' },
  { shortcode: 'coffee', emoji: '☕', category: 'food' },
  { shortcode: 'bug', emoji: '🐛', category: 'tech' },
  { shortcode: 'book', emoji: '📖', category: 'tech' },
  { shortcode: 'gear', emoji: '⚙️', category: 'tech' },
  { shortcode: 'zap', emoji: '⚡', category: 'symbols' },
  { shortcode: 'eyes', emoji: '👀', category: 'gestures' },
];

// Client-side stats calculation (used for instant updates + browser preview fallback)
export function computeStatsLocal(markdown: string): DocumentStats {
  const lines = markdown ? markdown.split('\n').length : 0;
  const body = markdown.replace(/^---[\s\S]*?\n---\s*\n?/, '');
  const cjkMatches = body.match(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/g);
  const cjk_chars = cjkMatches ? cjkMatches.length : 0;
  const withoutCjk = body.replace(/[\u4E00-\u9FFF\u3400-\u4DBF\u3040-\u30FF\uAC00-\uD7AF]/g, ' ');
  const latinMatches = withoutCjk.match(/[A-Za-z0-9_'-]+/g);
  const non_cjk_words = latinMatches ? latinMatches.length : 0;
  const words = cjk_chars + non_cjk_words;
  const chars_with_spaces = body.length;
  const chars_without_spaces = body.replace(/\s/g, '').length;
  const paragraphs = body.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length;
  const headings_count = (body.match(/^#{1,6}\s/gm) || []).length;
  const code_blocks_count = Math.floor((body.match(/^```/gm) || []).length / 2);
  const tables_count = (body.match(/^\|.*\|\n\|[\s:|-]+\|/gm) || []).length;
  const images_count = (body.match(/!\[[^\]]*\]\([^)]+\)/g) || []).length;
  const links_count = (body.match(/(?<!!)\[[^\]]+\]\([^)]+\)/g) || []).length;
  const totalSec = words === 0 ? 0 : Math.max(1, Math.ceil((non_cjk_words / 200 + cjk_chars / 300) * 60));

  return {
    words,
    cjk_chars,
    non_cjk_words,
    chars_with_spaces,
    chars_without_spaces,
    lines,
    paragraphs,
    reading_time_minutes: Math.floor(totalSec / 60),
    reading_time_seconds: totalSec % 60,
    headings_count,
    code_blocks_count,
    tables_count,
    images_count,
    links_count,
  };
}

export const bridge = {
  async getSettings(): Promise<AppSettings> {
    if (isTauri()) {
      return await invoke<AppSettings>('get_settings');
    }
    try {
      const saved = localStorage.getItem('openmd-settings');
      return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : { ...DEFAULT_SETTINGS };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  },

  async updateSettings(settings: AppSettings): Promise<void> {
    if (isTauri()) {
      await invoke('update_settings', { settings });
    } else {
      localStorage.setItem('openmd-settings', JSON.stringify(settings));
    }
  },

  async listThemes(): Promise<ThemeInfo[]> {
    if (isTauri()) {
      return await invoke<ThemeInfo[]>('list_themes');
    }
    return BUILTIN_THEMES;
  },

  async getCustomThemeCss(themeId: string): Promise<string | null> {
    if (isTauri()) {
      return await invoke<string | null>('get_custom_theme_css', { themeId });
    }
    return null;
  },

  async openThemesFolder(): Promise<string | null> {
    if (isTauri()) {
      return await invoke<string>('open_themes_folder');
    }
    return null;
  },

  async openFileDialog(): Promise<string | null> {
    if (isTauri()) {
      const selected = await openDialog({
        multiple: false,
        filters: [
          { name: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkdn', 'txt'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      return typeof selected === 'string' ? selected : null;
    }
    return null;
  },

  async openImageDialog(): Promise<string | null> {
    if (isTauri()) {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'] }],
      });
      return typeof selected === 'string' ? selected : null;
    }
    return null;
  },

  async openFolderDialog(): Promise<string | null> {
    if (isTauri()) {
      const selected = await openDialog({ directory: true, multiple: false });
      return typeof selected === 'string' ? selected : null;
    }
    return null;
  },

  async saveFileDialog(defaultName: string, filterName = 'Markdown', extensions = ['md']): Promise<string | null> {
    if (isTauri()) {
      return await saveDialog({
        defaultPath: defaultName,
        filters: [{ name: filterName, extensions }],
      });
    }
    return null;
  },

  async listEncodings(): Promise<EncodingInfo[]> {
    if (isTauri()) {
      return await invoke<EncodingInfo[]>('list_encodings');
    }
    return SUPPORTED_ENCODINGS;
  },

  async readFileText(path: string, encoding?: string): Promise<FileReadResult> {
    return await invoke<FileReadResult>('read_file_text', { path, encoding: encoding ?? null });
  },

  async writeFileText(
    path: string,
    content: string,
    lineEnding: 'lf' | 'crlf',
    encoding = 'utf-8'
  ): Promise<void> {
    await invoke('write_file_text', { path, content, lineEnding, encoding });
  },

  async scanWorkspaceTree(root: string, markdownOnly = true): Promise<FileNode> {
    return await invoke<FileNode>('scan_workspace_tree', { root, markdownOnly });
  },

  async listWorkspaceArticles(root: string, filter?: string): Promise<ArticleSummary[]> {
    return await invoke<ArticleSummary[]>('list_workspace_articles', { root, filter: filter ?? null });
  },

  async quickOpen(root: string, query: string): Promise<QuickOpenEntry[]> {
    return await invoke<QuickOpenEntry[]>('quick_open', { root, query });
  },

  async searchInWorkspace(
    root: string,
    query: string,
    caseSensitive: boolean,
    wholeWord: boolean,
    useRegex: boolean
  ): Promise<SearchFileResult[]> {
    return await invoke<SearchFileResult[]>('search_in_workspace', {
      root,
      options: {
        query,
        case_sensitive: caseSensitive,
        whole_word: wholeWord,
        use_regex: useRegex,
        max_results: 300,
      },
    });
  },

  async createWorkspaceFile(dir: string, name: string): Promise<string> {
    return await invoke<string>('create_workspace_file', { dir, name });
  },

  async createWorkspaceFolder(dir: string, name: string): Promise<string> {
    return await invoke<string>('create_workspace_folder', { dir, name });
  },

  async renameWorkspaceItem(from: string, newName: string): Promise<string> {
    return await invoke<string>('rename_workspace_item', { from, newName });
  },

  async deleteWorkspaceItem(target: string): Promise<void> {
    await invoke('delete_workspace_item', { target });
  },

  async revealInExplorer(path: string): Promise<void> {
    if (isTauri()) {
      await invoke('reveal_in_explorer', { path });
    }
  },

  async computeDocStats(markdown: string): Promise<DocumentStats> {
    if (isTauri()) {
      return await invoke<DocumentStats>('compute_doc_stats', { markdown });
    }
    return computeStatsLocal(markdown);
  },

  async formatDocMarkdown(markdown: string, useCrlf: boolean): Promise<string> {
    if (isTauri()) {
      return await invoke<string>('format_doc_markdown', { markdown, useCrlf });
    }
    return markdown;
  },

  async renderDocHtml(markdown: string): Promise<string> {
    if (isTauri()) {
      return await invoke<string>('render_doc_html', { markdown, options: null });
    }
    return markdown;
  },

  async searchEmojis(query: string): Promise<EmojiEntry[]> {
    if (isTauri()) {
      return await invoke<EmojiEntry[]>('search_emojis', { query });
    }
    const q = query.toLowerCase();
    return FALLBACK_EMOJIS.filter((e) => e.shortcode.includes(q)).slice(0, 12);
  },

  async savePastedImage(docPath: string | null, dataUrl: string, ext = 'png'): Promise<SavedImageResult> {
    if (isTauri()) {
      return await invoke<SavedImageResult>('save_pasted_image', { docPath, dataUrl, ext });
    }
    return { absolute_path: dataUrl, markdown_path: dataUrl };
  },

  async importImageFile(docPath: string | null, sourcePath: string): Promise<SavedImageResult> {
    return await invoke<SavedImageResult>('import_image_file', { docPath, sourcePath });
  },

  async readLocalImageDataUrl(docPath: string | null, src: string): Promise<string | null> {
    if (isTauri()) {
      return await invoke<string | null>('read_local_image_data_url', { docPath, src });
    }
    return null;
  },

  async exportDocument(
    markdown: string,
    format: ExportFormat,
    title: string,
    theme: string,
    outputPath: string,
    pandocPath?: string
  ): Promise<void> {
    await invoke('export_document', {
      markdown,
      format,
      options: {
        title,
        author: '',
        theme,
        custom_css: null,
        include_katex_cdn: true,
        include_mermaid_cdn: true,
        pandoc_path: pandocPath || null,
      },
      outputPath,
    });
  },

  async detectPandoc(customPath?: string): Promise<string | null> {
    if (isTauri()) {
      return await invoke<string | null>('detect_pandoc_binary', { customPath: customPath || null });
    }
    return null;
  },

  async saveRecovery(id: string, originalPath: string | null, title: string, content: string): Promise<void> {
    if (isTauri()) {
      await invoke('save_recovery', { id, originalPath, title, content });
    }
  },

  async clearRecovery(id: string): Promise<void> {
    if (isTauri()) {
      await invoke('clear_recovery', { id });
    }
  },

  async watchWorkspace(path: string): Promise<void> {
    if (isTauri()) {
      await invoke('watch_workspace', { path });
    }
  },

  async watchFile(path: string): Promise<void> {
    if (isTauri()) {
      await invoke('watch_file', { path });
    }
  },

  async onWorkspaceChanged(cb: (paths: string[]) => void): Promise<UnlistenFn> {
    if (isTauri()) {
      return await listen<{ paths: string[] }>('fs-workspace-changed', (ev) => cb(ev.payload.paths));
    }
    return () => {};
  },

  async onFileChanged(cb: (paths: string[]) => void): Promise<UnlistenFn> {
    if (isTauri()) {
      return await listen<{ paths: string[] }>('fs-file-changed', (ev) => cb(ev.payload.paths));
    }
    return () => {};
  },

  async openExternalUrl(url: string): Promise<void> {
    if (isTauri()) {
      await openUrl(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  },
};
