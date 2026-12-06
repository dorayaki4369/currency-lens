# Architecture and Contracts（クイックリファレンス）

データフロー全体、設計判断、CSS 方針の正本は `docs/architecture.md`、Worker の詳細仕様は `apps/server/README.md` です。
このファイルには、実装時に参照するコード上の正本と、変更時に壊しやすい契約だけをまとめます。

## コード上の正本

| 契約・データ | 正本のファイル | 変更時の注意点 |
| --- | --- | --- |
| 通貨コード、記号、補助単位、minor unit | `packages/currency/src/index.ts` | 通貨を追加したら `apps/server/scripts/mock-rates.ts` にも追加する |
| OXR レスポンススキーマ | `packages/oxr/src/schema.ts` | Worker が R2 読み出し時にも同じスキーマで再検証する |
| 拡張機能 config／rate cache | `apps/browser-extension/lib/storage.ts` | `config` は strict schema のため項目追加時は後方互換を確認する |
| runtime message | `apps/browser-extension/lib/messages.ts` | 送信前と受信後の両方で検証する |
| `/v1/history` の拡張機能側スキーマ | `apps/browser-extension/lib/rate-history.ts` | Worker と拡張機能で重複しているため両側を同時に変更・テストする |
| 共有設定・履歴・チャート色のストア | `apps/browser-extension/stores/` | Popup と Content Script は別コンテキストでメモリを共有しない |
| Popup 固有の状態 | `apps/browser-extension/entrypoints/popup/stores/conversion.tsx` | 内部ルート切替を越えて保持する状態だけを置く |
| Content Script の一時状態 | `apps/browser-extension/entrypoints/content/hooks/useConversionSession.ts` | マウント期間を越えない状態はストアへ移さない |

## 壊しやすい契約と制約

### 公開 API の互換性

- `/v1/latest` と旧 `/latest` は `base`、`rates`、`timestamp` のみを持つ strict schema として維持します。
- `/v1/history` は `base`、`resolution`、`start`、`rates` のみを維持します。
- どちらもトップレベル項目の追加を含む形の変更は破壊的変更として扱い、新しい route（例: `/v2/latest`）へ分けます。
- 旧 route は対応する配布済み拡張機能が残る間は削除せず、廃止時期は人間が判断します。
- 履歴の集約ファイルはアーカイブから再生成できる派生データです。集約の失敗で最新レートの保存を失敗させません。

### 時刻・表示・解決順

- `sourceTimestamp`: Open Exchange Rates が示すレート提供時刻。鮮度判定の基準。
- `fetchedAt`: 拡張機能が Worker から正常応答を取得した時刻。
- `isStale`: `sourceTimestamp` から現在まで 24 時間以上経過した状態。24 時間経過しても換算は継続します。
- 通貨記号が曖昧な場合は、`symbolOverrides` → ページ locale の地域 → ページの国別ドメイン（`.io` や `.tv` など汎用の ccTLD は `.com.co` のような第 2 レベル下のみ） → ブラウザ locale の地域 → 地域のない locale から推定した地域 → 通貨データの既定値の順で解決します。
- Popup と換算カードの金額は通貨にかかわらず小数点以下 2 桁へ丸めます。1 未満の金額は有効数字 2 桁が残るまで小数の桁を増やし（上限 20 桁、`lib/amount-precision.ts`）、表示幅を超える場合は仮数 2 桁の指数表記に切り替えます。

### 状態同期と競合

- 設定の正本は `browser.storage.sync` で、各 UI インスタンスは runtime message と `storage.onChanged` で同期します。
- `SET_CONFIG` は設定全体を置き換えます。項目単位のマージやリビジョンによる競合検出は行いません。
- チャートの色は `config` ではなく `chartColors` キーに保存し、`SET_CHART_COLORS` で変更した方向だけを重ねて直列保存します。選んだ色は文字色に使わず、軸タグの文字はコントラスト比で白か黒を選びます。
- Popup は開いている間に履歴ストアを 1 つ持ち、換算カードは開くたびに新しく作ります（換算カードの期間と通貨は開くたびに 1 か月・全通貨へ戻る）。

### ローカル開発と E2E の起動経路

- `API_ENDPOINT` は HTTPS または loopback の HTTP のみを許可します。
- `pnpm dev` / `apps/server/scripts/dev.ts` は `RATE_SOURCE` で取得先を切り替えます。

| `RATE_SOURCE` | 取得先 | ローカル R2 |
| --- | --- | --- |
| 未設定、空、`mock` | ループバックのモック OXR（ダミー App ID 使用） | `.wrangler/mock-state` |
| `live` | 本物の OXR（`.env` の `OPEN_EXCHANGE_RATE_APP_ID` 使用） | `.wrangler/state` |

- 上記以外の値を指定するとエラーで停止します。
- E2E は `dev.ts` を使わず、`apps/browser-extension/test/e2e/global-setup.ts` が独自のモックと Worker を起動し、`apps/server/test/history-seed.ts` でローカル R2 へ履歴を書き込みます。
