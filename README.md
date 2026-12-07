# 有你之後《相遇》

把一隻收容所狗狗帶進你平日作息的 2D 網頁遊戲。選一隻狗、買飼料、安排上班前後的照顧，一天結束後看自己的飼主報告。

線上試玩：https://shelley56744.github.io/xiangyu-game/

狗狗、店家、收容所和品牌都是虛構的。

## 檔案

| 路徑 | 內容 |
|---|---|
| `index.html` | 整個遊戲，HTML、CSS、JavaScript 都在這個檔案 |
| `assets/` | 角色、狗狗、場景、道具與夜景遮罩圖 |
| `tools/` | 測試用工具，不影響遊戲本身 |

## 在自己電腦上試玩

在這個資料夾開終端機：

```bash
python3 -m http.server 8000
```

再用瀏覽器打開 http://localhost:8000 。直接雙擊 `index.html` 的話，部分畫面會因為瀏覽器的本機檔案限制而讀不到圖。

## 改完之後更新網站

```bash
git add -A
git commit -m "寫下這次改了什麼"
git push
```

推上去約一分鐘後，GitHub Pages 會自動換成新版本。

## 測試工具

- `zsh tools/build-test.sh tools/hud-check.html`：產生 `test.html`，多了 `window.__G` 測試掛鉤和一段自動操作腳本。
- `node tools/cdp.mjs "http://127.0.0.1:8000/test.html" shots 1280 800 0 9333`：用 Chrome 無頭模式跑 `test.html`，依腳本要求把截圖存到 `shots/`。第五個參數填 `1` 是模擬手機。
- `tools/street-masks.py`：從 `assets/street.webp` 算出夜晚天空和亮燈窗戶的遮罩（`street_sky.png`、`street_win.png`）。換街景圖時要重跑。
