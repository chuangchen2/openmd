use crate::export::ExportOptions;
use crate::markdown::{escape_html, markdown_to_html, RenderOptions};
use crate::themes::export_theme_css;

pub fn export_html(markdown: &str, opts: &ExportOptions, with_styles: bool) -> String {
    let body_html = markdown_to_html(markdown, &RenderOptions::default());

    if !with_styles {
        return format!(
            "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"UTF-8\">\n<title>{}</title>\n</head>\n<body>\n{}\n</body>\n</html>\n",
            escape_html(&opts.title),
            body_html
        );
    }

    let css = opts
        .custom_css
        .clone()
        .unwrap_or_else(|| export_theme_css(&opts.theme));

    let katex_head = if opts.include_katex_cdn && body_html.contains("math-") {
        r#"<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/contrib/auto-render.min.js" onload="renderMathInElement(document.body,{delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}]});"></script>"#
    } else {
        ""
    };

    let mermaid_head = if opts.include_mermaid_cdn && body_html.contains("class=\"mermaid\"") {
        r#"<script type="module">import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs'; mermaid.initialize({ startOnLoad: true });</script>"#
    } else {
        ""
    };

    format!(
        r#"<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{title}</title>
<meta name="generator" content="OpenMD">
<style>
{css}
</style>
{katex_head}
{mermaid_head}
</head>
<body>
<article id="write">
{body}
</article>
</body>
</html>
"#,
        title = escape_html(&opts.title),
        css = css,
        katex_head = katex_head,
        mermaid_head = mermaid_head,
        body = body_html
    )
}
