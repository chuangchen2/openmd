use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::OnceLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmojiEntry {
    pub shortcode: String,
    pub emoji: String,
    pub category: String,
}

const EMOJI_TABLE: &[(&str, &str, &str)] = &[
    // Smileys & Emotion
    ("smile", "😄", "smileys"),
    ("grinning", "😀", "smileys"),
    ("smiley", "😃", "smileys"),
    ("grin", "😁", "smileys"),
    ("laughing", "😆", "smileys"),
    ("joy", "😂", "smileys"),
    ("rofl", "🤣", "smileys"),
    ("blush", "😊", "smileys"),
    ("innocent", "😇", "smileys"),
    ("wink", "😉", "smileys"),
    ("heart_eyes", "😍", "smileys"),
    ("kissing_heart", "😘", "smileys"),
    ("yum", "😋", "smileys"),
    ("sunglasses", "😎", "smileys"),
    ("thinking", "🤔", "smileys"),
    ("neutral_face", "😐", "smileys"),
    ("expressionless", "😑", "smileys"),
    ("unamused", "😒", "smileys"),
    ("sweat_smile", "😅", "smileys"),
    ("disappointed", "😞", "smileys"),
    ("worried", "😟", "smileys"),
    ("angry", "😠", "smileys"),
    ("rage", "😡", "smileys"),
    ("cry", "😢", "smileys"),
    ("sob", "😭", "smileys"),
    ("scream", "😱", "smileys"),
    ("flushed", "😳", "smileys"),
    ("sleeping", "😴", "smileys"),
    ("mask", "😷", "smileys"),
    ("nerd_face", "🤓", "smileys"),
    ("exploding_head", "🤯", "smileys"),
    ("partying_face", "🥳", "smileys"),
    ("pleading_face", "🥺", "smileys"),
    ("skull", "💀", "smileys"),
    ("ghost", "👻", "smileys"),
    ("robot", "🤖", "smileys"),
    ("poop", "💩", "smileys"),
    // Gestures & People
    ("thumbsup", "👍", "gestures"),
    ("+1", "👍", "gestures"),
    ("thumbsdown", "👎", "gestures"),
    ("-1", "👎", "gestures"),
    ("ok_hand", "👌", "gestures"),
    ("clap", "👏", "gestures"),
    ("raised_hands", "🙌", "gestures"),
    ("pray", "🙏", "gestures"),
    ("wave", "👋", "gestures"),
    ("muscle", "💪", "gestures"),
    ("point_right", "👉", "gestures"),
    ("point_left", "👈", "gestures"),
    ("point_up", "☝️", "gestures"),
    ("point_down", "👇", "gestures"),
    ("v", "✌️", "gestures"),
    ("handshake", "🤝", "gestures"),
    ("eyes", "👀", "gestures"),
    ("brain", "🧠", "gestures"),
    // Hearts & Symbols
    ("heart", "❤️", "symbols"),
    ("orange_heart", "🧡", "symbols"),
    ("yellow_heart", "💛", "symbols"),
    ("green_heart", "💚", "symbols"),
    ("blue_heart", "💙", "symbols"),
    ("purple_heart", "💜", "symbols"),
    ("broken_heart", "💔", "symbols"),
    ("sparkles", "✨", "symbols"),
    ("star", "⭐", "symbols"),
    ("star2", "🌟", "symbols"),
    ("zap", "⚡", "symbols"),
    ("fire", "🔥", "symbols"),
    ("100", "💯", "symbols"),
    ("boom", "💥", "symbols"),
    ("tada", "🎉", "symbols"),
    ("confetti_ball", "🎊", "symbols"),
    ("balloon", "🎈", "symbols"),
    ("trophy", "🏆", "symbols"),
    ("medal", "🏅", "symbols"),
    ("crown", "👑", "symbols"),
    ("gem", "💎", "symbols"),
    // Status & Alerts
    ("white_check_mark", "✅", "status"),
    ("heavy_check_mark", "✔️", "status"),
    ("check", "✅", "status"),
    ("x", "❌", "status"),
    ("cross_mark", "❌", "status"),
    ("warning", "⚠️", "status"),
    ("no_entry", "⛔", "status"),
    ("exclamation", "❗", "status"),
    ("question", "❓", "status"),
    ("bulb", "💡", "status"),
    ("bell", "🔔", "status"),
    ("bookmark", "🔖", "status"),
    ("pushpin", "📌", "status"),
    ("link", "🔗", "status"),
    ("lock", "🔒", "status"),
    ("unlock", "🔓", "status"),
    ("key", "🔑", "status"),
    ("mag", "🔍", "status"),
    ("info", "ℹ️", "status"),
    ("new", "🆕", "status"),
    ("sos", "🆘", "status"),
    ("red_circle", "🔴", "status"),
    ("orange_circle", "🟠", "status"),
    ("yellow_circle", "🟡", "status"),
    ("green_circle", "🟢", "status"),
    ("blue_circle", "🔵", "status"),
    ("purple_circle", "🟣", "status"),
    // Tech & Work
    ("rocket", "🚀", "tech"),
    ("computer", "💻", "tech"),
    ("keyboard", "⌨️", "tech"),
    ("desktop_computer", "🖥️", "tech"),
    ("gear", "⚙️", "tech"),
    ("wrench", "🔧", "tech"),
    ("hammer", "🔨", "tech"),
    ("bug", "🐛", "tech"),
    ("package", "📦", "tech"),
    ("memo", "📝", "tech"),
    ("pencil", "✏️", "tech"),
    ("book", "📖", "tech"),
    ("books", "📚", "tech"),
    ("notebook", "📓", "tech"),
    ("page_facing_up", "📄", "tech"),
    ("clipboard", "📋", "tech"),
    ("file_folder", "📁", "tech"),
    ("open_file_folder", "📂", "tech"),
    ("calendar", "📅", "tech"),
    ("chart_with_upwards_trend", "📈", "tech"),
    ("bar_chart", "📊", "tech"),
    ("hourglass", "⌛", "tech"),
    ("stopwatch", "⏱️", "tech"),
    ("alarm_clock", "⏰", "tech"),
    ("email", "📧", "tech"),
    ("inbox_tray", "📥", "tech"),
    ("outbox_tray", "📤", "tech"),
    ("scissors", "✂️", "tech"),
    ("paperclip", "📎", "tech"),
    ("wastebasket", "🗑️", "tech"),
    ("shield", "🛡️", "tech"),
    ("test_tube", "🧪", "tech"),
    ("microscope", "🔬", "tech"),
    ("telescope", "🔭", "tech"),
    ("satellite", "📡", "tech"),
    ("art", "🎨", "tech"),
    ("musical_note", "🎵", "tech"),
    ("camera", "📷", "tech"),
    ("movie_camera", "🎥", "tech"),
    ("globe_with_meridians", "🌐", "tech"),
    // Nature & Food
    ("sun", "☀️", "nature"),
    ("moon", "🌙", "nature"),
    ("cloud", "☁️", "nature"),
    ("rainbow", "🌈", "nature"),
    ("snowflake", "❄️", "nature"),
    ("seedling", "🌱", "nature"),
    ("evergreen_tree", "🌲", "nature"),
    ("cherry_blossom", "🌸", "nature"),
    ("rose", "🌹", "nature"),
    ("four_leaf_clover", "🍀", "nature"),
    ("coffee", "☕", "food"),
    ("tea", "🍵", "food"),
    ("pizza", "🍕", "food"),
    ("hamburger", "🍔", "food"),
    ("cake", "🍰", "food"),
    ("beer", "🍺", "food"),
    ("apple", "🍎", "food"),
    ("crab", "🦀", "nature"),
    ("cat", "🐱", "nature"),
    ("dog", "🐶", "nature"),
    ("unicorn", "🦄", "nature"),
    ("whale", "🐳", "nature"),
    ("penguin", "🐧", "nature"),
    ("owl", "🦉", "nature"),
    // Arrows
    ("arrow_right", "➡️", "arrows"),
    ("arrow_left", "⬅️", "arrows"),
    ("arrow_up", "⬆️", "arrows"),
    ("arrow_down", "⬇️", "arrows"),
    ("recycle", "♻️", "arrows"),
    ("repeat", "🔁", "arrows"),
    ("construction", "🚧", "status"),
    ("checkered_flag", "🏁", "status"),
];

pub fn lookup_emoji(shortcode: &str) -> Option<&'static str> {
    let key = shortcode.trim_matches(':');
    EMOJI_TABLE
        .iter()
        .find(|(code, _, _)| code.eq_ignore_ascii_case(key))
        .map(|(_, emoji, _)| *emoji)
}

pub fn search_emoji(query: &str, limit: usize) -> Vec<EmojiEntry> {
    let q = query.trim_matches(':').to_lowercase();
    let mut exact = Vec::new();
    let mut prefix = Vec::new();
    let mut contains = Vec::new();

    for &(code, emoji, cat) in EMOJI_TABLE {
        let entry = EmojiEntry {
            shortcode: code.to_string(),
            emoji: emoji.to_string(),
            category: cat.to_string(),
        };
        if q.is_empty() {
            prefix.push(entry);
        } else if code == q {
            exact.push(entry);
        } else if code.starts_with(&q) {
            prefix.push(entry);
        } else if code.contains(&q) {
            contains.push(entry);
        }
    }

    exact.extend(prefix);
    exact.extend(contains);
    exact.truncate(limit);
    exact
}

pub fn replace_emoji_shortcodes(input: &str) -> String {
    static RE: OnceLock<Regex> = OnceLock::new();
    let re = RE.get_or_init(|| Regex::new(r":([a-zA-Z0-9_+\-]+):").unwrap());

    // Skip fenced code blocks and inline code spans
    let mut out = String::with_capacity(input.len());
    let mut in_fence = false;
    let mut fence_char = '`';

    for (idx, line) in input.split('\n').enumerate() {
        if idx > 0 {
            out.push('\n');
        }
        let trimmed = line.trim_start();
        if !in_fence && (trimmed.starts_with("```") || trimmed.starts_with("~~~")) {
            in_fence = true;
            fence_char = trimmed.chars().next().unwrap();
            out.push_str(line);
            continue;
        } else if in_fence {
            if trimmed.starts_with(&fence_char.to_string().repeat(3)) {
                in_fence = false;
            }
            out.push_str(line);
            continue;
        }

        // Split by inline code backticks
        let mut in_code = false;
        let parts: Vec<&str> = line.split('`').collect();
        for (pi, part) in parts.iter().enumerate() {
            if pi > 0 {
                out.push('`');
                in_code = !in_code;
            }
            if in_code {
                out.push_str(part);
            } else {
                let replaced = re.replace_all(part, |caps: &regex::Captures| {
                    if let Some(em) = lookup_emoji(&caps[1]) {
                        em.to_string()
                    } else {
                        caps[0].to_string()
                    }
                });
                out.push_str(&replaced);
            }
        }
    }

    out
}
