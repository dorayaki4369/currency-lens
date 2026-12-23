# Currency Lens Worker

`apps/server`は、Open Exchange Ratesから取得した為替レートを検証してR2へ保存し、ブラウザ拡張機能へ配信するCloudflare Workerです。R2は外部に公開せず、拡張機能には検証済みのレートだけを返します。

セットアップと共通コマンドは[ルートのREADME](../../README.md)、Cloudflareの初期設定とデプロイは[デプロイとストア公開](../../docs/deployment.md)にあります。

## 動作仕様

### レートの取得と保存

Cron Triggerが1時間ごとにOpen Exchange Ratesからレートを取得し、Zodで検証します。検証に通ったレートだけをR2の2か所へ保存します。

1. 提供元時刻をファイル名に含むアーカイブ
2. 最新レートを置く`latest.json`（アーカイブより先に更新しない）

ログにはレートの値やsecretを出さず、保存先、件数、提供元時刻だけを記録します。

### レート履歴の集約

最新レートの保存後、同じCron Triggerで履歴の集約ファイルを更新します。集約ファイルはアーカイブから作り直せる派生データのため、更新に失敗しても最新レートの保存は成功として扱い、エラー名とメッセージだけを記録します。壊れた集約ファイルは次の実行で空から作り直します。

| R2のキー                    | 内容                                                               |
| --------------------------- | ------------------------------------------------------------------ |
| `history/hourly.tsv`        | 直近121時間の1時間ごとのレート（全通貨）                           |
| `history/daily/YYYY-MM.tsv` | UTC各日の最後のアーカイブを終値とした1か月分の日次レート（全通貨） |
| `history/backfill.json`     | 過去日の欠損を遡って埋める巡回処理の次回対象日                     |

**TSV形式の仕様**: 1行目はJSONヘッダー（`{"version":1,"start":...}`または`{"version":1,"month":...}`）、2行目以降は`通貨コード<TAB>[値,...]`です。値は有効数字6桁に丸め、欠損枠は`null`とします。`GET /v1/history`は要求通貨の行だけを解析するため、全通貨のJSONを読むよりCPU時間を抑えられます。

**上限つきの自己修復**: Workers FreeプランのCPU時間・サブリクエスト上限に収めるため、1回の実行では次の範囲で欠損をアーカイブから埋めます（アーカイブ自体がない枠は空のまま、OXRからの過去取得は[Issue #79](https://github.com/dorayaki4369/currency-lens/issues/79)で対応予定）。

- 1時間ごとの欠損枠を最大6件（新しい枠から半分、古い枠から半分を順番に処理）
- 直近3日の終値の欠損
- 365日前までを古い方へ4日ずつ巡回（365日前まで終わったら直近3日より前から再巡回）。現行キー（`2026-11-21T09:00:00.000Z.json`）がなければ旧キー（`latest/{ミリ秒}/USD.json`）も探索

### APIエンドポイント

CORSで許可するのは、Chrome・Firefox拡張機能のoriginからの`GET`だけです。

#### `GET /v1/latest`（および互換用の旧 `GET /latest`）

R2の`latest.json`を再検証し、`base`・`rates`・`timestamp`を返します。`timestamp`はWorkerの取得時刻ではなくOpen Exchange Ratesの提供時刻です。

- **R2が空のとき**: `OPEN_EXCHANGE_RATE_APP_ID`が設定されていれば最初のリクエストで取得・保存して返します（同一インスタンス内の同時リクエストは1回に統合）。
- **エラー時（`503`）**: R2の読み取り・検証に失敗した場合、またはR2が空でsecret未設定・初回取得失敗の場合に`503`を返します。破損データは自動上書きしません。
- 成功した応答はCache APIで5分間キャッシュします（両routeとも`/v1/latest`をキーにし、クエリは無視、`503`はキャッシュしない、キャッシュの読み書き失敗時は無視）。Cron Triggerの更新後、最大5分間は直前のレートを返します。

#### `GET /v1/history?resolution=hourly|daily&symbols=JPY,EUR`

USD基準のレート履歴を返します。`symbols`には重複のない通貨コードを1〜6件、カンマ区切りで指定します。

```json
{
  "base": "USD",
  "resolution": "daily",
  "start": "2025-11-21T00:00:00.000Z",
  "rates": { "JPY": [149.1, null, 149.5] }
}
```

- `hourly`: 現在時刻を含む直近121時間の1時間ごとの系列（`start`は最初の枠の開始時刻）
- `daily`: 当日を含む直近366日のUTC日次系列（各日は最終アーカイブ、最終要素のみ当日最新レート）
- 値のない枠は`null`とし、全枠が欠損している通貨は`rates`に含めません。
- 応答はCache APIで5分間キャッシュします（`symbols`の並び順を正規化してキー化、キャッシュの読み書き失敗時は無視）。
- 不正クエリは`400`、集約ファイルの読み取り・検証失敗は`503`を返します。

### 静的アセット（`/` と `/privacy`）

- `GET /`: Currency Lensの紹介、ストアリンク、レートAPIの案内を載せたランディングページ（`public/index.html`）
- `GET /privacy`: ストア掲載用のプライバシーポリシー（`public/privacy.html`）

どちらもWorkersの静的アセットとして配信するためWorkerコードは実行されません。scriptや外部リソースを含めず、`public/_headers`のContent-Security-Policyで読み込みと埋め込みを禁止しています。配信とヘッダーは`test/static-assets.spec.ts`で検証します。

## ローカル開発

リポジトリ直下で依存を入れ、Workerを起動します。

```bash
pnpm install --frozen-lockfile
pnpm -C apps/server dev
```

`http://localhost:8787`で起動し、本番と同じコードでR2からレートを返します。レートの取得先は`RATE_SOURCE`で切り替えます（`mock`と`live`以外の値を指定するとエラーで停止）。

| `RATE_SOURCE`              | 取得先                                                        | ローカルR2             | API使用量                        |
| -------------------------- | ------------------------------------------------------------- | ---------------------- | -------------------------------- |
| 未設定・空・`mock`（既定） | ローカルモック（`scripts/mock-rates.ts`、提供時刻は現在時刻） | `.wrangler/mock-state` | 消費しない（ダミーApp IDを使用） |
| `live`                     | 本物のOpen Exchange Rates                                     | `.wrangler/state`      | 消費する（`.env`のApp IDを使用） |

本物のOpen Exchange Ratesへ接続するときは、リポジトリ直下の`.env`に設定します（`apps/server`配下の`.env`や`.dev.vars`は読み込みません）。一時的に切り替える場合は`RATE_SOURCE=live pnpm dev`のように指定します。

```dotenv
RATE_SOURCE=live
OPEN_EXCHANGE_RATE_APP_ID=your-app-id
```

### 動作確認と手動Cron実行

```bash
curl --fail-with-body http://localhost:8787/v1/latest
curl --fail-with-body "http://localhost:8787/v1/history?resolution=hourly&symbols=JPY,EUR"
```

ローカルではCronが自動実行されないため、レートを取得し直すときは`--test-scheduled`で有効になっている入口を呼びます（`RATE_SOURCE=live`時はAPI使用量を消費します）。

```bash
curl --fail-with-body "http://localhost:8787/__scheduled?cron=0+*+*+*+*"
```

## 検証とビルド

普段はリポジトリ直下の`pnpm check`、`pnpm test`、`pnpm build`を使います。Worker単体のビルドと型定義生成は次のコマンドです。

```bash
pnpm -C apps/server build
pnpm -C apps/server typegen
```

`typegen`は`wrangler.jsonc`から`worker-configuration.d.ts`を再生成します。R2 binding、変数、互換日を変更したときに実行します。

## デプロイ

Workerは`main`更新時にGitHub Actionsが自動デプロイします。初回設定と障害対応を除き、ローカルから本番へデプロイしません。詳細は[デプロイとストア公開](../../docs/deployment.md)にあります。
