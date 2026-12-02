# Hermes Rich Text Composer

Edit rich text in an expandable, resizable panel above the Hermes Desktop message input. The panel stays open while you read the conversation. It uses the public Desktop SDK on supported Windows hosts.

[简体中文](README.zh-CN.md) · [Install](docs/installation.md) · [Verified hosts](docs/compatibility.md)

![Formatting and appending a synthetic draft](media/demo.gif)

1. Open **Rich text editor** and type, paste, or import Markdown.
2. Select text to use the floating toolbar. The editor supports bold, italics, headings, links, lists, inline and block code, blockquotes, undo, and redo.
3. Choose **Insert into main composer**. The plugin appends Markdown and preserves the native draft, attachments, and quotes. After a confirmed append and successful draft update, the panel collapses and focus returns to the native input. If the editor says it kept your draft, inspect the native input before inserting again. Review and send the message in Hermes.

The panel can export or copy Markdown. **Copy Markdown** also provides a fallback when Hermes cannot verify the target composer. Drafts save automatically and are scoped to the connection, Profile, and session. Independent drafts are recovered from the panel menu.

The interface follows Hermes in English, 简体中文, 繁體中文, 日本語, العربية, Русский, Français, Deutsch, and Español. It supports Arabic RTL, light and dark themes, and keeps the draft and formatting when switching languages. Your text and Markdown are preserved verbatim by the interface translation.

The embedded editor runs on the public SDK without a custom host or host patch. A successful handoff clears the rich document after the draft update. Collapsing the panel manually preserves unfinished work. Transfer is one-way. Bidirectional Move is currently unsupported.

[Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## Version 1.0.0

Open or recover the document you want to insert. Its source may be an independent draft or a saved conversation. Confirm the active Profile and native input, then choose **Insert into main composer**. An ambiguous target leaves the document available for copying. If confirmation is interrupted, inspect the native input before retrying. **Clear draft** affects the open rich-text document and supports undo and redo.

[Release downloads](https://github.com/ShepardYannis/hermes-rich-text-composer/releases/tag/v1.0.0)
