# v1.0.10〜v1.0.19 — fork 統合リリースノート

生成日: 2026-11-29

上流 [`kuraneko1/dsh-mobile-maxxing`](https://github.com/kuraneko1/dsh-mobile-maxxing) の
`v1.0.9` から、`Seduce0068/dsh-mobile-maxxing` の `v1.0.19` までの差分をまとめたノートです。
各項目の末尾に根拠コミット（`git log` のハッシュ）を記載しています。全タグの日付は
`2026-11-29` です（各コミットの日付は `2026-11-28`〜`2026-11-29`）。

上流 v1.0.9 以前の変更は [v1.0.9 リリースノート](RELEASE-NOTES-v1.0.9.md) と
[v1.0.0 リリースノート](RELEASE-NOTES-v1.0.0.md) を参照してください。

---

## 変更の全体像

| 領域 | 内容 | 反映版 |
| --- | --- | --- |
| 通知 | goal の中間ラウンドのバナー・Push 抑制 | v1.0.10 |
| ローカル設定 | セッション一覧のページングと実行中アニメ設定の復元 | v1.0.10 |
| モバイル UX | standalone phone の pull-to-refresh とターンレール再表示 | v1.0.10 |
| PWA | 静的シェルだけ anonymous 配信 | v1.0.10 |
| 配布 | プラグイン更新 URL を fork へ変更 | v1.0.10 |
| モバイル UX | ターンレールの左右切替（端末別設定） | v1.0.11 |
| 配布 | 設定画面の更新リンクを fork へ変更 | v1.0.12 |
| 互換性 | `requestRejection` 不在時の更新チェック 503 を修正 | v1.0.13 |
| モバイル UX | 右側ターンレールの位置を端末の縁へ寄せる | v1.0.14 |
| PWA | SW ビルドを更新し v1.0.14 クライアントをインストール済みアプリへ届ける | v1.0.15 |
| 互換性 | `requestRejection` 不在時の Push 登録を許可 | v1.0.16 |
| PWA | Push 登録修正を反映する SW ビルド更新 | v1.0.17 |
| モバイル UX | プライベートモードでターンレール DOM と状態を同期 | v1.0.18 |
| 通知 | 既読セッションの sticky プッシュバナーを閉じる | v1.0.19 |

---

## v1.0.10（2026-11-29）

上流 v1.0.9 をベースに、fork 固有の挙動を一度に取り込んだ版です。

### Goal の中間ラウンドを通知しない

- Goal が automatic に進めるラウンドは `user/message` の `source.kind === "goal"` を
  セッションのマーカーとして記録し、対応する `turn/end` のアプリ内バナーと Web Push を
  両方抑制します。通常の人間のメッセージが来るとマーカーを消し、手動ターンは通知します。
- クライアント側は Goal プロジェクションの `phase === "active"` かつ
  `roundsStarted > 0` を中間ラウンドとして判定し、バナー生成をスキップします。
  Goal を `phase: "complete"` にする最終ラウンドは完了通知として残します。

根拠: `db2c6b9` (`fix(notify): suppress in-app banner and push for intermediate goal rounds`)

### セッション一覧のページングと実行中アニメ設定の復元

- 「セッションをさらに表示」の1回あたりの件数を端末別設定（既定 150、20〜1000）として
  復元しました。2回目以降は20件ずつ追加します。
- 稼働中セッションのアニメを無効化する設定（`runningAnimation`）も端末別に復元しました。
  いずれも `localStorage` に保存し、共有設定は書き換えません。
- ページングのテストハーネスをローカル既定の150行に揃えています。

根拠: `bdff827` (`feat(local): restore session paging and running-anim settings on top of goal notification fix`)、
`867abaa` (`test: align paging harness with local 150-row default`)

### standalone phone の pull-to-refresh とターンレール再表示

- `data-dsh-mobile-maxxing="standalone"` の phone で、上端からの引っ張り更新を復活。
  縦方向のみ `overscroll-behavior-y: auto` を許可し、横方向の抑制は維持します。
  `100dvh` グリッドと `overflow: hidden` は変更しません。
- 上流が 900px 未満で非表示にするターンレールを、standalone phone に限って
  スロット直下の `nav` にマッチさせて再表示します。

根拠: `e7b696c` (`fix(mobile): restore pull-to-refresh and turn rail on standalone phones`)

### PWA シェル静的アセットだけ anonymous

- manifest / `sw.js` / アイコンなどの静的シェルは、セッション Cookie が無い cold launch でも
  取得できるよう `auth: "anonymous"` で登録します。
- 会話データ・`/api`・更新確認ルートは認証必須のままです。

根拠: `259799c` (`fix(pwa): allow anonymous access to shell assets for cold launch`)

### 配布元を fork へ変更

- `package.json` の `repository` / `homepage` / `bugs` と、ホスト側の自動更新 URL・
  `RELEASE_URL` / `RELEASE_API` を `Seduce0068/dsh-mobile-maxxing` に変更しました。

根拠: `e33a5bc` (`chore: point plugin updates at the fork`)

---

## v1.0.11（2026-11-29）

### ターンレールの左右切替

- 設定 →「モバイル」→「表示」に「ターンレールの位置」（左／右）を追加しました。
- 値は `dsh-mobile-maxxing:turn-rail-side` として端末の `localStorage` に保存し、
  ルートの `data-rdsh-turn-rail` 属性経由で CSS のアンカーを切り替えます。
  既定は `left` で、共有設定や PC には影響しません。

根拠: `b7d87ae` (`feat(mobile): let device settings flip the turn rail to the right`)

---

## v1.0.12（2026-11-29）

### 設定画面の更新リンクを fork へ変更

- 更新ダイアログに表示するリリース URL を `Seduce0068/dsh-mobile-maxxing/releases` に
  統一しました。上流リンクのままでは未修正ビルドへ案内してしまうためです。

根拠: `6aa76ac` (`fix(pwa): point the settings update link at the fork`)

---

## v1.0.13（2026-11-29）

### `requestRejection` 不在時の更新チェック 503 を修正

- 新しい DSH ランタイムには `connection.requestRejection` がありません。旧実装は
  メソッドが無い場合に更新チェックへ常に 503 を返していました。
- メソッドが存在するときだけ拒否判定を行い、存在しないときは webServer ルートの
  Peer 認証に委ねます。

根拠: `f994d9f` (`fix(update): tolerate runtimes without requestRejection`)

---

## v1.0.14（2026-11-29）

### 右側ターンレールを端末の縁へ寄せる

- `right: 12px` に変更し、左側と同じ見え方になるよう調整しました。

根拠: `c388c0d` (`fix(mobile): move the right turn rail closer to the edge`)

---

## v1.0.15（2026-11-29）

### SW ビルドを更新

- v1.0.14 のクライアント変更がインストール済みアプリへ届くよう、サービスワーカーの
  ビルドを進めました。

根拠: `1f1a089` (`fix(pwa): bump SW build so 1.0.14 client reaches installed apps`)

---

## v1.0.16（2026-11-29）

### `requestRejection` 不在時の Push 登録を許可

- Push 登録ガードにも v1.0.13 と同じ互換処理を適用しました。
  メソッドが無いランタイムでも登録を拒否しません。

根拠: `8669231` (`fix(push): accept push registration on runtimes without requestRejection`)

---

## v1.0.17（2026-11-29）

### Push 登録修正を反映する SW ビルド更新

- v1.0.16 の修正をインストール済みアプリへ届けるため、サービスワーカーを更新しました。

根拠: `f9eca04` (`fix(pwa): bump SW build for push registration fix`)

---

## v1.0.18（2026-11-29）

### プライベートモードでターンレール DOM と状態を同期

- `localStorage` が書けない環境でも、保存済みの向きと DOM 属性がずれないようにしました。

根拠: `43b2307` (`fix(mobile): keep turn rail DOM in sync with state in private mode`)

---

## v1.0.19（2026-11-29）

### 既読セッションの sticky プッシュバナーを閉じる

- セッションを開いて未読状態が消えたとき、クライアントが Service Worker へ
  `dsh-mobile-maxxing:dismiss-session` を送り、そのセッションの `requireInteraction`
  バナーだけを閉じます。タグは `dsh-mobile-maxxing:<sessionId>` で、他のセッションには
  影響しません。
- 表示中のセッションだけが対象で、まだ回答待ち（`pendingInteraction`）のセッションの
  バナーは残します。

根拠: `669f9d4` (`feat(pwa): dismiss sticky push banner when its session is read`)

---

## 配布・ドキュメント

- 版付き tarball URL は `scripts/pack-all.mjs` が README / USAGE をパック前に書き換えます。
  v1.0.19 以降は `Seduce0068` の URL を生成し、上流 `kuraneko1` の版付き URL も
  検出して上書きします（クレジットとしての上流言及は残します）。
- `scripts/install-mobile-bundle.mjs` の既定 baseURL と Git spec も `Seduce0068` です。
- fork 固有の挙動は各 README と
  [USAGE.ja.md](packages/dsh-mobile-maxxing/docs/USAGE.ja.md) /
  [USAGE.en.md](packages/dsh-mobile-maxxing/docs/USAGE.en.md) /
  [USAGE.zh-CN.md](packages/dsh-mobile-maxxing/docs/USAGE.zh-CN.md) に記載しています。
