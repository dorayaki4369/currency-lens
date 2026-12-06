# Currency Lens ブラウザ拡張機能

`apps/browser-extension`は、Webページで選択した金額を登録した通貨へ換算するChrome・Firefox・Edge向けの拡張機能です。WXT、React、Zustand、TanStack Router、Tailwind CSS、shadcn/uiで構成しています。

Firefoxの最低対応バージョンは140です。manifestの`data_collection_permissions`（データ収集しないことの宣言）がFirefox 140以降で有効なため、`wxt.config.ts`の`strict_min_version`を合わせています。Firefox for Androidは実機確認が済むまで非対応です。

セットアップと共通コマンドは[ルートのREADME](../../README.md)、データフローと状態管理は[アーキテクチャ](../../docs/architecture.md)にあります。

## 動作仕様

### ページ上の換算

1. Content Scriptが選択テキストから通貨記号・通貨コード・通貨名・補助単位と金額をローカルで検出します。
2. 選択範囲の近くに、先頭の換算先通貨で換算した金額付きのボタンを表示します（未準備時や換算不可時はロゴのみのボタン）。
3. ボタンを押すと、選択範囲で最初に見つかった金額を登録済みの最大5通貨へ換算し、換算カードに表示します。
4. 換算カードでは金額と換算元通貨を書き換えて再換算でき、レート推移グラフへの切り替えや換算先通貨の編集も行えます。

Content ScriptからBackground Scriptへ送るのは金額・換算元通貨コード・換算先通貨コードだけで、選択テキストは送りません。換算は保存済みレートで行うため、選択のたびに外部通信は発生しません。

UIはShadow DOM内に描画するため、ホストページとCSSが干渉しません。ブラウザの設定画面や拡張機能ストアなど、Content Scriptを実行できないページでは動作しません。

### Popup

Popupのトップでは手入力で金額と換算元通貨を指定して換算できます。編集モードでは換算先通貨の追加・削除・並べ替え（ドラッグハンドルまたは上下矢印キー）ができ、変更は`browser.storage.sync`へ即時保存します。画面遷移にはTanStack Routerのメモリ履歴を使い、ルートごとにチャンクを分割します。

ヘッダー右端の設定ボタンから設定一覧を開き、次の詳細画面へ進みます。

- 外観（テーマ、チャートの上昇・下落の色）
- 通貨変換設定（曖昧な通貨記号の解釈）
- 対応通貨一覧（閲覧のみ）
- このアプリについて（バージョン、為替レート提供元、ライセンス、外部リンク）

保存済み設定が旧形式の場合は移行し、検証できない場合は既定値へ戻します。

#### ライセンス一覧の生成

「このアプリについて」では、ビルド先ストア（Chrome Web StoreまたはFirefox Add-ons）のレビューページとオープンソースライセンス画面へリンクします。ライセンス一覧はビルド時に`scripts/about-metadata.ts`が収集します。

- `package.json`の`dependencies`から依存をたどり、各パッケージの`package.json`とLICENSE本文を収録します。
- 開発依存のうち配布物へ含まれるTailwind CSS、shadcn/ui、WXTも一覧に加えます（WXTは配布コードがimportする範囲だけをたどり、範囲が変わると`scripts/about-metadata.spec.ts`で検知します）。
- パッケージ単位の依存をたどるため、`radix-ui`のようにバンドルに含まれる未使用部品のライセンスも含まれます。

### 表示と多言語対応

- 換算後の金額は小数点以下2桁に丸めます。1未満の金額は有効数字が2桁残るまで小数の桁を増やし（`0.0042`、上限は小数20桁）、表示幅に収まらない場合は仮数2桁の指数表記に切り替えます。
- 通貨の選択候補と対応通貨一覧はISOコード昇順、登録済み通貨はユーザー指定の順序を保ちます。
- UIとmanifestの名前・説明は9言語（英語、日本語、中国語簡体字・繁体字、韓国語、スペイン語、フランス語、ドイツ語、ポルトガル語ブラジル）に対応し、未対応言語は英語にします。中国語は`zh-Hant`または台湾・香港・マカオなら繁体字、それ以外は簡体字とし、ポルトガル語は地域を問わずブラジル表記を使います。
- 文言は`lib/locales/`に置き、`en.ts`を基準に型検査とunitテストでキー・プレースホルダーの欠落を検証します。manifest用の`public/_locales/`との一致もunitテストで検証します。
- 通貨名は`Intl.DisplayNames`でUI言語に合わせ、地域名でも検索できます。
- ページ上の換算カードとボタンにはUI言語の`lang`属性を付与し、ホストページ言語による字形や読み上げ言語の食い違いを防ぎます。

### 為替レート

レートの取得はBackground Scriptだけが行います。Workerの`GET /v1/latest`から取得してZodで検証し、`browser.storage.local`へ保存します。インストール時、ブラウザ起動時、Background Script初期化時に不足または期限切れなら取得し、以後は1時間ごとに更新します。

取得に失敗しても最後の正常レートは消しません。提供時刻から24時間以上たった場合は、Popupと換算カードに古いレートであることを表示します。換算できるのは`packages/currency`収録の通貨だけで、Workerが返した未知通貨は無視します。

## コード構成

| パス                                   | 役割                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------- |
| `components/conversion`                | 換算元の編集、換算後一覧、並べ替え、レート日時表示                      |
| `components/currency`                  | 通貨検索、対応通貨一覧、国旗・通貨アイコン、通貨表示                    |
| `components/rates`                     | レート推移グラフ、期間・通貨切り替え、Popupと換算カード共通のレート画面 |
| `components/layout`                    | 画面共通のブランド表示とセクション見出し                                |
| `components/ui`                        | shadcn/uiの基本部品と汎用部品                                           |
| `entrypoints/background.ts`            | メッセージ検証、設定・レート管理、換算、定期レート取得、履歴キャッシュ  |
| `entrypoints/content`                  | 選択範囲監視、金額検出、Shadow DOM内のUI描画                            |
| `entrypoints/popup`                    | Popupルート、手入力換算、レート画面、設定画面                           |
| `lib/currency-detection.ts`            | 通貨コード・記号・単位・補助単位・数値表記の検出                        |
| `lib/messages.ts`                      | プロセス間メッセージのZodスキーマ                                       |
| `lib/rates.ts` / `lib/rate-history.ts` | Worker応答の検証、鮮度判定、換算、履歴スキーマ                          |
| `lib/storage.ts`                       | 設定と最新レートキャッシュの検証・保存                                  |
| `scripts/about-metadata.ts`            | バージョンと依存ライセンスを仮想モジュールとして渡すViteプラグイン      |
| `stores`                               | 設定・レート履歴・チャート色のZustandストアと`browser.storage.sync`同期 |

アプリケーションコードとテストは`@/`（このディレクトリ）で内部モジュールをimportします。Nodeが直接実行する設定・スクリプトとTanStack Routerの自動生成ファイルは、`@/`を使わず実行環境が解決できるパスを使います。

### UI共通部品の方針

- 通貨表示は`CurrencyIdentity`、入力欄装飾は`form-control.css`、カード余白は`Card`が担い、各画面は配置と表示種別だけを指定します。
- Popup見出しとロゴのみのボタンは`AppLogo`経由で`assets/icon.svg`を使います。換算カードにロゴは置きません。
- 選択後のボタンはテーマにかかわらず不透明な濃い背景にし、ホストページ背景が透けないようにします。

相対単位と`px`の使い分けは[CSSの設計方針](../../docs/architecture.md#相対単位とpxの使い分け)にあります。

## ローカル開発

リポジトリ直下で依存を入れ、開発サーバーを起動します。

```bash
pnpm install --frozen-lockfile
pnpm -C apps/browser-extension dev          # Chrome
pnpm -C apps/browser-extension dev:firefox  # Firefox
```

- ルートの`.env`に`API_ENDPOINT`がなければローカルWorker（`http://localhost:8787`）へ接続します。
- Chrome向け開発サーバーは`http://localhost:3000/sandbox.html`を自動で開きます（3000番ポート固定、使用中なら失敗）。
- UI変更時の検証と画面確認は[画面品質の確認手順](../../docs/design-qa.md)に従います。

### Popupルートの変更時

`entrypoints/popup/routes`を追加・削除・改名したら、`routeTree.gen.ts`を再生成します（CIでも差分を検査します）。

```bash
pnpm -C apps/browser-extension routes:generate
```

## ビルドとパッケージ作成

ビルドは`.env`を読まないため、`API_ENDPOINT`を直接渡します。

```bash
API_ENDPOINT=https://cl.dryk.net pnpm -C apps/browser-extension build          # Chrome
API_ENDPOINT=https://cl.dryk.net pnpm -C apps/browser-extension build:firefox  # Firefox
API_ENDPOINT=https://cl.dryk.net pnpm -C apps/browser-extension build:edge     # Microsoft Edge
```

Edge用ビルドはChrome用と機能・manifestが同一ですが、Edge Add-ons掲載前であるため「このアプリについて」にChrome Web Storeのレビューページリンクを出さない点だけが異なります。

ストア提出用ZIPとFirefox審査用ソースZIPは次で作成します。

```bash
API_ENDPOINT=https://cl.dryk.net pnpm -C apps/browser-extension zip
API_ENDPOINT=https://cl.dryk.net pnpm -C apps/browser-extension zip:firefox
API_ENDPOINT=https://cl.dryk.net pnpm -C apps/browser-extension zip:edge
```

ストア提出は`main`へのpushを起点にGitHub Actionsが実行し、ビルド成功後にtagとGitHub Releaseを作成します。初回設定と公開手順は[デプロイとストア公開](../../docs/deployment.md)にあります。
