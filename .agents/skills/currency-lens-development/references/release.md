# Release（Agent が守る制約）

Workflow の挙動は `.github/workflows/`、GitHub の設定はリポジトリの Settings、リポジトリ外での初期設定や障害復旧手順は `docs/deployment.md` が正本です。
このファイルには、リリース関連の作業で Agent が守る条件と禁止事項だけをまとめます。

## ブランチとマージ

- `feature/*` → `develop`、`develop` → `main` のいずれも、必須 CI を通し未解決の conversation をなくしてから **merge commit** で取り込みます。
- **squash merge は使いません**。merge 済みブランチの上に切ったブランチで同じ変更が別 commit として残り、conflict の原因になるためです。

## Worker デプロイ

- Worker のデプロイは `ci.yml` の `deploy Worker` が担当します。Cloudflare Workers Builds の Git 連携は使いません。
- Cloudflare の認証情報は `production` Environment の secret だけに置き、Repository secrets には置きません。
- `OPEN_EXCHANGE_RATE_APP_ID` は Cloudflare Worker secret だけに置きます。
- デプロイ失敗時の復旧は `docs/deployment.md` の「デプロイが失敗した場合」に従います。

## Changesets とバージョン管理

- `package.json` の version、`CHANGELOG.md`、git tag、GitHub Release を手で編集・作成しません（障害復旧で tag を作る例外手順を除く）。
- 拡張機能のコードを変える Pull Request には `pnpm changeset` で changeset を付けます。`packages/currency` の変更が拡張機能の振る舞いを変える場合も `@cl/browser-extension` の changeset を書きます。
- version を上げるときは、`pnpm changeset version` の結果を `develop` への Pull Request にします。

## ブラウザストア提出と掲載資産

- `publish-extension.yml` は `main` への push で `v{version}` の tag がない version だけを提出し、ビルドの成功後に tag と GitHub Release を作ります。提出前の検査を省く手順を作りません。
- `publish-extension.yml` の手動実行は dry-run のみに保ち、本番提出へ切り替える入力を足しません（二重提出防止のため）。
- `build release packages` job が作った同じ ZIP を、Chrome、Firefox、Edge ごとの job が提出します。各ストアの job はビルドだけに依存させ、1つのストアの失敗でほかのストアへの提出と tag 作成を止めません。Edge の secret が未設定の間は提出をスキップします。
- 提出に失敗したストアは、同じ run の「Re-run failed jobs」で出し直します。新しい push で同じ version を提出し直す手順を作りません。
- ストア掲載文と AMO 設定の正本は `apps/browser-extension/store/listing/`、名前と短い説明の正本は `public/_locales` です。AMO の掲載情報は `store/amo-metadata.ts` により提出のたびに上書きされます（Chrome と Edge の詳細説明は人間が dashboard へ反映）。
- 宣伝画像は `render store promo images` job が Actions artifact へ保存します。生成画像をリポジトリへコミットしません。
- UI の文言や機能を変えたら掲載文と `store/promo-copy.ts` も同期します。UI 言語を追加するときは `lib/locales/`、`public/_locales/`、`store/listing/`、`store/amo-metadata.ts`、`store/promo-copy.ts` を一式そろえます。

## 互換性と Firefox sources ZIP

- `/v1/latest` の `base`、`rates`、`timestamp` は後方互換に保ち、項目追加も含めて破壊的変更は新しい route へ分けます。
- Firefox の審査用 sources ZIP に秘密情報を含めず、展開先で `pnpm install --frozen-lockfile` と Firefox 版ビルドが再現できることを確かめます。

## 人間が行うこと（Agent は行わない）

次の作業は Agent が実行せず、必要になった時点で人間へ依頼します。

- R2 bucket と Custom Domain の初回設定
- Cloudflare API token の発行と、`production` Environment への secret 登録
- 各ストアの credentials の取得と、GitHub Actions の Repository secrets 登録
- 各ストアの初回 listing、詳細説明（Chrome・Edge）、宣伝画像、プライバシー項目、公開範囲の設定
- 旧 route の廃止時期の判断（対応する配布済み拡張機能が使われなくなったことを確認したうえで判断）
