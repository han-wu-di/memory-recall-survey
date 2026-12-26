# 词语记忆挑战

<p align="center"><img src="public/memory.webp" width="480" alt="漫画大脑发起记忆挑战"></p>

给人第二次回忆的机会时，看到“动物”“乐器”这样的类别名，能不能帮助他们想起更多漏掉的词？这份中文网络问卷用两轮回忆、随机分组和一次简短的口算任务来检验这个问题。

**快速试填**　下载 [ZIP 压缩包](https://github.com/han-wu-di/memory-recall-survey/releases/latest/download/memory-recall-survey.zip) 并解压，直接用浏览器打开 [offline/index.html](offline/index.html)。离线版可切换实验分支、逐页检查题目和查看计分明细，回答不会上传。仓库包含题库和答案，正式招募时请给参与者发送你部署的问卷地址。

## 实验流程

| 环节 | 参与者要做的事 | 时间上限 |
| --- | --- | --- |
| 记词 | 看 10 个常用词，共 5 类，每类 2 个 | 25 秒 |
| 口算 | 判断三道简单加减法的对错 | 15 秒 |
| 第一轮回忆 | 写出能想起的原词，顺序不限 | 60 秒 |
| 第二轮回忆 | 补写上一轮遗漏的原词。A 组无提示，B 组看到类别名 | 40 秒 |

三道口算答齐后可提前继续，15 秒到时会自动翻页，漏答会标记复核。其他计时页随时可以点“下一步”。系统记录实际用时与翻页方式。

手机端可以连写双字词，也可以用空格、标点或换行分隔。输入后可一键插入顿号。空框点“想不起来”或“没有补充”会记为“无”并翻页。有回忆栏留空时才询问原因。

主要指标为第二轮新增的正确词数。同一轮重复填写只计一次，第一轮已写对的词不再计入第二轮新增数。连写的偶数个汉字按两字切分，例如“苹果梨子熊猫”计对“苹果”和“熊猫”。混有表外词的连写、奇数串等会标记复核。后台按组汇总，导出的原始回答可用于复核自动分词。

提交页的“你领先了 XX% 的挑战者”是按两轮累计正确词数生成的趣味反馈。每个分数对应独立区间，在区间内随机取整数。例如 8 词为 83%～91%，9 词为 92%～97%，10 词为 98%～99%。第一份答卷也有百分比，同一份答卷重试结果不变。该数字与其他答卷无关，不写入答卷、统计或 Excel。

## 在线版

| 地址 | 用途 |
| --- | --- |
| `/` | 正式填写，默认收满 60 份停收 |
| `/pilot` | 预测试，默认收满 10 份停收，单独统计 |
| `/admin` | 研究者查看汇总、设置收卷目标、暂停收卷及导出 Excel |

正式和预测试分开随机分组。每 4 次开始中有 2 次 A 和 2 次 B，顺序随机。中途退出也占用一次分组位置，所以两组最终提交数可能不同。离线试填可单独指定分组。

工作簿包含分组汇总、原始回答、计分明细和填写说明。新版为 10 词 3 题。历史 16 词版、10 词 2 题版均按原规则单独导出，不占新版收卷份数。源码包不含任何实际答卷、部署账号或数据库文件。

## 在本地运行

使用 Node.js 24 和 npm。项目使用 React、Vinext、Cloudflare Workers 和 D1。先在仓库根目录安装依赖并构建。

```sh
npm run install:ci
npm run typecheck
npm test
npm run build:offline
npm run build
```

首次运行时，在空的本地数据库上依次执行以下三条迁移命令。从 v0.1.0 升级且已经执行前两步的数据库，只需运行第三条。

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_responses.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_version.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_assignment_blocks.sql
```

重新生成离线页的命令是 `npm run build:offline`。它使用相同的问卷与计分逻辑，生成自包含的 HTML 文件。

运行 `npm start`，打开终端显示的本地地址。测试使用独立的内存数据库，覆盖随机分组后的两种流程、计时、重复提交、收卷配额、权限、趣味百分比区间及工作簿导出。

## 部署与数据管理

- 在线收卷需要有后端和 D1 数据库的运行环境。GitHub Pages 可托管离线演示，无法直接运行收卷接口。
- 在 Sites 部署时，为自己的项目绑定名为 `DB` 的 D1 数据库，使用自己的站点标识，并设置服务端密钥 `OWNER_EMAIL`。公开包中的 `.openai/hosting.json` 只保留数据库绑定名。
- 管理页依赖 Sites 验证后的登录身份。默认本地环境没有站点所有者身份。迁移到其他平台时，应使用该平台的可信登录验证，避免信任来自客户端的身份头。
- 题面位于 [app/content.json](app/content.json)，材料与答案位于 [worker/material.json](worker/material.json)，计分逻辑位于 [worker/score.js](worker/score.js)。调整实验材料后请分开统计不同版本。
- 同一会话重复提交只保存一次。浏览器完成标记无法跨设备识别同一人。收卷结束后按参与说明管理原始数据和导出副本。
