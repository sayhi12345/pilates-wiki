---
name: Pilates Wiki 教練工作台
description: 以 Notion 的筆記與分類方式查閱器械動作，用 Cal.com 式時間摘要編排課程。
colors:
  canvas: "#ffffff"
  sidebar: "#f8f8f7"
  ink: "#191918"
  body: "#353431"
  muted: "#67655f"
  line: "#e8e7e4"
  primary: "#191918"
  selected: "#eae9e6"
  highlight: "#ffedb9"
  warning: "#83410b"
typography:
  body:
    fontFamily: "Inter, PingFang TC, Noto Sans TC, Microsoft JhengHei, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.65
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
---

# Pilates Wiki 教練工作台

教練查動作時需要辨認器械、教材頁碼與口令。編排課程時需要同時看見動作順序、已安排的分鐘數與課程目標。

## 字型與字重

- 英文與數字使用 Inter。繁體中文優先使用蘋方繁（PingFang TC），裝置沒有蘋方繁時使用 Noto Sans TC，再依序回退至微軟正黑體與系統無襯線字型。
- 內文與英文副標題使用 400，操作按鈕使用 500，標題、選取狀態、呼吸提示、課程總時長與倒數使用 600。

## 動作索引與筆記

- 暖灰工作區放置功能切換、目前課表動作數與總時長。白底清單列出縮圖、中英文名稱、來源及頁碼。點選名稱查看詳情，按右側加號直接排入課程。
- 詳情以動作名稱為標題，英文為副標題。教材與標籤使用對齊的欄位名稱，摘要左側加上短直線。原圖等比例顯示，圖說保留頁碼和圖序。
- 以「章節」選單跳轉至當前動作的各節。桌機並排顯示器材設置與起始姿勢，空間不足時改為上下排列。
- 內文使用 16px 和 1.65 倍行高。呼吸提示使用粗體與淡黃底線。「準備，吸氣⋯」獨立成行，下一行才開始動作。

## 排課與上課

- 使用黑色實心按鈕標示「加入課表」與「開始上課」。次要操作使用淺色邊框。標籤可用淡紫與杏色，排課提醒另附明確文字。
- 摘要列出課程名稱、目標分鐘、動作數、總時長與進度。時間採等寬數字。若有動作尚未填時間，先提示待填項數。未設目標時隱藏進度條。
- 課程播放以倒數和高對比控制列為主。列印時隱藏工作區、表單和操作按鈕。

## 響應式行為

| 視窗 | 動作索引 | 排課表 |
| --- | --- | --- |
| 921px 以上 | 左側工作區、中間清單、右側筆記可分別捲動 | 左側編排動作，右側固定時間摘要與分析 |
| 920px 以下 | 頂部切換功能，抽屜篩選肌群與標籤，詳情全螢幕閱讀 | 摘要放在清單上方，底部保留課表與預覽切換 |

驗收時測試 320、375、768、921、1280 和 1440px。檢查鍵盤焦點、章節跳轉、手機觸控範圍、加入課表、修改時間、預覽與播放。頁面不得整體橫向溢出。

設計參考包括 [Notion 風格分析](DESIGN-notion.md) 和 [Cal.com 介面分析](https://github.com/VoltAgent/awesome-design-md/blob/main/design-md/cal/DESIGN.md)。實際樣式定義在 [site/styles.css](site/styles.css)。
