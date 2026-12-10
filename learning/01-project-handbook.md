# 项目学习手册

## 1. 一分钟讲清项目

Event Booking 模拟工作坊、讲座等限额活动。主办方发布活动，普通用户查看名额并预约。一个容量为 1 的活动适合解释最重要的规则：同一人不能重复占位，满额会拒绝后来者，取消会腾出位置，满足条件时可以用原预约记录重新报名。

| 身份 | 能做什么 |
| --- | --- |
| 游客 | 浏览活动列表和详情。 |
| 普通用户 | 注册、登录、预约、取消、重新预约、查看自己的预约。 |
| 主办方 | 创建活动，修改和关闭自己的活动，查看自己活动的预约名单。测试账号在本地环境预置。 |

同样是主办方，A 和 B 管理的活动仍然分开。这就是**归属权限**。角色决定你可以做哪类事，归属决定你可以对哪条数据做这件事。 [业务规则](../docs/business-rules.md)

## 2. 用一个名额看懂流程

以「接口测试工作坊」为例，假设活动尚未开始，容量为 `1`。

| 操作 | 接口结果 | 数据应该怎样变化 |
| --- | --- | --- |
| 主办方创建活动 | `201`，活动 `OPEN` | `events` 新增一条，容量 `1`，有效预约 `0`。 |
| 用户 A 首次预约 | `201`，`ACTIVE` | `bookings` 新增预约，记下预约 ID，有效预约变为 `1`。 |
| A 再约，或 B 来约 | A 是 `409 ALREADY_BOOKED`，B 是 `409 EVENT_FULL` | 仍只有 A 的一条预约，人数还是 `1`。 |
| A 取消 | `200`，`CANCELLED` | A 的原记录保留，有效预约变为 `0`。 |
| A 趁名额空闲重约 | `200`，`rebooked=true` | 原 ID 恢复为 `ACTIVE`，有效预约变回 `1`。 |
| 主办方关闭活动 | `200`，`CLOSED` | 活动仍可以查询，已有 `ACTIVE` 预约保留，新预约被拒绝。A 仍可取消。 |

还有一个时间条件。`OPEN` 表示主办方没有关闭活动。时钟超过开始时间后，活动可能仍是 `OPEN`，新预约仍会收到 `409 EVENT_STARTED`。页面显示的剩余名额来自容量减去有效预约数。实际能否预约还要看时间、活动状态和用户自己的预约状态。 [预约逻辑](../src/routes/booking.routes.js) · [本轮时间边界证据](05-execution-and-defects.md)

## 3. 页面、HTTP、后端、数据库是什么关系

```mermaid
flowchart LR
    UI[浏览器点击预约] --> HTTP[发送 HTTP POST]
    HTTP --> API[后端检查身份、状态和名额]
    API --> DB[(MySQL 记录预约)]
    API --> Result[返回状态码和 JSON]
    Result --> UI
```

假设活动 ID 是 `1`。登录后点击「预约活动」，浏览器发送 `POST /api/events/1/book`。URL 中的 `1` 指活动。请求头的 `Authorization: Bearer <Token>` 表示谁在操作，Token 来自登录接口。这个请求的 JSON 请求体可用 `{}`。后端根据 Token、活动状态、开始时间、已有预约和有效人数决定成功还是拒绝。

HTTP 状态码是结果的大类。JSON 里的 `error.code` 进一步解释原因。

| 看到什么 | 怎样理解 |
| --- | --- |
| `201`、`200` | 在这个项目里，首次预约是 `201`，重约和取消是 `200`。也要查字段、ID 和数据。 |
| `400 INVALID_CAPACITY` | 参数规则没通过，例如把容量传成字符串 `"1"`。 |
| `401 TOKEN_MISSING` | 需要登录凭证，但请求没有带上。 |
| `403 FORBIDDEN` 或 `NOT_EVENT_OWNER` | 身份有效，角色或活动归属不允许。 |
| `404 EVENT_NOT_FOUND` | 请求里的活动 ID 格式合法，但查不到该活动。 |
| `409 EVENT_FULL` 等 | 请求格式可以解析，但与业务当前状态冲突。 |

## 4. 最常用的接口和数据表

| 功能 | 接口 |
| --- | --- |
| 注册、登录 | `POST /api/auth/register`、`POST /api/auth/login` |
| 查活动列表、详情 | `GET /api/events`、`GET /api/events/{id}` |
| 主办方创建、更新、关闭 | `POST /api/events`、`PUT /api/events/{id}`、`PATCH /api/events/{id}/close` |
| 普通用户预约或重约、取消 | `POST /api/events/{id}/book`、`DELETE /api/events/{id}/book` |
| 查自己的预约、查活动名单 | `GET /api/bookings/me`、`GET /api/events/{id}/bookings` |

| 表 | 先认清哪些列 |
| --- | --- |
| `users` | `id`、`username`、`role`。公开注册固定是 `user`。 |
| `events` | `id`、`organizer_id`、`capacity`、`status`、`start_time`。`organizer_id` 指向用户表里的主办方。 |
| `bookings` | `id`、`user_id`、`event_id`、`status`。同一用户对同一活动最多一行。 |

`DELETE /book` 在此项目中的含义是取消预约。查库会看到 `CANCELLED` 的记录继续存在。只有 `ACTIVE` 占用名额。 [接口约定](../docs/openapi.yaml) · [建表 SQL](../src/db/schema.sql)

## 5. 工具怎样用

本地环境从 `npm run training` 启动。业务前端、Swagger、Postman 和 MySQL 用同一套数据。账号、连接文件、停止和重置方式见项目 README。 [启动方式和测试账号](../README.md#个人实训环境)

| 工具 | 建议先看什么 |
| --- | --- |
| 业务前端与浏览器 Network | 在活动页打开开发者工具，选择 Network 中的 Fetch/XHR。点击预约后，查看该条请求的 Method、URL、Status 和 Response。页面随后可能再发起查询以刷新人数。 |
| Swagger | 打开 `http://localhost:3000/api/docs/`，展开 `GET /api/events`，使用 Try it out 和 Execute，确认返回 `events` 数组。登录相关操作可先查看请求体和响应示例。 |
| Postman | 选生成的个人实训环境。先用 `GET {{baseUrl}}/api/events`，再登录取得 Token。在需要登录的请求里选 Bearer Token，把 Token 放在本地变量里。记下响应中的活动 ID 和预约 ID。 |
| MySQL | 用 `training_reader` 查询同一测试库。按刚才的活动 ID 看记录、有效人数和剩余量。 |
| Newman | 从命令行批量运行已有 Postman 集合。看失败断言、跳过项和请求明细，遇到异常再回到单条请求。 |

下面的查询分别查看预约记录、活动容量与状态、有效预约数。把 `1` 替换成自己的活动 ID。

```sql
SET @event_id = 1;

SELECT id, user_id, status, created_at, updated_at
FROM bookings
WHERE event_id = @event_id
ORDER BY id;

SELECT capacity, status
FROM events
WHERE id = @event_id;

SELECT COUNT(*) AS active_bookings
FROM bookings
WHERE event_id = @event_id AND status = 'ACTIVE';
```

例如取消前有一条 `ACTIVE`，取消后能找到原 ID 为 `CANCELLED`，计数变成 `0`，就能同时证明记录保留和名额释放。重约成功后继续核对是否沿用原 ID。 [原有 SQL 模板](../sql-validation/validation-queries.sql)

## 6. 哪些测试方法用得上

| 方法 | 在本项目怎么用 |
| --- | --- |
| 等价类 | 把容量分为合法整数、类型错误、超范围几个类别，分别选代表值。 |
| 边界值 | 用 `0、1、100000、100001` 贴着容量上下限验证，再用 `capacity=1` 验证最后一个名额。 |
| 状态流转 | 验证 `ACTIVE → CANCELLED → ACTIVE` 的允许条件、响应和记录变化。 |
| 场景法 | 串起注册、登录、创建、预约、取消、重约和关闭，观察前一步输出如何成为下一步输入。 |
| 权限组合 | 比较缺 Token、普通用户、活动所有者和另一个主办方的结果。 |
| 接口与数据库对照 | 比较 API 的状态和人数与 MySQL 的行数、标识和状态。 |
| 缺陷复测与回归 | 复测先检查原问题，回归再检查关联流程。比如人数类型修正后，除了看详情是整数，还要看列表、预约和取消后人数是否变化正确。 |

先能走通一条完整业务链，再读并发和自动化细节。原有并发检查是在本机对有限竞争场景做验证，结论只适用于实际跑过的条件。 [测试计划](../docs/test-plan.md) · [补测用例](04-test-coverage-and-cases.md)
