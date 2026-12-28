# 今晚別睡

2 到 10 人的線上派對遊戲。大家穿著睡衣擠在同一張大床上，誰最後還醒著誰就贏。不用帳號、不用安裝，開房間把連結傳給朋友就能玩，一個人一支手機。

| 小遊戲 | 玩法 |
| --- | --- |
| 半夜偷布丁 | 按住往冰箱走，媽媽開門時要停住 |
| 數羊 | 記住有幾隻羊跳過柵欄 |
| 搶棉被 | 分兩隊，跟著節拍一起拉 |
| 同一個夢 | 選你覺得大家也會選的答案 |
| 關鬧鐘 | 真的響了才能按，看誰最快 |
| 枕頭大戰 | 回合制，所有人同時決定再一起出手 |

人不夠可以加電腦玩家。開房間的人斷線時，會由另一個人接手，遊戲不會中斷。

## 檔案

純靜態網頁，沒有遊戲伺服器。開房間的人的瀏覽器負責算規則，其他人直接連過去（WebRTC），用 [PeerJS](https://peerjs.com) 的免費公用服務配對。

- `src/engine.js`：規則，不碰畫面，可以單獨測試
- `src/net.js`：房間、重新連線、換人接手
- `src/app.js`、`src/style.css`：畫面和操作
- `src/art.js`、`src/sound.js`：角色圖和音效，都是用程式畫、用程式合成
- `tools/build.py`：把 `src/` 包成一個 `index.html`
- `tools/test-engine.cjs`：規則測試，用 `node tools/test-engine.cjs` 執行

## 授權

- PeerJS：MIT
- qrcode-generator（Kazuhiko Arase）：MIT
- 字型 Huninn 粉圓：SIL Open Font License 1.1，由 Google Fonts 載入
