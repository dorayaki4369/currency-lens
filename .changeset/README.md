# Changesets

拡張機能（`@cl/browser-extension`）の利用者に見える変更を含むPull Requestでは、リポジトリ直下で`pnpm changeset`を実行してchangesetを1件追加します。

```markdown
---
"@cl/browser-extension": patch
---

換算カードで長い通貨名が切れないようにしました。
```

## 書き方と対象

- **変更の種類**: 不具合修正は`patch`、機能追加は`minor`、後方非互換な変更は`major`を選びます。
- **説明文**: CHANGELOGとGitHub Releaseにそのまま掲載されるため、利用者が読んで分かる日本語で書きます。
- **`packages/currency`の変更**: 拡張機能のversionを持つのは`@cl/browser-extension`だけです。`packages/currency`の変更が拡張機能の振る舞いを変える場合も、`@cl/browser-extension`のchangesetを書きます。
- **不要な変更**: Worker、CI、文書、テストだけの変更にはchangesetは不要です。
- **利用者に見えない拡張機能コード変更**: リファクタリングやビルド設定整理などで拡張機能のコードを変える場合は、`pnpm changeset --empty`で空のchangesetを追加します（CIを通しつつ、versionとCHANGELOGは変わりません）。

リリース全体の流れは[デプロイとストア公開](../docs/deployment.md#公開手順)にあります。
