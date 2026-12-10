<div align="center">

<img src="docs/assets/hero.svg" alt="Vibe Board：真人与 AI 在同一张画板上协作" width="100%">

# Vibe Board

**完全 AI native 的办公协作软件，让真人与 AI 团队从需求接力到交付。**

### 你也厌烦了单调的对话框么？

把需求、团队、AI 岗位和下一次交接，放进同一张看得见的画板。

[**打开 Vibe Board**](https://vibe-board-london-2026.shian493719370.chatgpt.site) · [一分钟体验](#一分钟体验工作接力) · [本地运行](#本地运行) · [English](README.md)

![预览版](https://img.shields.io/badge/status-public_preview-7657e8)
[![AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
![Supabase](https://img.shields.io/badge/powered_by-Supabase-3ecf8e)
![中英文](https://img.shields.io/badge/languages-English_%2B_中文-1677ff)

</div>

![真实产品画面：三阶段项目、连线和七个 AI 岗位](docs/assets/board.jpg)

*真实网页截图，图书角预约是虚构演示材料。*

## 让团队看清，下一步由谁接手

一个好答案之后，还有范围要拍板、成果要制作、质量要验收、材料要交给下游。

Vibe Board 把这条工作接力展开在画板上。真人负责决定，AI 岗位带着项目上下文起草成果；团队确认要传递的内容，再交给下一位。**谁负责、做到哪一步、谁在等谁，都能一起看清楚。**

| 常见的协作卡点 | 画板上能看到什么 |
| --- | --- |
| 需求埋在聊天记录里 | 有编号验收项的任务单 |
| 下一步没有明确负责人 | 项目卡上的真人和 AI 岗位 |
| 交接时丢失上下文 | 确认前可预览的摘要、成果正文和附件 |
| 验收没有共同依据 | 随成果包转交的原任务单 |
| 多人保存互相覆盖 | 保留本机草稿的版本冲突提示 |

## 从需求到交付，在同一张画板里完成接力

**需求与决策 → 执行与协作 → 验收与归档**

- **看见工作。** 浅色点阵画布、项目卡、便签、附件和连线；可以切换看板、时间轴和本周视图。
- **组建 AI 团队。** 业务分析、项目计划、交付制作、协作跟进、独立验收、知识归档和跨项目统筹，各有职责与输出要求。
- **按工作选择模型。** 共用模型连接，支持自动岗位分配与手动指定，显示实际模型 ID。
- **由人确认接力。** 先审阅草稿，再确认传给下游的材料；独立验收员按原任务单逐项核对。
- **用 Supabase 支持团队协作。** 登录、所有者/编辑者/审阅者权限、私有附件、行级权限、讨论、决定、实时通知和版本检查发布。
- **把口头想法变成可执行 Prompt。** 识别意图、选择 Skill、读取指南正文，再展示优化稿、采用的方法与待确认问题。
- **保留你的工作方式。** 中英文、深浅色、点阵后的轻微流动背景、多巴胺岗位配色，以及画笔、便签和贴纸。

<details>
<summary><strong>看看同一组项目的看板视图</strong></summary>

![Vibe Board 按三个交付阶段分组的看板](docs/assets/kanban.jpg)

</details>

## 一分钟体验工作接力

1. [打开公开预览](https://vibe-board-london-2026.shian493719370.chatgpt.site)，第一张画板展示虚构的三阶段流程。首次默认英文，右上角可切换中文并记住选择。
2. 双击左侧需求卡，进入项目房间，查看说明、成员、对话、成果与交接记录。
3. 要实际运行 AI，请先登录、创建或打开云端画板，并在「授权」确认模型调用范围。运行业务分析，检查生成的任务单。
4. 确认任务单，点击通往执行项目的连线，展开交接预览，再确认要传递的材料。
5. 让交付制作依据收到的材料产出成果包，把原任务单一起转交验收员，取得逐项结论。

未登录时也可探索本机画板。真实模型调用取决于部署者配置的连接和额度，详见[配置说明](docs/SETUP.md)。

## 当前版本实际测到了什么

| 验收内容 | 实测结果 |
| --- | --- |
| Supabase 团队协作 | 4 个独立 Auth 账号、12 项集成检查通过 |
| 浏览器中的所有者与审阅者 | 所有者拉取云端画板并确认交接；审阅者能留言、没有发布入口 |
| 真实 AI 交付流程 | 银子和 TideVerse 请求生成任务单、成果包，并按原任务单验收 |
| Skill 驱动的 Prompt 优化 | 意图识别、指南正文读取与指纹、方法、优化稿和待确认问题已核对 |
| 全量网关连接核对 | 173 个网关模型条目、207 项协议检查；109 项通过、94 项 HTTP 错误、4 项超时 |

**目录里有模型，不等于当前凭据一定能调用。** 本轮 84 个模型条目的全部已声明协议通过，1 个部分通过，88 个没有通过的协议。查看[验收说明](docs/VALIDATION.md)和[完整脱敏协议矩阵](docs/model-compatibility.csv)。

当前是公开预览版。公开站的能力库目录更新尚待接通，本机网页接力需要伴侣程序。已下载的附件和缓存旧链接不能立即追回。高级模型能力和所有可选画板工具尚未穷尽验证。[当前边界](docs/VALIDATION.md#current-boundaries)

## 本地运行

使用 Node.js 24 或更新版本。

```bash
git clone https://github.com/shian493719730-art/vibe-board-london-2026.git
cd vibe-board-london-2026
npm ci
npm run build
npm start
```

打开 **http://127.0.0.1:3000**。没有模型密钥也可以使用本机画板；团队协作和真实 AI 调用需要[配置 Supabase 与模型连接](docs/SETUP.md)。

构建产物是 `dist/server/index.js`，本地服务器运行同一份 Worker。凭据通过运行时配置提供，仅由服务端使用。

## 一起改进 Vibe Board

用它跑一次真实交接，把你遇到的卡点写进 [Issue](https://github.com/shian493719730-art/vibe-board-london-2026/issues/new/choose)。欢迎可复现的反馈与贡献，见 [CONTRIBUTING](CONTRIBUTING.md)。如果这个想法对你有用，欢迎 Star，关注后续迭代。

## 许可

[AGPL-3.0](LICENSE)，第三方声明见 [NOTICE](NOTICE)。
