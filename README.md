# Private Kakeibo 静的PWA PoC

GASダッシュボードの警告ヘッダーを避け、Google Drive上の単一スナップショットJSONを静的PWAから読めるか検証するための試作品です。

初期表示は `dummy-snapshot.json` の架空データです。本番フォルダ、実明細、給与ファイルには接続しません。

## できること

- 小遣い残額、今期収支、カテゴリ別集計、明細サンプルの表示
- ホーム画面追加と全画面起動のためのPWAマニフェスト
- アプリ本体のService Workerキャッシュ
- Google Pickerで選んだDriveファイル1件の読み取り
- 前回集計だけを端末にキャッシュし、明細はキャッシュしない表示

Drive接続では `https://www.googleapis.com/auth/drive.file` だけを要求します。Pickerで選んだファイル以外を読むための広いDrive権限は要求しません。

## ローカル確認

このフォルダで静的サーバーを起動します。

```bash
python3 -m http.server 8000
```

ブラウザで `http://localhost:8000/` を開くと、ダミーデータ表示を確認できます。

Service Workerとホーム画面追加の確認には、原則としてHTTPS配信が必要です。

## HTTPSへ置く

画面コードだけを静的ホスティングへ置きます。実データ、DriveファイルID、クライアントシークレットは置きません。

GitHub Pagesを使う場合、リポジトリが非公開でも公開サイト自体はインターネットから見えます。そのため、このPoCのファイルに実データや接続先IDを含めないでください。

### GitHub Pagesへの置き方

1. GitHubに新しいリポジトリを作成する
2. このフォルダの中身をリポジトリのルートへ置く
3. リポジトリの `Settings` → `Pages` を開く
4. `Build and deployment` のSourceを `Deploy from a branch` にする
5. Branchを `main`、フォルダを `/ (root)` にして保存する
6. 表示された `https://<user>.github.io/<repo>/` をiPhone Safariで開く

公開されるのは画面コードと架空のダミーデータだけです。実データは、認可した本人のブラウザがGoogle Driveから直接取得します。

## Google Cloud側の準備

Drive接続を試す場合だけ必要です。

1. Google Cloudプロジェクトを作成する
2. Google Drive APIとGoogle Picker APIを有効化する
3. OAuth同意画面を設定し、自分のGoogleアカウントをテストユーザーに追加する
4. スコープは `drive.file` だけにする
5. Webアプリケーション用OAuthクライアントを作成する
6. 承認済みJavaScript生成元に、配信先のオリジンを登録する
   - 例：`https://<user>.github.io`
   - ローカル確認用：`http://localhost:8000`
7. APIキーを作成し、HTTPリファラーと利用APIを制限する
8. プロジェクト番号をApp IDとして控える

OAuthクライアントID、APIキー、プロジェクト番号は同じGoogle Cloudプロジェクトのものを使ってください。クライアントシークレットはこのPoCでは使いません。

## Drive接続の検証手順

1. `dummy-snapshot.json` を、テスト用Driveフォルダへアップロードする
2. HTTPS配信したPWAをiPhone Safariで開く
3. 「設定」にOAuthクライアントID、APIキー、プロジェクト番号を入力する
4. 「Driveファイルを選択」から、アップロードしたダミーファイルを選ぶ
5. 集計が表示され、バッジが「Drive」になることを確認する
6. Safariの共有メニューから「ホーム画面に追加」する
7. ホーム画面のアイコンから起動し、前回集計が即表示されるか確認する
8. 1時間以上置いて再訪し、「更新」時の認証操作がどれくらい必要か確認する

## スナップショット形式

表示用ファイルは、ファイルIDを変えずに内容だけ上書き更新する想定です。期間ごとに新規ファイルを作ると、Pickerで選び直しが必要になる可能性があります。

最小形式は `dummy-snapshot.json` を参照してください。

- 給与額と収入額はスナップショットに含めません。表示に必要な `balance_jpy` だけを生成側で計算します
- 小遣い予算額と使用額も含めず、`allowance.remaining_jpy` と `allowance.usage_percent` だけを持ちます。予算額があると給与の10%から収入を推定できるためです
- `allowance.remaining_jpy: null` は給与未入力で予算未確定を表し、残額0円とは区別します
- `allowance.remaining_jpy` はマイナスも許容します
- 画面の「金額を隠す」で、集計・カテゴリ・明細の金額をぼかせます
- `transactions` は表示用サンプルです。本番設計では、品目や支払方法をスナップショットへ含めるか別途判断してください
- 端末キャッシュには集計とカテゴリだけを保存し、明細は保存しません

## まだ検証できていないこと

- iPhone Safari／ホーム画面PWAでのGoogle認証の再取得体験
- Pickerで選んだファイルの認可が、内容上書き後も維持されるか
- OAuth同意画面をテスト状態のまま常用できるか
- 本番スナップショット生成側との接続

このPoCは閲覧専用です。Driveへの書き込み、共有設定変更、Apps Scriptのデプロイ変更は行いません。
