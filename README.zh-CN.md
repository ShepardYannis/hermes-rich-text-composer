# Hermes Rich Text Composer

在 Hermes Desktop 原生输入框上方展开富文本面板。面板可收起和调整高度，编辑时仍可浏览会话。插件通过公开 Desktop SDK 在已验证的 Windows 客户端运行。

[English](README.md) · [安装](docs/installation.zh-CN.md) · [兼容范围](docs/compatibility.md)

![格式化及追加合成草稿](media/demo.gif)

1. 展开 **富文本编辑**，输入、粘贴或导入 Markdown。
2. 选中文字，使用浮动工具栏。支持加粗、斜体、标题、链接、列表、行内代码、代码块、引用、撤销和重做。
3. 点击 **传递至主输入框**。插件把 Markdown 追加到原生草稿，保留已有文字、附件和引用。Hermes 确认追加并成功更新草稿后，面板收起，焦点返回原生输入框，由用户检查并发送。若编辑器提示已保留富文本稿，请先检查主框，避免重复追加。

面板可导出或复制 Markdown。遇到宿主无法确认目标输入框归属的会话，可使用 **复制 Markdown**。草稿自动保存，按连接、Profile 和会话隔离。新聊天中的独立草稿可从面板菜单恢复。

界面自动跟随 Hermes，支持 English、简体中文、繁體中文、日本語、العربية、Русский、Français、Deutsch、Español。支持阿拉伯语从右向左排版及明暗主题。切换语言保留草稿和格式，界面翻译保留用户原始正文和 Markdown。

独立嵌入式编辑器使用官方公开 SDK，无需定制宿主或宿主补丁。成功追加并更新草稿后，上框清空；手动收起会保留尚未传递的草稿。目前支持单向追加，双向 Move 尚未提供。

[Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## 1.0.0

主动打开或恢复想传递的富文本文档，来源可以是独立稿或已保存会话稿。核对当前 Profile 和主输入框后点击 **传递至主输入框**。目标不明确时可复制 Markdown。确认过程若中断，请先检查下框再决定是否重试。**清空** 仅作用于当前富文本文档，支持撤销与重做。

[发行下载](https://github.com/ShepardYannis/hermes-rich-text-composer/releases/tag/v1.0.0)
