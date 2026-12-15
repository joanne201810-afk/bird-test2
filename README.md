# 世界鳥類圖鑑 · World Birds Atlas

以純 **HTML + CSS + JavaScript**（無 TypeScript、無框架編譯需求）製作的全球代表性鳥類靜態單頁應用程式（Single Page Application）。

## 檔案與圖片資料夾結構

```text
.
├── index.html          # 單頁應用程式主頁面
├── .nojekyll           # 停用 Jekyll，加速 GitHub Pages 靜態部署
├── css/
│   └── styles.css      # 博物館博物誌風格樣式表
├── js/
│   ├── birds-data.js   # 全球 18 種代表性鳥類圖錄資料
│   └── app.js          # Hash SPA 路由、檢索、翼展對照與筆記本邏輯
└── images/
    ├── hero/           # 主視覺標本展示圖
    ├── asia/           # 亞洲鳥種圖片（臺灣藍鵲、丹頂鶴、藍孔雀）
    ├── europe/         # 歐洲鳥種圖片（普通翠鳥、北極海鸚、倉鴞）
    ├── americas/       # 美洲鳥種圖片（鳳尾綠咬鵑、白頭海鵰、五彩金剛鸚鵡）
    ├── africa/         # 非洲鳥種圖片（紫胸佛法僧、鯨頭鸛、蛇鷲）
    ├── oceania/        # 大洋洲鳥種圖片（華麗琴鳥、南方鶴鴕、鴞鸚鵡）
    └── antarctica/     # 南極與極地鳥種圖片（帝企鵝、漂泊信天翁、雪鸌）
```

## GitHub Pages 部署步驟（Deploy from a branch）

1. 將本專案全部檔案推送（push）至 GitHub 儲存庫（例如 `main` 分支）。
2. 前往 GitHub 儲存庫的 **Settings → Pages**。
3. 在 **Build and deployment → Source** 選擇 **Deploy from a branch**。
4. 在 **Branch** 下拉選單選擇 `main`（或您使用的分支）與 `/ (root)` 資料夾，點擊 **Save**。
5. 等待數十秒完成發布後，即可透過 `https://<您的帳號>.github.io/<儲存庫名稱>/` 瀏覽完整網站。
