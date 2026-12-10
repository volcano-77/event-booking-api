# 活动预约 API 测试

活动预约实训项目。普通用户可注册、登录、浏览活动、预约、取消、重新预约和查看自己的预约记录。主办方可创建、编辑和关闭自己的活动，并查看预约名单。业务前端调用真实 API，显示活动状态、容量、有效预约人数和剩余名额。项目包含 11 个业务接口、MySQL 三张表、Postman/Newman 自动化及 SQL 验证。

从 [学习资料入口](learning/README.md) 可按顺序阅读业务手册、测试用例与证据、初级岗位面试题和简历表述建议。

## 个人实训环境

在项目目录运行 `npm run training`。需要 Node.js、已安装的项目依赖和 MySQL Server 8.0。首次缺少项目依赖时运行 `npm ci --include=dev`。启动器默认查找 Windows 的 MySQL Server 8.0 安装目录，其他位置可通过 `MYSQL_BIN` 指向对应的 `bin` 目录。

| 工具 | 入口 |
| --- | --- |
| 业务前端 | http://localhost:3000/ |
| Swagger | http://localhost:3000/api/docs/ |
| Postman | 导入 `postman/Event-Booking-API.postman_collection.json` 和启动后生成的 `.runtime/training/training.postman_environment.local.json`，选择 `Event Booking - 个人实训` 环境 |
| MySQL | 连接 `127.0.0.1:13306` 下的 `event_booking_training`。只读用户为 `training_reader`，密码见 `.runtime/training/mysql-connection.json` |

四个预置账号共用一份本地生成的练习密码。启动后，在 `.runtime/training/training.postman_environment.local.json` 中查看 `userPassword` 的值。

| 角色 | 邮箱 | 初始数据 |
| --- | --- | --- |
| 普通用户 A | `user_a@example.test` | 可从空预约记录开始 |
| 普通用户 B | `user_b@example.test` | 已预约「周末志愿者说明会」 |
| 主办方 A | `organizer_a@example.test` | 拥有容量为 1 的「接口测试工作坊」 |
| 主办方 B | `organizer_b@example.test` | 拥有「周末志愿者说明会」 |

- **停止**：在启动终端按 `Ctrl+C`。再次执行 `npm run training` 会继续使用已有数据。
- **重置**：先停止，再运行 `npm run training:reset`。它会启动一套全新预置数据，旧数据目录保留在 `.runtime/training/`。练习账号和 MySQL 查询使用新生成配置中的密码。
- 前端、Swagger、Postman 与 MySQL 查询使用同一套数据。用 Postman 运行整个集合会创建额外的用户和活动。
- 实训入口和 MySQL 均只在本机回环地址监听。端口 `3000` 或 `13306` 已被占用时启动会退出，原服务继续运行。运行文件、连接配置和数据位于 Git 已忽略的 `.runtime/training/` 下。

## 最新测试结果

| 范围 | 2026-12-10 实际结果 | 证据 |
| --- | --- | --- |
| Newman 完整回归 | 143 个请求、418 条断言，0 失败、0 跳过 | [回归清单](evidence/runs/2026-12-10T12-07-44-795Z-43d070/manifest.json) |
| 补充检查 | 24 项通过，覆盖数据准备、有限并发、数据库和已开始活动。3 项历史缺陷回归及 OpenAPI 响应对象审查通过，SQL 模板返回 13 组结果 | [并发与数据库](evidence/runs/2026-12-10T12-07-44-795Z-43d070/concurrency-db.json) · [历史缺陷回归](evidence/runs/2026-12-10T12-07-44-795Z-43d070/regression-probe.json) · [SQL 观察](evidence/runs/2026-12-10T12-07-44-795Z-43d070/sql-templates.json) |
| 浏览器和接口补测 | 7 条中有 5 条通过，2 条记录为接口文档缺陷。修复后这两项均通过定向复测 | [修复前结果](learning/05-execution-and-defects.md) · [修复后复测](learning/06-openapi-retest.md) |
| 实训环境 | 隔离副本通过新建、旧配置迁移和重置验证。四个预置账号可登录，前端、Swagger、Postman 配置和 MySQL 数据一致 | [实训最终检查](learning/evidence/2026-12-10-training-final-check.json) |

原 63 条手工用例仍标为 `Not Run`，因为尚未逐条人工执行。并发结果来自本地单实例的有限场景。生产压力与长稳、多实例、数据库故障注入和全面安全测试均未执行。 [历史测试报告](reports/test-summary-2026-10-09.md) · [证据索引](evidence/README.md)

## 五项历史缺陷

| 缺陷 | 问题 | 状态 |
| --- | --- | --- |
| [BUG-001](bug-reports/BUG-001-active-count-type.md) | 活动有效预约人数曾以字符串返回，与整数约定不符 | 已修复，回归通过 |
| [BUG-002](bug-reports/BUG-002-utc-timestamps.md) | MySQL 会话时区与驱动时区不一致，导致时间戳偏移 | 已修复，回归通过 |
| [BUG-003](bug-reports/BUG-003-openapi-yaml.md) | OpenAPI 的 YAML 响应说明被解析出多余字段 | 已修复，回归通过 |
| [BUG-004](learning/05-execution-and-defects.md) | 个人预约列表和主办方预约名单缺少 `200` 响应结构 | 已修复，空列表、有效预约和已取消预约均复测通过 |
| [BUG-005](learning/05-execution-and-defects.md) | 注册接口文档遗漏请求体超限的 `413 BODY_TOO_LARGE` | 已修复，32,768 字节返回 `201`，32,769 字节返回 `413` 且无用户写入 |

## 一键复现

前置：Git、Node.js（本机已验证 24.12.0，最低声明 20，其他版本未逐一实测）、MySQL 8.0 的 mysqld 服务端程序、可访问依赖 registry 的网络，以及项目目录写权限。本机验证平台为 Windows x64 / PowerShell；其他电脑、macOS/Linux、其他 MySQL 版本尚未实机验证。已有 MySQL 服务无需停止，也无需它的密码。

获取本仓库 main 分支的完整 Git 工作副本，并进入项目目录：

~~~powershell
git clone https://github.com/volcano-77/event-booking-api.git
Set-Location event-booking-api
npm ci --include=dev
$env:EVENT_BOOKING_ALLOW_TEST_WRITES = 'YES'
npm run test:local
~~~

默认查找 Windows MySQL Server 8.0/bin，安装位置不同时设置 MYSQL_BIN。每轮创建全新数据目录、独立动态端口、仅回环监听，不连接已有数据库，不清空/删除数据。关闭操作仅针对本轮生成的测试活动。完成后停止本轮服务，保留脱敏证据和被忽略的数据目录。

详细命令、独立 Newman、错误排查、目录保留说明见 [运行指南](docs/running-tests.md)。

最终验收与从零安装验证见 [验收报告](reports/acceptance-2026-10-09.md)。本机独立副本的验证不等同于另一台物理电脑实测。

### 手工 Postman 检查

~~~powershell
$env:EVENT_BOOKING_ALLOW_TEST_WRITES = 'YES'
npm run test:lab
~~~

只启动新的隔离实验室，不自动测试。导入仓库 Collection 和终端提示的本地环境文件，按文件夹顺序手工发送。实验室环境含本地临时密码，不要分享。结束后在运行终端按 Ctrl+C。这个启动/停止流程已实际检查，但尚未进行 Postman GUI 人工执行。

## 业务与接口

Organizer 发布有限名额的活动，User 浏览、预约、取消；取消释放名额，重约复用原记录。Organizer 只能管理自己创建的活动。关闭活动后不能新预约或修改，已有预约仍可取消。公共注册固定创建 User，Organizer 由管理员本地脚本准备。

| Method | URL | 访问者 | 用途 |
| --- | --- | --- | --- |
| POST | /api/auth/register | 公开 | 注册 User |
| POST | /api/auth/login | 公开 | 登录获得 JWT |
| GET | /api/events | 公开 | 活动列表、ACTIVE 人数 |
| GET | /api/events/:id | 公开 | 活动详情 |
| POST | /api/events | Organizer | 创建 OPEN 活动 |
| PUT | /api/events/:id | 活动所属 Organizer | 编辑字段、限制缩容 |
| PATCH | /api/events/:id/close | 活动所属 Organizer | 关闭活动 |
| POST | /api/events/:id/book | User | 新预约/重新预约 |
| DELETE | /api/events/:id/book | User | 逻辑取消自己的预约 |
| GET | /api/bookings/me | User | 查看自己的 ACTIVE/CANCELLED |
| GET | /api/events/:id/bookings | 活动所属 Organizer | 查看该活动预约 |

所有受保护接口使用 `Authorization: Bearer <token>`。JWT 验签后从数据库获取当前角色。个人实训入口在同一地址提供业务前端和这组 API。

## 数据与容量设计

- users 保存身份、bcrypt 密码、user/organizer 角色。
- events.organizer_id 指向 users；一个 Organizer 可有多个活动。
- bookings 同时关联 user_id/event_id，UNIQUE(user_id,event_id) 保证同用户同活动只有一行。
- ACTIVE 消耗名额，CANCELLED 不消耗；重约将同一行恢复为 ACTIVE。
- 预约、取消、缩容、关闭在事务中先锁活动行，再检查/修改。失败回滚，不仅依靠客户端人数判断。
- 外键、唯一约束、InnoDB 行锁各自承担不同职责；有限并发结果不等于任意负载无超卖保证。
- 日期使用 UTC 驱动转换及 UTC 数据库会话；active_bookings 按契约返回整数，ID 以字符串返回。

见 [业务规则](docs/business-rules.md)、[数据库设计](docs/database-design.md)、[API 说明](docs/api-spec.md)。服务运行时 Swagger 位于 /api/docs，OpenAPI 位于 /api/openapi.yaml。

## 测试资产导航

| 入口 | 内容 |
| --- | --- |
| [学习资料入口](learning/README.md) | 业务学习、测试覆盖、面试和简历建议 |
| [测试计划](docs/test-plan.md) | 依据、范围、方法、数据、入口/出口、暂停条件 |
| [手工用例](test-cases/api-test-cases.md) | 原 63 条用例，保留编号与 Not Run |
| [自动化目录](test-cases/automated-cases.md) | 117 条扩展请求的输入场景与预期，另有原 26 条请求 |
| [并发/DB 用例](test-cases/concurrency-and-db.md) | 有限竞争与 SQL 不变量、明确限制 |
| [Postman](postman/README.md) | Collection、环境、自动提取 Token 与依赖 |
| [Newman](scripts/newman/README.md) | 隔离/独立运行、脱敏输出 |
| [SQL](sql-validation/README.md) | 只读模板及自动验证 |
| [实际证据](evidence/README.md) | 首轮失败、独立复现、完整回归索引 |
| [历史缺陷](bug-reports/README.md) | BUG-001 至 BUG-003 的修复与回归 |
| [OpenAPI 复测报告](learning/06-openapi-retest.md) | BUG-004 和 BUG-005 的修复与验证 |
| [早期测试报告](reports/test-summary-2026-10-09.md) | 建设阶段的范围、指标和未执行项 |
| [项目导览](docs/project-guide.md) | 验证路径、关键检查点与代码入口 |

## 命令

| 命令 | 行为 |
| --- | --- |
| npm run training | 启动业务前端与可复用实训数据库 |
| npm run training:reset | 停止当前实训后运行，生成全新的预置实训数据 |
| npm run test:collection | 更新扩展 Collection 与自动化目录，不发送请求 |
| npm run test:local | 新隔离实例中执行完整测试 |
| npm run test:local -- --probe | 新隔离实例中执行三个针对性缺陷检查 |
| npm run test:lab | 新隔离手工实验室，等待 Ctrl+C，不自动测试 |
| npm run test:api | 对自己已启动的本机专用 API 执行 Newman，需 A/B Organizer 环境变量 |

## 普通开发启动（可选）

若要独立运行服务：复制 .env.example 为 .env，填写专用数据库参数和至少 32 字符随机 JWT_SECRET；npm run db:init 创建库表（不会重置已有记录），npm start 启动服务。Organizer 用临时 ORGANIZER_PASSWORD 环境变量和 npm run create:organizer -- <username> <email> 创建。不要使用生产数据库或真实账号。

npm run smoke 是原开发检查，会清理其创建的数据，本轮未运行；不要在不理解数据删除范围时执行。本仓库的执行证据来自上述隔离运行器。

## 技术与安全

Node.js、Express、mysql2/MySQL 8、bcrypt、jsonwebtoken、OpenAPI、Postman/Newman；并发使用原生 fetch，无额外框架。

.env、node_modules、.runtime、日志和本地环境导出被 Git 忽略。测试运行不自动 git add/commit/push。报告不存密码、JWT、数据库 dump；共享前仍应人工审查。初始化的数据目录可能较大，清理是独立删除操作，不自动执行。

## AI 辅助贡献说明

项目开发和测试材料使用了 AI 工具协助。2026-12-10 的补测、自动化回归和定向复测由 Codex 执行，结果与范围以仓库证据为准。个人实操和个人贡献以本人实际操作的记录为准。 [执行记录](learning/05-execution-and-defects.md) · [贡献表述建议](learning/03-resume.md)
