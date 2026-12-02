# Compatibility · 兼容性

Windows x64 Hermes Desktop signed Canary 0.23.5+canary.20261129T064533Z is the validation host. Other builds and platforms remain unverified. The plugin uses the public Desktop SDK.

实测宿主为上述 Windows x64 签名 Canary，其他版本及平台待验。插件使用公开 Desktop SDK。

Affected Hermes builds have native draft isolation issues across Profiles. Avoid sensitive multi-Profile drafting on those builds. HRTC stores its rich-text drafts independently. Bidirectional Move remains unsupported.

受影响的 Hermes 版本存在原生草稿跨 Profile 隔离风险。请避免在这些版本中处理敏感的多 Profile 草稿。HRTC 独立保存富文本草稿。双向 Move 暂未支持。
