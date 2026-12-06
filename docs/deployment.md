# デプロイとストア公開

品質検査、Cloudflare Workerのデプロイ、ブラウザ拡張機能のストア提出はすべてGitHub Actionsが実行します。Workflowの挙動は`.github/workflows/`、GitHubの設定はリポジトリのSettingsが正本です。この文書では、そこから読み取れない設定の理由、リポジトリ外の初期設定、公開手順、障害時の復旧手順をまとめます。

## GitHubの設定の理由

- **merge commit固定**: `feature/*` → `develop`、`develop` → `main`ともにmerge commitで取り込みます。squash mergeでは、merge済みブランチの上に切ったブランチで同じ変更が別commitとして残り、conflictの原因になるためです。
- **「Require branches to be up to date before merging」は無効**: `main`では昇格のmerge commitが`main`側にだけ作られるため、最新化を必須にすると次の昇格ができなくなります。`develop`でもauto-merge待ちのPull Requestが他のマージのたびに止まらないよう無効にしています。組み合わせで壊れた場合は`develop`へのpush CIと昇格PRのCIで検知します。
- **必須承認数は0**: 単独運用のため0にしています。collaboratorを追加するときは承認数を1以上にし、auto-mergeの扱いも見直します。
- **fork Pull RequestのWorkflow実行は承認必須**: secretは渡りませんが、外部コードでCIを動かす前に内容を確認するためです。
- **`production` Environmentは`main`のみ・承認者なし**: `main`へのマージで自動デプロイしつつ、Cloudflareのtokenを`main`以外のWorkflowから読めなくするためです。
- **ストア用secretはRepository secrets**: 現時点で環境ごとの認証情報や承認者を分けていないためです。代わりに`main`と`develop`のRulesetでWorkflowの書き換えを防いでいます。
- **`API_ENDPOINT`はRepository variable**: 公開URLであり機密ではないため、secretではなくvariableにしています。

## Workflowを変更するとき

外部のActionは`.github/workflows/actions.lock`に記録したcommitで実行します。`uses`を追加・変更したら、[gh-actions-lock](https://github.com/github/gh-actions-lock)の`gh actions-lock`でlockfileを更新し、Workflowと同じcommitに含めます。lockfileは手で編集しません。

## Cloudflareの初期設定

1. R2 bucket `open-exchange-rates-data`を作成します。
2. Worker `currency-lens`に`OPEN_EXCHANGE_RATE_APP_ID`をWorker secretとして設定します（GitHub Actionsへは渡しません）。
3. `dryk.net` zoneがActiveで、`cl.dryk.net`に競合するCNAMEがないことを確認します。Custom Domainは`apps/server/wrangler.jsonc`が正本で、デプロイ時にCloudflareがDNSレコードと証明書を作成します。
4. `Edit Cloudflare Workers`テンプレートからAPI tokenを発行し、対象accountと`dryk.net` zoneだけに権限を絞ります（Workers KV権限は不要）。発行したtokenはGitHubの`production` Environment secretへ登録します。
5. Worker `currency-lens`のSettings → BuildsでGitHubリポジトリと接続していないことを確認します。接続が残っていると二重デプロイになります。

## ストアの初期設定

WXTは既存listingの更新だけを自動化し、初回登録は行いません。Chrome Web Store、Firefox Add-ons（AMO）、Microsoft Edge Add-onsの初回listing、説明、画像、プライバシー項目は各dashboardで手動設定します。

- 掲載文とAMO掲載設定の正本は[ストア掲載文 README](../apps/browser-extension/store/listing/README.md)にあります。AMOの名前・要約・詳細説明・サポート連絡先・既定言語・カテゴリ・タグは提出のたびに正本で上書きされるため、AMOのdashboardでは直接編集しません。
- プライバシーポリシーURLには、Workerが配信する`https://cl.dryk.net/privacy`を指定します（`main`へのマージ後の`deploy Worker`で公開されます）。

### Chrome Web Store APIの認証

Chromeへの提出はChrome Web Store API v2で行います。GitHub ActionsのOIDC tokenをGoogle CloudのWorkload Identity Federationでservice accountの短期access token（有効期限1時間）へ交換する方式とし、長期の認証情報をGitHubへ置きません。tokenを取得できるのはこのリポジトリの`main`から動いたWorkflowだけです。

**Google Cloudとdeveloper dashboardの設定**

- **Google Cloud project**: `currency-lens-503208`（project番号 `428782365118`）。Chrome Web Store API、IAM Service Account Credentials API、Security Token Service APIを有効にします。
- **Service account**: `cws-publisher@currency-lens-503208.iam.gserviceaccount.com`
- **Workload Identity pool / provider**: pool `github`、OIDC provider `currency-lens`（issuer: `https://token.actions.githubusercontent.com`）。
  - attribute mapping: `google.subject=assertion.sub`、`attribute.repository`、`attribute.repository_id`、`attribute.ref`
  - attribute condition: `assertion.repository_id == '1030857063' && assertion.ref == 'refs/heads/main'`（リポジトリ改名や再作成で別リポジトリが通らないようIDで照合）
- **IAM権限**: service accountへ`roles/iam.workloadIdentityUser`を、`principalSet://iam.googleapis.com/projects/428782365118/locations/global/workloadIdentityPools/github/attribute.repository_id/1030857063`に対して付与します。
- **developer dashboard登録**: Chrome Web Store developer dashboardの「サービス アカウント」へservice accountのメールアドレスを登録します（Chrome Web Storeの権限はIAMではなくこの登録で付与されます）。

**GitHub側の変数とsecret**

次の3つは非機密のためRepository variablesに置きます。Google Cloudやdashboard側の設定を変えたら合わせて更新します。

| Repository variable              | 値                                                                                            |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `CHROME_PUBLISHER_ID`            | developer dashboardのPublisher ID                                                             |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/428782365118/locations/global/workloadIdentityPools/github/providers/currency-lens` |
| `GCP_SERVICE_ACCOUNT`            | service accountのメールアドレス                                                               |

拡張機能IDはRepository secretの`CHROME_EXTENSION_ID`に置きます。提出前に`publish Chrome package`の`Require the Chrome publishing settings`が必須項目の欠落を検査します。

### Firefox Add-ons（AMO）

1. addons.mozilla.orgのAPI credentialsからJWT issuerとJWT secretを発行し、GitHubのRepository secretsへ登録します。
2. 更新提出にはmanifestに固定のadd-on IDが必要です。初回登録でIDが決まったら、`apps/browser-extension/wxt.config.ts`の`browser_specific_settings.gecko.id`へ設定してから自動公開を有効にします。

### Microsoft Edge Add-ons

Edge Add-ons APIは公開済み拡張機能の更新だけを受け付けるため、次の初回登録とsecret設定を終えるまで`Publish browser extension`はEdgeへの提出をスキップします。

1. Microsoft accountで[Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd)のMicrosoft Edge programに登録します（無料、個人公開ならaccount typeはIndividual）。
2. 公開中versionのGitHub Releaseから`*-edge.zip`を取得し、Partner Centerの「Create new extension」でアップロードします（Edge用ビルドはChrome Web Storeのレビューページへのリンクを含みません）。
3. 次の項目を入力して提出します。
   - **Availability**: Visibilityは`Public`、Marketsは既定のすべての市場
   - **Properties**: Categoryは`Search tools`、Websiteは`https://github.com/dorayaki4369/currency-lens`
   - **Privacy**: Privacy Policy URLに`https://cl.dryk.net/privacy`を指定し、収集データは選ばずにdisclosureを認証
   - **Store listings**: 言語ごとに`apps/browser-extension/store/listing/description.<言語>.txt`を詳細説明へ貼り付け、ロゴ（300×300推奨）とActions artifactの宣伝画像・タイルを登録
4. 審査（最大7営業日）の間に、「Extension overview」の「Extension identity」からProduct IDを控えます。
5. 「Publish API」で「enable the new experience」を有効にし、「Create API credentials」でClient IDとAPI keyを発行します。
6. Repository secretsに`EDGE_PRODUCT_ID`、`EDGE_CLIENT_ID`、`EDGE_API_KEY`を登録し、`main`から`Publish browser extension`を手動実行してdry-runの`publish Edge package`が通ることを確認します（dry-runは3件の登録有無だけを検証し、値の正しさは本番提出時に検証されます）。

API keyには有効期限があり、期限切れになると`publish Edge package`が401で失敗します。期限が近づいたらPublish APIページで再発行し、`EDGE_API_KEY`を更新します。

## 公開手順

拡張機能のversionとCHANGELOGは[Changesets](https://changesets.dev/)で管理します。`package.json`のversionやgit tagを手で編集することはありません（後述の障害復旧を除く）。

### 通常リリースの流れ

1. 利用者に見える変更を含むPull Requestで、`pnpm changeset`を実行して`.changeset/*.md`を追加します（書き方は[`.changeset/README.md`](../.changeset/README.md)）。`develop`向けPRのCIは、拡張機能のコードを変えたのにchangesetがないと失敗します。
2. リリースするときは、`develop`から切ったブランチで`pnpm changeset version`を実行し、更新されたversionと`apps/browser-extension/CHANGELOG.md`を`develop`へのPull Requestにします。
3. `develop`から`main`へPull Requestで昇格させます。
4. `main`へのpushで`Publish browser extension`が起動します。`v{version}`のtagがまだない場合、`deploy Worker`の成功と公開中APIの互換性を検証したうえで、`build release packages`がChrome・Firefox・Edge用ZIPとFirefox審査用のsources ZIPを作って検査し、Actions artifactの`browser-extension-{run id}`へ保存します。tagが既にあれば何もしません。
5. ビルドが成功すると、`publish Chrome package`、`publish Firefox package`、`publish Edge package`が保存されたZIPをそれぞれのストアへ提出し、並行して`record the release on GitHub`が`v{version}`のtagとGitHub Releaseを作成します（添付は保存した4つのZIP、本文はCHANGELOGの該当節）。3つの提出jobはビルドだけに依存するため、1つのストアが失敗してもほかのストアへの提出とtagの作成は止まりません。Edgeへの提出はsecretが登録されている場合だけ行います（審査通過後に自動公開）。

Repository variableの`API_ENDPOINT`を変えるときは、配布する拡張機能の接続先も変わるため、WorkerのCustom DomainとFirefox審査用の`SOURCE_CODE_REVIEW.md`も合わせて確認します。

### 手動 dry-run

`Publish browser extension`を`main`から手動実行すると、提出を行わずにWorkerとの互換性、credentialの登録漏れ、成果物を確かめるdry-runになります。ChromeはOIDCからaccess tokenを取得して読み取り専用の`fetchStatus`を呼び、認証とIDの連鎖を検証します。FirefoxはAMOからadd-on情報の読み取りまで、Edgeはsecretの登録有無まで、それぞれの提出jobで確かめます。

### 提出が途中で失敗した場合

tagとGitHub Releaseはビルドの成功時点で作成されるため、一部のストアへの提出が失敗しても、次の`main`へのpushで同じversionが全ストアへ再提出されることはありません。失敗したストアは、新しいpushではなく同じrunの再実行で出し直します。

**ストアへの提出失敗**

1. 失敗した提出job（`publish Chrome package`、`publish Firefox package`、`publish Edge package`）のログで原因を確かめ、credentialの期限切れや権限不足などを直します。
2. 同じrunの「Re-run failed jobs」を実行します。失敗したjobだけが再実行され、同じrunのartifactに保存されたZIPとAMO掲載情報を提出します。成功済みのストアへは再提出されません。Edgeは前のversionが審査中の間は新規提出を受け付けないため、審査完了を待ってから再実行します。
3. GitHubはrun開始から30日を過ぎると再実行を受け付けず、artifactも同じ30日で消えます。その場合は、GitHub Releaseに添付された同じversionのZIPを各ストアのdashboardから手動提出します（Firefoxはsources ZIPも添付します）。

**tagとReleaseの作成失敗**

`record the release on GitHub`が失敗するとtagが作られず、そのままでは次の`main`へのpushで同じversionが全ストアへ再提出されてストアに拒否されます。原因を直して同じrunの「Re-run failed jobs」でこのjobを再実行します。再実行できない場合は、ストアの提出状況を確かめたうえで、該当commitへ`gh release create v{version} --target <commit> --notes-file <CHANGELOGの該当節>`でtagとReleaseを作成します（tagを手で作るのはこの復旧時だけです）。

**ビルドの失敗**

`build release packages`が失敗すると、どのストアにも提出されず、tagも作られません。原因を直してPull Requestを通し、`main`への新しいpushで改めて公開します。

## ストア掲載用の宣伝画像と説明動画

### 宣伝画像とプロモーションタイル

提出とdry-runのどちらでも、`render store promo images` jobが1280×800の宣伝画像をUI言語ごとに4枚生成し、Actions artifactの`store-promo-images-{run id}`へ保存します。このjobが失敗してもストア提出とGitHub Releaseは止まりませんが、run全体は失敗表示になるため、提出結果は各ストアの提出jobと`record the release on GitHub`で確認します。

- **生成元**: E2Eが言語ごとに保存するレビュー用画像から切り抜くため、そのversionの実際の画面が反映されます。グラフはE2E起動時にローカルWorkerへ書き込むテスト用履歴で描くため、宣伝画像で換算する通貨を変えるときは`apps/browser-extension/test/e2e/global-setup.ts`の`HISTORY_RATES`にも通貨を足します。
- **ストアへの反映**: 自動化していないため、必要なときにartifactから取り出して各ストアのdashboardで差し替えます（Chrome Web Storeは言語ごとに登録可能、Firefox Add-onsは1組のみ）。
- **ローカルでの編集と確認**: 構成は`apps/browser-extension/store/promo-images.ts`、言語ごとの文言は`apps/browser-extension/store/promo-copy.ts`にあります。変更時は`pnpm test:e2e`でレビュー用画像を作ってから`pnpm store:dev`でプレビューし、`pnpm store:images`で書き出しを確認します（ローカルmacOSではシステムフォント、CIではNoto Sans CJKで描画されます）。
- **プロモーションタイル**: `pnpm store:images`は言語非依存の小タイル（440×280）とマーキー（1400×560）も`promo-tiles/`へ書き出します。Chrome Web Storeではプロモーション画像を言語別に登録できないため、文字を入れず数字と記号だけで構成しています。

### 説明動画

ストア掲載用の説明動画（日本語、28.5秒）は`apps/browser-extension/store/video/currency-lens-intro-ja.mp4`にあり、Chrome Web StoreへYouTubeのURLとして登録します。

- 撮影元は同フォルダの`index.html`と`scene.js`です。`index.html`をブラウザで開くと再生バーでフレームを確認できます。
- 撮り直すときは`pnpm store:video`を実行します（Chrome系ブラウザ、libx264付きのffmpeg、`cdn.jsdelivr.net`への接続が必要）。
- 字幕の対応通貨数は`scene.js`に書いてあるため、対応通貨を増減したときは数値を直して撮り直します。

ストア掲載文の正本と反映手順は[ストア掲載文 README](../apps/browser-extension/store/listing/README.md)にあります。

## デプロイが失敗した場合

`deploy Worker`が失敗したSHAでは、ストアの公開Workflowが停止します。原因を修正したうえで、同じrunの`deploy Worker`を再実行するか、Pull Request経由で`main`へ新しいpushを行います。

再実行できるのは、そのSHAが今も`main`の先頭にある場合だけです。古いSHAでは、古いコードで本番を上書きしないよう`deploy Worker`が失敗する設計になっています。

## 参考資料

- [WXT: Publishing](https://wxt.dev/guide/essentials/publishing.html)
- [Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api)
- [Publish a Microsoft Edge extension](https://learn.microsoft.com/microsoft-edge/extensions/publish/publish-extension)
- [Use the REST API to update an extension (Edge Add-ons API)](https://learn.microsoft.com/microsoft-edge/extensions/update/api/using-addons-api)
- [Cloudflare Workers: GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)
- [Cloudflare API token templates](https://developers.cloudflare.com/fundamentals/api/reference/template/)
