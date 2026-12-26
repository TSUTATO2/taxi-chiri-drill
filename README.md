# 東京タクシー地理ドリル（718問）

旧タクシー地理試験（東京）を参考にした非公式の学習Webアプリ。仕様は [docs/仕様書.md](docs/仕様書.md)。

## 手元で動かす

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

ブラウザで http://localhost:8765/ を開く。チェックモードは http://localhost:8765/?check

## フォルダ構成

- `index.html` … 入口
- `css/style.css` … 見た目（B案：案内標識。ダークモード自動切替）
- `js/engine.js` … 問題の組み立て・採点・記録
- `js/map.js` … 地図（国土地理院 最適化ベクトルタイル＋重ね描き）
- `js/app.js` … 画面（ホーム・問題・結果・チェックモード）
- `courses/<コースID>/data.js` … 問題データ。コースを増やすときはフォルダを追加する
- `check/` … 問題チェック用の Excel（OK／修正／削除）
- `tools/build/` … 問題データを作るスクリプト（下記）

## 記録の保存

- 記録は、使っている端末のブラウザの中（localStorage）だけにあります。サーバーには送りません。
- ホームの「記録を残す」から、ファイルへの書き出しと読み込みができます。読み込みは上書きではなく、今の記録と合わせます。
- `manifest.webmanifest` と `icons/` は、ホーム画面に追加したときの名前とアイコンです。

## 問題データの作り方（tools/build）

1. `spec.py` に出題する交差点・通りの区間・施設を書く（人が決める部分）
2. `q_*.txt` を `overpass.py` で取得（OpenStreetMap の道路・信号/交差点名・施設・区境・放射/環状の登録）
   例：`python -I -X utf8 overpass.py q_roads.txt roads.json`
   （roads_all.json / cands3.json は crossings3.py が作る）
3. `python -I -X utf8 fullroad.py` … 通りの全体（23区＋武蔵野・三鷹の範囲）の道筋を作る
4. `python -I -X utf8 build_data.py` … 座標・区・道筋・放射/環状の番号・地図の目印・誤答を自動で付けて course_out.json と report.txt を作る
5. `python -I -X utf8 gen_datajs.py <data.jsの場所>` … アプリ用データを書き出す
6. `node dumpq.js <プロジェクトの場所>` → `python -I -X utf8 gen_xlsx.py <xlsxの場所>` … チェック用 Excel を作る

チェック結果の CSV（check*.csv）を build フォルダに置くと、OK の問題は状態が「OK」になる。
確認済みの問題は `frozen.json` の内容をそのまま使う（候補を増やしても選択肢・目印が変わらない）。確認済みの問題を直すときは frozen.json からその問題を消してからビルドする。`cands_more.json` は大通り1本に面した有名交差点などの追加候補。`gen_xlsx.py <xlsx> unchecked` で未確認の問題だけの Excel を作れる。
取得したデータ（json）は大きいので置いていない。作り直すときは 2 からやり直す。

## 出典

- 地図：国土地理院（最適化ベクトルタイル）
- 交差点の位置・道路の道筋・地図の目印・区境・放射/環状の番号：© OpenStreetMap contributors（ODbL）
