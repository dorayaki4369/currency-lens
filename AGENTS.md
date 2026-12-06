# Currency Lens 開発ガイド

このファイルは、このリポジトリで作業する Agent が常に守るルールです。
詳細な設計は `docs/architecture.md`、画面品質の確認は `docs/design-qa.md`、デプロイと公開は `docs/deployment.md`、作業手順と変更先の地図は `.agents/skills/currency-lens-development/SKILL.md` を参照します。

## プロダクトと対象範囲

Currency Lens は、Web ページ上で選択した金額を、ユーザーが設定した換算先通貨へその場で換算する Chrome・Firefox・Edge 向けの拡張機能です。
金額を選択すると小さなボタンを表示し、クリックすると元のページを書き換えずに換算カードを開きます。
為替レートは Cloudflare Worker が Open Exchange Rates から取得して R2 に保存し、拡張機能へ配信します。

対象は通常の Web ページだけです。
PDF、canvas、フォーム入力、ブラウザ内部ページ、クロスオリジン iframe は対象外です。

## リポジトリ構成と依存方向

| パス                                       | 役割                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------- |
| `apps/browser-extension`                   | WXT、React、TanStack Router、Tailwind CSS、shadcn/ui による拡張機能               |
| `apps/server`                              | Hono、Cloudflare Workers、R2 による公開レート API                                 |
| `packages/currency`                        | 通貨コード、記号、補助単位、表示桁などのメタデータ                                |
| `packages/oxr`                             | Open Exchange Rates のクライアント                                                |
| `.agents/skills/currency-lens-development` | リポジトリ固有の開発・検証・リリース手順（`.claude/skills` はシンボリックリンク） |

依存方向は、拡張機能から `@cl/currency`、Worker から `@cl/oxr` の 2 本だけです。
複数の配備単位で使う予定がない処理を、共有パッケージへ移しません。

## コマンドと環境変数

パッケージ管理には pnpm だけを使い、リポジトリ直下で実行します。
依存を変更したら、`pnpm install --frozen-lockfile=false` で lockfile を同期します。

| コマンド                                                    | 用途                                                                                    |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm dev`                                                  | 拡張機能とローカル Worker を起動                                                        |
| `pnpm check`                                                | 整形、lint、型検査を実行（`--fix` で自動修正）                                          |
| `pnpm test`                                                 | unit テストを実行（`pnpm test:unit` と同じ）                                            |
| `pnpm test:coverage`                                        | unit テストの 4 指標が全ファイル 100% であることを検証                                  |
| `pnpm test:integration`                                     | Vitest Browser Mode（Chromium）で結合テストを実行                                       |
| `pnpm test:integration:firefox`                             | 配置の結合テストを Firefox で実行                                                       |
| `pnpm test:e2e`                                             | 拡張機能をビルドし、主要導線と Firefox 審査用 sources ZIP を検証（`API_ENDPOINT` 必須） |
| `pnpm build`                                                | 拡張機能と Worker をビルド（`API_ENDPOINT` 必須）                                       |
| `pnpm validate`                                             | check、coverage、integration、build を順に実行（`API_ENDPOINT` 必須）                   |
| `pnpm store:dev` / `pnpm store:images` / `pnpm store:video` | ストア掲載用の宣伝画像プレビュー・書き出し・説明動画の撮影                              |

### 環境変数の扱い

- 環境ファイルはリポジトリ直下の `.env` だけに置きます。アプリ配下の環境ファイルを読む経路や、ツールが自動で環境ファイルを探す経路は追加しません。
- 環境ファイルを読むコマンドを追加するときは、`node --env-file-if-exists` のように読み込み先を明示します。
- `pnpm dev` は `.env` がない場合や `API_ENDPOINT` が空の場合、ローカル Worker（`http://localhost:8787`）へ接続します。
- ローカル Worker は、`RATE_SOURCE=live` を指定しない限りローカルモックからレートを取得します。API 使用量を消費しないよう、モックで確かめられる確認はモックで行います。
- `pnpm build` と `pnpm validate` は `.env` を読みません。`API_ENDPOINT` を直接渡します。

## 実装ルール

### コード全般

- 外部入力は境界で Zod により検証し、型アサーションだけで信用しません。ブラウザの storage、runtime message、HTTP response、R2 の JSON はすべて外部入力です。
- 金額検出、換算、鮮度判定、表示形式は純粋関数に寄せ、ブラウザ API、DOM、fetch、R2 は薄い境界に閉じ込めます。
- 回復可能な失敗は判別可能な結果として返し、予期しない失敗だけを境界で捕捉します。
- 関数には役割が分かる短いコメントを書き、コードを逐語的に説明するコメントは書きません。
- 公開する関数をファイルの上に置き、呼び出し順に読み下せる配置にします。

### 拡張機能

- Content Script の UI は Shadow DOM 内に描画し、ホストページへ CSS を漏らしません。
- 選択テキストはローカルだけで解析し、サーバーへ送信しません。
- 金額検出は候補を出現順に返し、画面と Background Script へ渡すのは先頭の 1 件だけにします。
- 換算先通貨の上限は 5 件です。
- アプリケーションコードとテストでは、`@/` を `apps/browser-extension` のルートとして import します。Node が直接起動する設定・スクリプトと自動生成ファイルは、その実行環境が解決できるパスを使います。

## テストと UI 確認

テストは unit、integration、E2E の 3 階層です。
UI 専用やアクセシビリティ専用の階層は作らず、各階層で役割を分担します（詳細は `docs/design-qa.md`）。

- **置き場所**: `apps/browser-extension/components` と `entrypoints/popup/routes` の各対象には、同じディレクトリへ同名の `*.test.tsx` を置き、対象を直接 import して検証します。`apps/browser-extension/test` には共有ハーネス、integration、E2E のみを置きます。
- **命名**: `*.spec.ts(x)` か `*.test.tsx` にし、`*.vitest.ts` のようなツール名を入れません。
- **設定の集約**: テストの設定、コマンド、テスト専用依存はルートの `vite.config.ts`、`playwright.config.ts`、`package.json` に集約し、各パッケージに分散させません。
- **バグ修正**: 再現できる場合は、修正前にバグを再現して失敗するテストを書きます。
- **UI 変更時**: 影響するテストを通し、`apps/browser-extension/test/__screenshots__/review/` のレビュー用画像で静的な見た目を確認します。ホバー、キーボード操作、フォーカス、動きはビルド済み拡張機能または `pnpm dev` で確認します。画像を作るためだけのテストは追加しません。

## Git・リリース・互換性の制約

- **ブランチ**: 通常の作業は `feature/*` から `develop` へ、リリースは `develop` から `main` へ、いずれも merge commit で取り込みます。
- **version と CHANGELOG**: Changesets で管理します。`package.json` の version、`CHANGELOG.md`、git tag、GitHub Release を手で編集・作成しません。拡張機能の利用者に見える変更を含む Pull Request には、`pnpm changeset` で日本語の changeset を追加します。
- **API 互換性**: `/v1/latest` と `/v1/history` の契約は後方互換に保ちます。項目の追加も破壊的変更として扱い、`/v2/latest` のような新しい route に分けます。
- **Agent が行わないこと**: 旧 route の廃止判断、初回のストア掲載、Cloudflare API token の発行と Worker secret の設定、各ストアの認証情報や GitHub Actions の Environment／Repository variables／secrets の設定は人間が行います。

## 作業を終える前に

1. 仕様、設定、コマンド、デプロイ条件を変えた場合は、同じ Pull Request で `README.md`、`docs/`、必要ならこのファイルと Skill を更新します。
2. `API_ENDPOINT=https://cl.dryk.net pnpm validate` を実行し、通ることを確認します。
3. 報告では、実際に検証していない外部の状態を完了済みと書きません。
