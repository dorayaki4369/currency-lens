# Currency Lens

Currency Lensは、Webページで選択した金額を、登録した通貨へその場で換算するChrome・Firefox向けの拡張機能です。ページ内の価格は書き換えず、選択した箇所の近くに小さな換算カードを開きます。

対応ブラウザは、デスクトップ版のChromeと、Firefox 140以降です。Firefox for Androidには対応していません。

- [Chrome Web Store](https://chrome.google.com/webstore/detail/currency-lens/njogcdgiffcmekoicidimafmhlicpdha)
- [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/currency-lens)

## 使い方

1. 拡張機能のPopupで、換算後に表示したい通貨を1件以上、最大5件登録します。変更はその場で保存されます。
2. Webページ上で、`$19.99`や`1,200 JPY`のような金額を含むテキストを選択します。
3. 選択範囲の近くに、登録した通貨のうち一番上の通貨での金額が、国旗と一緒に表示されます。選択した金額と同じ通貨が一番上にある場合は、次の通貨で表示します。
4. その表示を押すと換算カードが開き、登録したすべての通貨での金額が表示されます。

ブラウザの設定画面や拡張機能ストアなど、ブラウザが拡張機能の実行を禁止しているページでは動作しません。

## できること

- **金額の検出**: 通貨記号、通貨コード、または「円」「dollars」のような各言語の通貨名を含むテキストから金額を見つけます。「5万円」「5万ドル」「$1.5 million」「5k円」のように、万・億やk、millionなどの単位は、どの通貨の記号、コード、通貨名とも組み合わせて検出します。「2千800万円」「2천800만원」のように千の後に下の桁を続けた金額も読みます。桁区切りは「1,234.56」「1.234,56」「1 234,56」に加えて、スイスの「1'099」、全角の「１，０００」を読み、インド式の「1,24,990」はルピーなど南アジアの通貨の場合だけ読みます。円、ウォン、ドンのように小数を使わない通貨では、「990.000₫」の区切りをページの言語にかかわらず桁区切りとして読みます。「価格は500円です」のように、日本語、中国語、韓国語、タイ語の文に続けて書かれた金額も検出します。「TL」「RMB」「Mex$」「₦」のような各国の略記や、「美元」「新台幣」のような中国語の通貨名も読みます。「$2.189T」のように数字の直後に付けた「T」は兆として読み、「25K」のように数字の直後に付けた1文字の英字は通貨記号として読みません。「SR」「KD」「QR」は、「239.00 QR」のように空白を挟んで金額の後ろに書き、句の終わりにある場合だけ通貨として読みます。「$19<sup>99</sup>」のように小数部を上付きで表示した価格は、上付きの2桁の前に小数点を補って読みます。「56.5%」のような割合、「AUD008」のように0から始まる型番、「(2025 $)」のような括弧内の年は金額として扱いません。「-$517.86M」や「▲1,000円」のような負の金額は換算できないため、符号を落として正の金額として換算せず、検出しません。「billion」は、ページの言語がドイツ語かフランス語なら10の12乗、それ以外なら10の9乗として扱います。「50¢」「25 cents」「99 pence」「50 копеек」「25銭」のような補助単位の金額は、主単位に直して換算します。「$5 and 50 cents」「£3 20p」「150円25銭」「3元5角2分」のように主単位と補助単位を続けて書いた金額は、合わせて1件の金額として扱います。「p」「角」「分」のように短い語や別の意味でも使われる語は、主単位の直後にある場合だけ補助単位として読みます。「500–1 500 ₽」「$10–$20」「$10–20」「10~20万円」のように、`-`、`–`、`~`、`〜`でつないだ価格の範囲は、両端を同じ通貨の1件の金額として読みます。単位や記号が片方の端にしか書かれていない場合は、もう片方もその単位で読みます（「10~20万円」は10万円から20万円）。ただし、単位を付けると上限を超える下限は書かれたとおりに読みます（「5000～2万円」は5,000円から2万円）。両端の通貨が違う場合と、下限が上限より小さくない場合は範囲として扱いません。選択範囲に複数の金額がある場合は、最初の1件を換算します。
- **曖昧な記号の解釈**: `$`や`Rs.`のように複数の通貨で使われる記号は、ユーザー設定、ページの言語の地域、ページのURLの国別ドメイン（`.com.au`や`.no`など）、ブラウザの言語の順に手がかりにして通貨を決めます。`.com`や`.io`のように国を問わず使われるドメインは手がかりにしません。記号ごとの解釈はPopupの設定から変えられます。「¢」と「cents」は`$`の解釈に、「pence」は`£`の解釈に従います。「CAD 50 cents」「€50 cents」のように通貨コードや記号を前に書いた補助単位は、その通貨として読みます。
- **Popupでの換算**: Popupのトップでは、金額と換算元の通貨を自由に入力して換算できます。換算後の通貨の追加、削除、並べ替えも同じ画面でできます。換算後の各通貨には過去1か月のレートの推移を小さなグラフで表示し、押すとその通貨のレート画面を開きます。狭い画面で換算後を編集するときのように、通貨のアイコンとコードを並べる幅が残らない行では、このグラフを省きます。
- **レートの推移**: Popup上部の「換算｜レート」でレート画面へ切り替えると、換算元の通貨を基準にした換算後の通貨のレートを、1日から1年までの期間のグラフで確認できます。すべての通貨の変化率を重ねて比べることも、1通貨のレートと期間中の変化を見ることもできます。上昇は緑、下降は赤で表示します。設定の「外観」で、上昇と下落の色をそれぞれ17色から選べます。選んだ色はPopupと換算カードの両方のグラフに使います。
- **換算カードでの再換算とレートの推移**: ページ上の換算カードでも、換算元の金額と通貨を書き換えて換算し直せます。換算カードにもPopupと同じ「換算｜レート」の切り替え、換算後の各通貨の推移のグラフ、レート画面があり、カードの換算元の通貨を基準にレートの推移を確認できます。期間と表示する通貨は、カードを開くたびに1か月とすべての通貨に戻ります。カードが画面に収まらない高さになるときは、閉じるボタンと切り替えを残して、その下だけをスクロールします。
- **表示**: 選択範囲の近くの表示では、換算後の金額をその通貨の記号と通常の桁数で表します（円なら小数なし）。換算カードでは小数点以下2桁に丸め、表示幅に収まらない場合は指数表記にします。どちらの表示でも、1未満の金額は有効数字が2桁残るまで小数の桁を増やし、「$0.0042」をユーロへ換算した結果を「0.00」ではなく「0.0038」のように表します。範囲は、どちらの表示でも「下限〜上限」の形で、区切りの記号はUIの言語に合わせます。換算カードでは範囲の下限と上限を別々の欄で編集できます。UIは英語、日本語、中国語（簡体字・繁体字）、韓国語、スペイン語、フランス語、ドイツ語、ポルトガル語（ブラジル）に対応し、ブラウザの言語に合わせて切り替えます。
- **ページとの分離**: 換算カードはShadow DOMの中に描画するため、閲覧中のページとCurrency Lensのスタイルは互いに影響しません。
- **レートの出どころ**: 換算結果の下に、レートの提供時刻と、提供元であるOpen Exchange Ratesへのリンクを表示します。
- **レートの保持**: レートの取得に失敗しても、最後に取得できたレートで換算を続けます。レートの提供時刻から24時間以上たった場合は、古いレートであることを画面に表示します。

## プライバシー

選択したテキストは拡張機能の中だけで解析し、外部へ送信しません。拡張機能がサーバーへ送る通信は為替レートの取得だけで、閲覧中のページの内容は含みません。

設定は`browser.storage.sync`、為替レートは`browser.storage.local`に保存します。Open Exchange Ratesの認証情報はCloudflare Workerだけが持ち、拡張機能には含めません。

ストアに掲載するプライバシーポリシーは、Workerが<https://cl.dryk.net/privacy>で配信します。原本は`apps/server/public/privacy.html`です。拡張機能やWorkerが扱う情報を変えたときは、あわせて更新します。

## 開発

### ディレクトリ構成

```text
currency-lens/
├── apps/
│   ├── browser-extension/  # WXTで構築するChrome・Firefox拡張機能
│   └── server/             # 為替レートを配信するCloudflare Worker
├── packages/
│   ├── currency/           # 通貨コード、記号、表示桁のメタデータ
│   └── oxr/                # Open Exchange Ratesのクライアント
├── docs/
│   ├── architecture.md     # データフロー、正本、境界、失敗時の動作
│   ├── deployment.md       # GitHub、Cloudflare、ストア公開の設定
│   └── design-qa.md        # テストの配置と画面の確認手順
├── vite.config.ts          # 整形、lint、テストの共通設定
└── pnpm-workspace.yaml
```

各アプリの詳細は[ブラウザ拡張機能のREADME](apps/browser-extension/README.md)と[WorkerのREADME](apps/server/README.md)にあります。

### 使っている技術

- Node.js 24.11.1、pnpm 11.24.0、TypeScript 7
- Vite+（タスク実行、整形、lint、型検査、テスト）
- 拡張機能: WXT、React 19、Zustand、TanStack Router、Tailwind CSS、shadcn/ui
- Worker: Cloudflare Workers、Hono、R2
- 検証: Zod 4、Vitest 4、Playwright

### セットアップ

Node.jsとpnpmのバージョンは[mise](https://mise.jdx.dev/lang/node.html#nvmrc-node-version-and-package-json-support)で管理します。Node.jsは`.node-version`、pnpmは`package.json`の`packageManager`からバージョンを読みます。

```bash
mise trust
mise install
mise exec -- pnpm install --frozen-lockfile
```

シェルでmiseを有効にしている場合は、以降の`pnpm`コマンドをそのまま実行できます。有効にしていない場合は`mise exec -- pnpm …`で実行します。

### 環境変数

ローカル開発で使う値は、リポジトリ直下の`.env`に書きます。変数名の一覧は`.env.example`にあります。

```dotenv
API_ENDPOINT=http://localhost:8787
RATE_SOURCE=mock
OPEN_EXCHANGE_RATE_APP_ID=your-app-id
```

| 変数                        | 用途                                                                                         |
| --------------------------- | -------------------------------------------------------------------------------------------- |
| `API_ENDPOINT`              | 拡張機能が接続するレートAPIのベースURLです。拡張機能はこれに`/v1/latest`を付けて接続します。 |
| `RATE_SOURCE`               | ローカルのWorkerがレートを取得する先です。`mock`（既定）か`live`を指定します。               |
| `OPEN_EXCHANGE_RATE_APP_ID` | WorkerがOpen Exchange Ratesからレートを取得するためのApp IDです。`live`のときだけ使います。  |

`.env`は必須ではありません。`.env`がない場合、開発サーバーは`API_ENDPOINT`をローカルWorkerの`http://localhost:8787`にして起動し、Workerはモックのレートを返します。モックとOpen Exchange Ratesの切り替えは[Workerのローカル開発](apps/server/README.md#ローカル開発)にあります。

`pnpm build`と`pnpm validate`は`.env`を読みません。ローカルで実行するときは、`API_ENDPOINT=https://cl.dryk.net pnpm validate`のように値を直接渡します。GitHub Actionsでは、CIは本番のURL、ストア提出用のビルドはRepository variableの値を使います。

環境ファイルは、リポジトリ直下の`.env`だけに置きます。アプリ配下に`.env`や`.dev.vars`を置いても、どのコマンドも読みません。`.env.example`と`.dev.vars.example`以外の環境ファイルは、`.gitignore`とCIの検査によってGitへ追加できないようにしています。

AI Agentは、リポジトリ直下の`.env`と`.dev.vars`を読み書きできません。Claude Codeは`.claude/settings.json`の権限とサンドボックス、Codexは`.codex/config.toml`の権限で禁止しています。

### 開発サーバー

拡張機能とWorkerをまとめて起動します。

```bash
pnpm dev
```

Chrome向けの開発サーバーは`http://localhost:3000/sandbox.html`を自動で開きます。片方だけを起動する場合は次のコマンドを使います。

```bash
pnpm -C apps/browser-extension dev          # 拡張機能（Chrome）
pnpm -C apps/browser-extension dev:firefox  # 拡張機能（Firefox）
pnpm -C apps/server dev                     # Worker
```

ローカルのWorkerは、既定ではOpen Exchange Ratesへ接続せず、モックのレートを返します。API使用量を消費しないため、App IDがなくても換算を確かめられます。本物のレートを使う手順とレートを取得し直す手順は[Workerのローカル開発](apps/server/README.md#ローカル開発)にあります。

### コマンド

ルートで実行します。

| コマンド                        | 用途                                                                                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                      | 拡張機能とWorkerの開発サーバーを起動する                                                                                                                       |
| `pnpm check`                    | 整形、lint、型検査をまとめて確認する。`--fix`を付けると自動修正する                                                                                            |
| `pnpm test`                     | unitテストを実行する（`pnpm test:unit`と同じ）                                                                                                                 |
| `pnpm test:integration`         | 実ブラウザで結合テストを実行する                                                                                                                               |
| `pnpm test:integration:firefox` | 配置の結合テストをFirefoxで実行する。Playwrightが管理するFirefoxが必要                                                                                         |
| `pnpm test:coverage`            | unitテストのカバレッジ4指標が全ファイルで100%であることを検証する                                                                                              |
| `pnpm test:e2e`                 | 拡張機能をビルドし、Chromiumへ読み込んで主要な操作を検証する。Firefox審査用のsources ZIPの中身も検証する。`API_ENDPOINT`が必要                                 |
| `pnpm build`                    | 拡張機能とWorkerをビルドする。`API_ENDPOINT`が必要                                                                                                             |
| `pnpm validate`                 | check、coverage、integration、buildを順に実行する。`API_ENDPOINT`が必要                                                                                        |
| `pnpm store:dev`                | ストア掲載用の宣伝画像を`http://127.0.0.1:4310/`でプレビューする。元になるレビュー用画像が必要                                                                 |
| `pnpm store:images`             | ストア掲載用の宣伝画像を`apps/browser-extension/.output/store-images/`へ書き出す。元になるレビュー用画像が必要                                                 |
| `pnpm store:video`              | ストア掲載用の説明動画を撮り直す。Chrome系ブラウザ、libx264付きのffmpeg、`cdn.jsdelivr.net`への接続が必要（[手順](docs/deployment.md#ストア掲載用の宣伝画像)） |

拡張機能のビルドとストア提出用ZIPの作成は、[ブラウザ拡張機能のREADME](apps/browser-extension/README.md#ビルド)を参照してください。

### テストと画面の確認

テストはunit、integration、E2Eの3階層に分け、UI専用のテスト階層は作りません。どの階層で何を検証するか、UIを変更したときに何を確認するかは[画面品質の確認手順](docs/design-qa.md)にあります。

データフロー、設定やレートの正本、CSSの設計方針は[アーキテクチャ](docs/architecture.md)にあります。

## ブランチと公開

通常の開発は`develop`へのPull Requestで行い、リリース時に`develop`から`main`へのPull Requestで昇格させます。`main`へ直接変更を入れることはありません。

`develop`と`main`へのpushとPull Requestでは、GitHub Actionsが`pnpm check`、カバレッジ検証、integration、Firefoxでの配置のintegration、E2E、ビルドを別々のjobとして並列に実行し、unitのカバレッジをPull Requestへコメントします。`main`が更新されると、同じCIがすべてのjobの成功後にWorkerをデプロイします。拡張機能のversionと変更履歴は[Changesets](https://changesets.dev/)で管理します。利用者に見える変更を含むPull Requestには`pnpm changeset`でchangesetを追加し、`pnpm changeset version`で更新したversionが`main`に入ると、Chrome Web StoreとFirefox Add-onsへ提出されてtagとGitHub Releaseが作られます。手順は[デプロイとストア公開](docs/deployment.md#公開手順)にあります。

Cloudflare、R2、Custom Domain、各ストアの初回設定は、リポジトリの外で行う作業です。手順は[デプロイとストア公開](docs/deployment.md)にあります。
