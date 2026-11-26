# Node.js + TypeScript 迁移

## 当前架构

| 层 | 代码与职责 |
| --- | --- |
| 前端 | `frontend/` 是卡牌版，`frontend-3ed/` 是第三版桌游。两套 UI 已使用 Vue、Vite 和 TypeScript，开发时分别监听 8080 和 8081。 |
| Web API | `backend/arkham-api` 使用 Yesod 与 Warp。路由见 `config/routes`，涵盖登录、牌组、游戏、第三版桌台、自定义卡牌与管理功能。游戏状态通过 HTTP 读取和更新，房间更新通过 WebSocket 推送。 |
| 游戏规则 | 卡牌版位于 `backend/arkham-api/library/Arkham`。第三版位于独立的 `backend/ah3e` 包，按消息队列推进，遇到玩家选择时暂停，随机数由种子控制。卡牌内容既有数据定义，也有逐卡编写的规则处理。 |
| 持久化 | PostgreSQL 初始化与增量迁移分别位于 `setup.sql` 和 `migrations/`。卡牌版包含 JSONB 游戏状态及独立的玩家、日志、步骤与归档数据。房间广播可配置 Redis。 |
| 部署与工具 | Docker 构建两套前端和 Haskell 后端。Nginx 服务静态文件，并将 API 转到 3002、MCP 转到独立的 Python 服务。MCP 的自定义卡牌参考数据依赖从 Haskell 源码提取的 DSL。 |

## 运行独立 TypeScript 服务

要求 Node.js 24 或以上。独立模式在本地监听 `127.0.0.1:3102`，使用 Node 自带的 SQLite 保存账号、会话及偏好。此模式无需启动 Docker、PostgreSQL 或 Haskell。数据库默认保存在 `backend-node/.data/accounts.sqlite`，可用 `NODE_API_DATABASE` 指定路径。独立模式的账号需要重新注册，旧账号及 JWT 尚未迁入。

在仓库根目录运行，显式选择独立模式：

```powershell
$env:NODE_API_MODE = 'standalone'
npm.cmd --prefix backend-node ci
npm.cmd --prefix backend-node run build
npm.cmd --prefix backend-node test
npm.cmd --prefix backend-node run start
```

在另一个 PowerShell 窗口启动卡牌版前端：

```powershell
$env:ARKHAM_API_TARGET = 'http://127.0.0.1:3102'
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run dev
```

访问 `http://localhost:8080/#/sign-up` 注册。第三版可在另一个窗口设置相同的 `ARKHAM_API_TARGET`，执行 `npm.cmd --prefix frontend-3ed ci` 与 `npm.cmd --prefix frontend-3ed run dev`。两个前端使用相同的浏览器主机名，例如都用 `localhost`，即可共享登录 Cookie。

在第三版首页（开发环境默认端口 8081）选择 **New game → Approach of Azathoth → Start preview → Start**。预览支持单人、标准模式和基础盒。选择 Agnes Baker 或 Daniela Reyes、领取起始物品后，可以收集资源、专注或移动。随后可选择怪物激活顺序与等距路径，处理交战和攻击。想验证街道遭遇时，可从火车站移动到 Northside 与 Merchant District 之间的街道，结束行动后处理怪物激活，再选择 **Resolve encounter**。桌台、选择历史和撤销记录都保存在同一个 SQLite 数据库，刷新或重启后可恢复。

预览包含 24 张剧本事件的初始洗牌、三次线索揭牌确认、初始厄运、不稳定地点、基础版怪物牌堆和两张法典卡。已接入若干街道、Northside 和事件遭遇，以及资产获取、恢复、重掷和普通伤害分配。神话阶段会揭示两枚标记，能按生成条件放置怪物，并结算已移植的基础版头条。遇到未移植的头条或法典分支会停在相应状态。其余牌堆、卡牌效果、伤害防护、调查员替换和付费移动仍待迁移。其他第三版剧本、卡牌版对局、牌组、Haskell 存档和管理接口也仍待迁移。当前独立模式对未实现的业务 API 返回 501。

## 通过网关继续运行完整旧后端

设置 `NODE_API_MODE=gateway` 后启动 Node，默认上游为 `http://127.0.0.1:3002`。如果使用默认 Docker Compose，可设置 `LEGACY_API_URL=http://127.0.0.1:3000` 指向宿主机上的 Nginx。仅设置 `LEGACY_API_URL` 时，也会选择网关模式。网关模式下，`GET /health/node` 由 Node 提供，现有 `/health`、业务 API 与 WebSocket 继续交给上游。上游连接失败时网关返回 502。

## 后续迁移顺序

1. 从实际 Haskell 服务采集 HTTP 状态码、关键响应头和 JSON 样本，以及两套客户端使用的 WebSocket 握手与消息样本。把这些样本用于逐路由的契约测试。
2. 补齐第三版的初始事件抽取、其余行动和阶段。用固定随机种子和玩家选择比对 `Approach of Azathoth` 两个实现的状态、提问和回放。随后迁移其他调查员、剧本、扩展内容与卡图映射。
3. 迁移持久化和认证前，用现有存档验证 JSON、ID、时间戳和事务行为，同时核对 JWT、API key、权限及维护模式契约。切换游戏写入前，核对步骤、撤销、日志与房间广播的一致性。
4. 用相对独立的第三版引擎验证迁移方法。固定随机种子与玩家答案，比对两个实现的状态、待选问题和回放。再按相同方式拆迁卡牌版消息循环、卡牌规则与自定义卡牌 DSL。
