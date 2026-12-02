# 安装 Hermes Rich Text Composer

请使用[已验证的 Hermes Desktop 客户端](compatibility.md)。各版本共用插件 ID，每个实例安装一份。升级前退出 Hermes，把旧插件目录备份到 Desktop 插件目录之外。

## 从 GitHub 安装

1. 在 Hermes Desktop 打开 **能力 → 插件 → 从 Git 安装**。
2. 输入 [GitHub HTTPS 仓库地址](https://github.com/ShepardYannis/hermes-rich-text-composer)，选择 **检查仓库**。
3. 确认 Desktop 插件及版本。安装器提供提交字段时可填发行提交完整 SHA。若仅显示 **最新提交**，先核对默认分支上的版本。确认安装，按需启用插件。
4. 从主输入框上方打开 **富文本编辑**。当前发行版本为 **1.0.0**。

## ZIP 解压安装

1. 在 [GitHub Releases](https://github.com/ShepardYannis/hermes-rich-text-composer/releases) 下载 ZIP 和 SHA-256。用 `Get-FileHash -Algorithm SHA256 <ZIP>` 对照。
2. 退出 Hermes 后解压到该实例的 Desktop 插件目录。核对 `<Hermes home>/desktop-plugins/hermes-rich-text-composer/` 内有 `plugin.js` 和 `plugin.yaml`。Windows 原生客户端通常使用 `%LOCALAPPDATA%\hermes`。设置了 `HERMES_HOME` 的实例以该路径为准。
3. 启动 Hermes，在 **能力 → 插件** 启用 **Hermes Rich Text Composer**，然后展开编辑面板。保留已核验的 ZIP 便于回滚。

ZIP 内含编译完成的插件，解压后在 Hermes 原生插件面板启用。卸载时先禁用，再退出 Hermes，将插件目录移出 `desktop-plugins` 后重启。若以后还需恢复草稿，请保留该实例数据。

## 从 旧版 升级及回滚

先导出重要富文本为 Markdown，将未发送的原生草稿另存到可信位置。退出客户端，私下备份实例数据，并将完整 旧版 插件目录备份到插件目录以外。以原插件 ID 在空目录内安装 1.0.0。启动后核对版本，用合成正文测试打开、恢复与追加。

回滚前导出升级后新增的内容。退出客户端，把 1.0.0 目录移到插件目录之外，将 旧版 备份按原名放回并重启核对版本。旧版可能无法显示新版草稿。需恢复升级前数据时，把备份恢复到独立实例，避免覆盖后续编辑。
