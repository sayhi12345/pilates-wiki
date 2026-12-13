# Pilates Wiki

依肌群、器械與標籤查找 STOTT PILATES 凱迪拉克、塑身機與平衡椅動作，並加入課表。

## 教材與頁碼

動作詳情以繁體中文摘要原書的器材設置、起始姿勢、動作流程、原理與要點。頁碼採用 PDF 頁序。同名動作的呼吸、阻力和次數依各冊分列，完整變化式與安全說明請參閱原書。

| 動作索引 | 原始檔案 | 項目數 |
| --- | --- | ---: |
| [凱迪拉克初級](wiki/exercises/cadillac-beginner-exercises.md) | `凯迪拉克初级.pdf` | 45 |
| [凱迪拉克中高階](wiki/exercises/cadillac-intermediate-advanced-exercises.md) | `凯迪拉克中高级.pdf` | 62 |
| [塑身機初級](wiki/exercises/reformer-beginner-exercises.md) | `a塑身机初级扫描.pdf` | 28 |
| [塑身機中級](wiki/exercises/reformer-intermediate-exercises.md) | `a_普拉提塑身机中级.pdf` | 43 |
| [平衡椅](wiki/exercises/chair-exercises.md) | `平衡椅最终版.pdf` | 56 |

## 更新網站

編輯上表連結的 Markdown，保留原始 OCR 摘錄及既有識別碼。流程每行一個步驟，「準備，吸氣⋯」獨立成行。網站支援粗體、編號與項目清單。

執行 `uv run site/tools/build_data.py` 更新 `site/data.js`，再執行 `uv run -m unittest tests.test_site`。GitHub Pages 入口為 [site/index.html](site/index.html)。
