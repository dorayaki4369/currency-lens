---
name: currency-lens-development
description: Currency Lens のブラウザ拡張機能、為替レート Worker、通貨検出・換算、設定画面、WXT、Cloudflare Workers、CI/CD、Chrome Web Store／Firefox Add-ons 公開を実装、修正、検証、リリースするときに使います。
---

# Currency Lens Development

Currency Lens の変更先の地図、実装時に踏み抜きやすい制約、テスト観点、検証とリリースの手順をまとめます。
ルートの `AGENTS.md` を前提とし、一般的な TypeScript の設計・実装原則は `software-*` と `typescript-*` の Skill を併用します。

## 最初に確認すること

1. ルートの `AGENTS.md` で共通ルールを確認します。
2. 設計や運用の詳細は正本のドキュメントを参照します。
   - 設計・データフロー・状態管理・CSS: `docs/architecture.md`
   - テスト階層・レビュー用画像・手動確認項目: `docs/design-qa.md`
   - デプロイ・CI・ストア公開・復旧手順: `docs/deployment.md`
3. 変更対象のコード上の正本と落とし穴を [references/architecture-and-contracts.md](references/architecture-and-contracts.md) で確認します。
4. 作業中の差分を確認し、依頼の範囲と重なる変更を把握します。

## 変更先の地図

| 変更する内容 | 変更先 |
| --- | --- |
| 金額検出、曖昧な通貨記号、換算、レート履歴計算、storage、runtime message | `apps/browser-extension/lib/` |
| 選択操作、Lens ボタン、Shadow DOM の換算カード | `apps/browser-extension/entrypoints/content/` |
| Popup の換算画面、レート画面、外観・記号設定、対応通貨一覧 | `apps/browser-extension/entrypoints/popup/` |
| 換算・レート・通貨・レイアウトの共通 UI 部品 | `apps/browser-extension/components/` |
| 設定・レート履歴・チャート色の Zustand ストア | `apps/browser-extension/stores/` |
| 換算金額・レートの表示形式・i18n | `apps/browser-extension/lib/amount-precision.ts`、`lib/i18n.ts`、`lib/rate-format.ts`、`lib/locales/` |
| 通貨コード、記号、補助単位、換算精度 | `packages/currency/` |
| Open Exchange Rates との通信・レスポンス検証 | `packages/oxr/` |
| 公開レート API、R2 保存、履歴集約、静的アセット | `apps/server/` |

## 実装時の注意点

`AGENTS.md` のルールに加え、次を見落とさないようにします。

- **レートの保持と時刻の区別**: レート取得に失敗しても最後に取得できたレートを消しません。提供時刻（`sourceTimestamp`）、取得時刻（`fetchedAt`）、古さ判定（`isStale`）を混同しません。
- **クロスブラウザ互換**: ブラウザ API は Chrome と Firefox の両方で使える WebExtensions API を優先します。
- **通貨追加時のモック同期**: `packages/currency` に通貨を追加したら、`apps/server/scripts/mock-rates.ts` にもその通貨のレートを追加します。Worker は `@cl/currency` に依存しないため、不一致はテストで検出されません。
- **設定スキーマの後方互換**: `browser.storage.sync` の `config` は strict schema で検証します。安易に項目を追加すると旧版が設定全体を既定値へ戻すため、旧版での読み込みを検証するか、別キー（`chartColors` 方式）に分けます。
- **履歴集約形式と E2E seed の同期**: 履歴集約ファイルの形式を変えるときは、`apps/server/test/history-seed.ts` も同じ形式に合わせ、`history-seed.spec.ts` で検証します。
- **Popup ルート変更時の再生成**: `entrypoints/popup/routes` を追加・削除・改名したら、`pnpm -C apps/browser-extension routes:generate` で `routeTree.gen.ts` を更新します。
- **UI 文言・言語追加時の同期**: 機能や UI 文言を変えたら、`apps/browser-extension/store/listing/` と `store/promo-copy.ts` も合わせます。言語を追加するときは、`lib/locales/`、`public/_locales/`、`store/listing/`、`store/amo-metadata.ts`、`store/promo-copy.ts` を一式そろえます。

## 変更の種類ごとのテスト観点

| 変更領域 | 確認する観点 |
| --- | --- |
| 金額の検出 | US／EU／空白区切り、4 桁以上、複数文字の記号、通貨コード、単位・補助単位、部分一致・誤検出除外、曖昧な記号、先頭 1 件制限 |
| storage／message | 正常値、不正値、旧設定の移行、fresh／stale、通信失敗後のレート保持 |
| Worker | R2 の正常／空／破損、OXR の非 2xx／timeout／不正 JSON、Cron 実行、履歴集約の修復・キャッシュ |
| UI | loading、empty、error、success、保存失敗、Escape、外側クリック、focus、キーボード操作、reduced motion、ライト・ダーク表示 |

UI を変更したときは、各コンポーネントのライト・ダーク表示、Popup の設定画面、換算カードを実ブラウザで確認します。
静的な見た目は integration と E2E が `apps/browser-extension/test/__screenshots__/review/` へ保存するレビュー用画像で、ホバーや動きは `pnpm dev` またはビルド済み拡張機能で確認し、崩れがあれば修正して再確認します。

## 検証する

作業中は対象のテストに絞って実行します。

- `pnpm dev` の動作確認は既定のモックレートで行います。`RATE_SOURCE=live` は Open Exchange Rates の API 使用量を消費するため、本物の API との結合確認が必要な場合だけユーザーの了承を得てから使います。
- ローカル Worker へ HTTP で問い合わせるときは、別 worktree の Worker が 8787 番ポートを使っている場合があるため、`pnpm -C apps/server dev -- --port <空きポート>` でポートを指定して起動します。

完了前にリポジトリ直下で次を実行します。

```bash
pnpm check --fix
API_ENDPOINT=https://cl.dryk.net pnpm validate
API_ENDPOINT=https://cl.dryk.net pnpm test:e2e
```

## リリースする

リリースやストア提出に関わる作業では [references/release.md](references/release.md) を読み、ブランチ・Worker・ストア公開の制約と、人間へ引き継ぐ作業を確認します。
外部の状態を実際に確認できない場合は、ローカルで完了した範囲と外部作業待ちを分けて報告します。
