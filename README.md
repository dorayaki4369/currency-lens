# Currency Lens

Currency Lensは、Webページ上で選択した金額を、登録した通貨へその場で換算するChrome・Firefox向けの拡張機能です。ページの表示は書き換えず、選択箇所の近くに換算カードを開きます。

対応ブラウザはデスクトップ版のChromeとFirefox 140以降です（Firefox for Androidは非対応）。

- [Chrome Web Store](https://chrome.google.com/webstore/detail/currency-lens/njogcdgiffcmekoicidimafmhlicpdha)
- [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/currency-lens)

## 使い方

1. Popupで換算先の通貨を1〜5件登録します。変更は即座に保存されます。
2. Webページ上で`$19.99`や`1,200 JPY`のように金額を含むテキストを選択します。
3. 選択箇所の近くに、登録した通貨での換算金額と国旗が表示されます。
4. その表示をクリックすると換算カードが開き、登録したすべての通貨の換算結果を確認できます。

## 主な機能

- **柔軟な金額の検出**: 通貨記号、通貨コード、各言語の通貨名、`万`・`million`などの単位、`cents`・`銭`などの補助単位、`$10–$20`や`10~20万円`のような価格の範囲を検出します。`$`や`Rs.`のように複数通貨で使う記号は、ユーザー設定、ページ言語、ページの国別ドメイン、ブラウザ言語の順に解釈します。
- **Popupと換算カードでの操作**: Popupとページ上の換算カードのどちらでも、金額や換算元の通貨を書き換えて換算し直せます。換算先通貨の追加、削除、並べ替えも同じ画面で行えます。
- **為替レートの推移グラフ**: 換算画面の各通貨に直近1か月の推移を表示します。「換算｜レート」を切り替えると、1日から1年までのレート推移や複数通貨の変化率を比較でき、上昇・下落の色も設定で変えられます。
- **多言語対応**: 英語、日本語、中国語（簡体字・繁体字）、韓国語、スペイン語、フランス語、ドイツ語、ポルトガル語（ブラジル）の9言語に対応しています。
- **通信失敗時の継続利用**: レートの取得に失敗しても直近のレートで換算を続けます。レートの提供時刻と提供元（Open Exchange Rates）を表示し、提供から24時間以上たった場合は古いレートであることを知らせます。

## プライバシー

選択したテキストは拡張機能の中だけで解析し、外部へ送信しません。サーバーとの通信は為替レートの取得だけで、閲覧中のページの内容は含みません。

設定と為替レートはブラウザ内に保存し、Open Exchange Ratesの認証情報はCloudflare Workerだけが保持します。プライバシーポリシーは <https://cl.dryk.net/privacy>（原本: [`apps/server/public/privacy.html`](apps/server/public/privacy.html)）で公開しています。

## 構成

```text
currency-lens/
├── apps/
│   ├── browser-extension/  # Chrome・Firefox・Edge向けのブラウザ拡張機能（WXT / React）
│   └── server/             # 為替レートを配信するCloudflare Worker（Hono / R2）
├── packages/
│   ├── currency/           # 通貨コード、記号、補助単位、表示桁のメタデータ
│   └── oxr/                # Open Exchange Ratesクライアント
├── docs/                   # 設計、デプロイ、画面品質確認の詳細ドキュメント
├── vite.config.ts          # 整形、lint、型検査、テストの共通設定
└── pnpm-workspace.yaml
```

### 主な技術スタック

| 領域               | 技術                                 |
| ------------------ | ------------------------------------ |
| 拡張機能           | WXT、React、TypeScript、Tailwind CSS |
| レート配信         | Cloudflare Workers、Hono、R2         |
| テスト・開発ツール | Vite+、Vitest、Playwright            |

## クイックスタート

### セットアップ

Node.jsとpnpmのバージョンは[mise](https://mise.jdx.dev/lang/node.html#nvmrc-node-version-and-package-json-support)で管理します（`.node-version`と`package.json`の`packageManager`を参照）。

```bash
mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
```

### 開発サーバーの起動

ルートで次を実行すると、拡張機能とローカルWorkerをまとめて起動します。

```bash
pnpm dev
```

`.env`を用意しなくても動作します。`.env`がない場合、拡張機能はローカルWorker（`http://localhost:8787`）へ接続し、WorkerはOpen Exchange Ratesの代わりにローカルモックのレートを返します。Chrome向けの開発サーバーは`http://localhost:3000/sandbox.html`を自動で開きます。

片方だけ起動する場合は次のコマンドを使います。

```bash
pnpm -C apps/browser-extension dev          # 拡張機能（Chrome）
pnpm -C apps/browser-extension dev:firefox  # 拡張機能（Firefox）
pnpm -C apps/server dev                     # Worker
```

### 環境変数

ローカル開発で接続先やレート取得元を変えるときは、リポジトリ直下の`.env`に書きます（一覧は[`.env.example`](.env.example)）。アプリ配下の`.env`や`.dev.vars`は読み込みません。

| 変数                        | 用途                                                                        |
| --------------------------- | --------------------------------------------------------------------------- |
| `API_ENDPOINT`              | 拡張機能が接続するレートAPIのベースURL（未設定時は`http://localhost:8787`） |
| `RATE_SOURCE`               | ローカルWorkerのレート取得先。`mock`（既定）か`live`を指定                  |
| `OPEN_EXCHANGE_RATE_APP_ID` | Open Exchange RatesのApp ID（`RATE_SOURCE=live`のときだけ使用）             |

`pnpm build`、`pnpm test:e2e`、`pnpm validate`は`.env`を読まないため、`API_ENDPOINT=https://cl.dryk.net pnpm validate`のように環境変数を直接渡します。

## コマンド

ルートで実行します。

| コマンド                        | 用途                                                                                 |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm dev`                      | 拡張機能とWorkerの開発サーバーを起動                                                 |
| `pnpm check`                    | 整形、lint、型検査を実行（`--fix`で自動修正）                                        |
| `pnpm test`                     | unitテストを実行（`pnpm test:unit`と同じ）                                           |
| `pnpm test:coverage`            | unitテストの4指標が全ファイル100%であることを検証                                    |
| `pnpm test:integration`         | 実ブラウザ（Chromium）で結合テストを実行                                             |
| `pnpm test:integration:firefox` | 配置の結合テストをFirefoxで実行                                                      |
| `pnpm test:e2e`                 | 拡張機能をビルドし、Chromiumで主要導線とFirefox審査用ZIPを検証（`API_ENDPOINT`必須） |
| `pnpm build`                    | 拡張機能とWorkerをビルド（`API_ENDPOINT`必須）                                       |
| `pnpm validate`                 | check、coverage、integration、buildを順に実行（`API_ENDPOINT`必須）                  |
| `pnpm store:dev`                | ストア掲載用の宣伝画像をローカルでプレビュー                                         |
| `pnpm store:images`             | ストア掲載用の宣伝画像を書き出し                                                     |
| `pnpm store:video`              | ストア掲載用の説明動画を再撮影                                                       |

## 開発とリリース

通常の開発は`feature/*`から`develop`へのPull Requestで行い、リリース時に`develop`から`main`へ昇格させます。

拡張機能の利用者に見える変更を含むPull Requestには`pnpm changeset`でchangesetを追加します。`pnpm changeset version`で更新したバージョンが`main`に入ると、GitHub Actionsが品質検査とWorkerのデプロイを行ったうえで、Chrome Web Store、Firefox Add-ons、Microsoft Edge Add-onsへ提出し、tagとGitHub Releaseを作成します。

## 詳細ドキュメント

| ドキュメント                                                          | 内容                                                                    |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| [アーキテクチャ](docs/architecture.md)                                | データフロー、データの正本、UI状態管理、信頼境界、失敗時の挙動、CSS設計 |
| [画面品質の確認手順](docs/design-qa.md)                               | テスト3階層の責務、レビュー用画像、UI変更時の手動確認項目               |
| [デプロイとストア公開](docs/deployment.md)                            | GitHub・Cloudflare・各ストアの設定、公開手順、宣伝画像、障害時の復旧    |
| [ブラウザ拡張機能 README](apps/browser-extension/README.md)           | 拡張機能の動作仕様、コード構成、ルート生成、ビルドとZIP作成             |
| [Worker README](apps/server/README.md)                                | レート取得・履歴集約・APIエンドポイント、ローカルモックとライブ切替     |
| [ストア掲載文 README](apps/browser-extension/store/listing/README.md) | 各ストアの掲載文の正本、文字数制限、反映手順                            |
| [Changesets README](.changeset/README.md)                             | changesetの書き方と対象範囲                                             |
