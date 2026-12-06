# ストア掲載文

Chrome Web Store、Firefox Add-ons（AMO）、Microsoft Edge Add-onsに掲載する文言と設定の正本です。AMOの掲載情報はリリースのたびに正本で上書きされるため、AMOのdashboardで直接編集しません。

## 正本と反映方法

| 掲載項目                                   | 正本                                                             | Chrome Web Store         | AMO              | Edge Add-ons                 |
| ------------------------------------------ | ---------------------------------------------------------------- | ------------------------ | ---------------- | ---------------------------- |
| 名前                                       | `public/_locales/<言語>/messages.json`（`extensionName`）        | 提出時にmanifestから反映 | 提出時に自動反映 | 提出時にmanifestから反映     |
| 短い説明（要約）                           | `public/_locales/<言語>/messages.json`（`extensionDescription`） | 提出時にmanifestから反映 | 提出時に自動反映 | 提出時にmanifestから反映     |
| 詳細説明                                   | `description.<言語>.txt`                                         | dashboardへ手動貼り付け  | 提出時に自動反映 | Partner Centerへ手動貼り付け |
| AMOの既定言語・カテゴリ・タグ・サポートURL | `amo.json`                                                       | 対象外                   | 提出時に自動反映 | 対象外                       |
| AMOのサポート用メールアドレス              | `apps/server/public/privacy.html`の`mailto:`リンク               | 対象外                   | 提出時に自動反映 | 対象外                       |

### AMOへの自動反映の仕組み

リリース時、`Publish browser extension`が`../amo-metadata.ts`で正本からAMO用のJSONを生成し、`wxt submit --firefox-amo-metadata-file`で送信します。

- **言語マッピング**: `_locales`のディレクトリ名（`en`、`ja`、`zh_CN`、`zh_TW`、`ko`、`es`、`fr`、`de`、`pt_BR`）を`AMO_LOCALES`でAMOの言語コードへ対応させます（英語は`en-US`、地域なしのスペイン語はAMOにないため`es-ES`・`es-MX`・`es-AR`・`es-CL`すべてへ展開）。
- **サポート連絡先**: メールアドレスとURLは言語非依存のため`en-US`と`ja`に同じ値を入れます。AMOは翻訳項目に既定言語の値がないと更新全体を拒否するため、既定言語を`SUPPORT_LOCALES`に含めます。メールアドレスはプライバシーポリシーとの食い違いを防ぐため`privacy.html`の`mailto:`リンクから読み取ります。

### 自動検査（`listing.spec.ts`）

`listing.spec.ts`が次の項目を検査します。

- 名前・短い説明の文字数、要約にURLが含まれないこと
- 詳細説明のプライバシーポリシーリンクとEdgeの文字数範囲（250〜10,000文字）
- `_locales`の全言語に掲載文が存在すること（Edgeはパッケージに含まれる全言語の詳細説明を要求するため、言語追加時は掲載文も同時に追加）
- `amo.json`のカテゴリとタグがAMOの許可値であること、既定言語にサポート連絡先があること

## 文言を書くときのルール

- 最初の1文で「何ができるか」を述べ、「currency converter」「通貨換算」などの検索語は機能説明として自然に入る範囲にとどめます（キーワードの羅列は各ストアで禁止）。
- 実装にない機能や、「リアルタイム」「最速」のような誇張は書きません。
- 詳細説明はプレーンテキストで書きます。Chromeは書式を解釈せずAMOは一部のMarkdownを解釈するため、見出し行・番号付き手順・`-`の箇条書きだけを使い、ブロック間を空行で区切ります。

## 各ストアの文字数制限とポリシー

| 項目     | Chrome Web Store                   | AMO                         | Edge Add-ons                                  |
| -------- | ---------------------------------- | --------------------------- | --------------------------------------------- |
| 名前     | 75文字（manifestの`name`）         | 50文字                      | manifestの`name`（上限記載なし）              |
| 短い説明 | 132文字（manifestの`description`） | 250文字、URL不可            | manifestの`description`（上限記載なし）       |
| 詳細説明 | 制限検査なし                       | 制限検査なし                | 250文字以上10,000文字以下                     |
| カテゴリ | dashboardで選択                    | 2つまで（1つで足りれば1つ） | Partner Centerで1つ選択                       |
| タグ     | なし                               | 10個まで（AMO定義語のみ）   | 検索語（任意）7個まで、各30文字・合計21語まで |

Edge Add-onsのカテゴリは、Chrome・AMOと同じ検索ツール系の`Search tools`を選びます。公式文書に一覧がないため、[Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/Microsoft-Edge-Extensions-Home)（2026-11-23時点）の12カテゴリ（Accessibility、Blogging、Communication、Developer tools、Entertainment、News & weather、Photos、Productivity、Search tools、Shopping、Social、Sports）から選定しています。

AMOのタグは`https://addons.mozilla.org/api/v5/addons/tags/`の一覧から選び、一覧が変わったら`listing.spec.ts`の写しも更新します。

## 反映手順

1. Pull Requestで正本ファイルを変更します（詳細説明や`amo.json`だけの変更はchangeset対象外のため、単独ではリリースされません）。
2. 次のリリースでAMOの掲載情報は自動更新されます。
3. リリース後、Chrome Web Storeのdeveloper dashboardとEdgeのPartner Centerで、言語ごとの詳細説明へ`description.<言語>.txt`を貼り付けます。

AMOへの掲載情報送信は、Firefox新バージョンのアップロード・検証後、version作成の直前に走ります。送信に失敗してFirefoxの提出だけが止まった場合は、[デプロイとストア公開](../../../../docs/deployment.md#提出が途中で失敗した場合)の復旧手順に従います。

## 出典

- **Chrome Web Store**: [Manifest - name](https://developer.chrome.com/docs/extensions/reference/manifest/name) / [Manifest - Description](https://developer.chrome.com/docs/extensions/reference/manifest/description) / [Creating a great listing page](https://developer.chrome.com/docs/webstore/best-listing)
- **Firefox Add-ons（AMO）**: [Creating an appealing add-on listing](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/) / [Add-ons API: Edit](https://mozilla.github.io/addons-server/topics/api/addons.html#edit) / [Tags API](https://mozilla.github.io/addons-server/topics/api/tags.html) / [Categories API](https://mozilla.github.io/addons-server/topics/api/categories.html) / [addons-server `MAX_TAGS`](https://github.com/mozilla/addons-server/blob/master/src/olympia/constants/base.py)
- **Microsoft Edge Add-ons**: [Publish a Microsoft Edge extension](https://learn.microsoft.com/microsoft-edge/extensions/publish/publish-extension)
