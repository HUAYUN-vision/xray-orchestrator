language-name = 中文

start = 你好，{ $name }！这里是你的 VPN：余额、套餐和密钥。命令：/help
help =
    命令：
    /start — 开始
    /help — 本帮助
    /language — 切换语言

language-current =
    当前语言：{ $language }。

    可用语言：
    { $list }

    切换：/language <代码>，例如 /language en
language-changed = 语言已切换为{ $language }。
language-unknown = 未知语言「{ $code }」。可用：{ $codes }。

# 机器人资料。启动时与 Telegram 比对，只更新有差异的字符串。
# bot-name — 显示名称，最多 64 个字符。
# bot-about — 资料里的「关于」和链接预览，最多 120 个字符。
# bot-description — 空聊天里「开始」按钮之前的文字，最多 512 个字符。
bot-name = Huayun VPN
bot-about = 银行和网站直连，其余走 VPN。一份订阅不限设备。可用 ₽、¥、加密货币或 Stars 支付。支持：@huayun_support
bot-description =
    Huayun VPN 会识别你从哪个国家连接，并自动调整。

    银行、银行卡和常用的本地应用直接打开，不经过隧道。国外流量走 VPN，本地服务因此不会受影响。

    一份订阅可以连接不限数量的设备。

    支付方式随意：人民币、卢布、加密货币或 Telegram Stars。

    支持：@huayun_support，会有真人回复，不是机器人。

    点击「开始」，即可获得密钥。

# Telegram 命令菜单里的说明
command-start = 开始
command-help = 帮助
command-language = 切换语言

# 菜单（w-*）：按钮和屏幕的短句，不含变量
w-balance = 余额
w-keys = 密钥
w-no-keys = 还没有密钥
w-buy = 购买密钥
w-back = 返回
w-refresh = 刷新
w-loading = 加载中…
w-tariffs = 套餐
w-no-tariffs = 暂无可用套餐
w-days = 天
w-until = 至
w-expired = 已到期
w-traffic-out = 流量已用完
w-renew = 续期
w-renew-title = 续期
w-renew-hint = 天数加在到期日之后。如果已经到期，则从今天起算。
w-delete = 删除密钥
w-delete-yes = 确认删除
w-delete-ask = 删除这个密钥？订阅将无法打开。
w-pay-title = 支付
w-pay = 支付
w-copy = 获取订阅链接
w-topup = 充值
w-topup-title = 充值
w-topup-hint = 机器人会用消息发送支付链接。卢布经 YooKassa，人民币经微信支付。
w-topup-method = 选择支付方式
w-topup-wechat = 微信 (¥)
w-topup-stars = ⭐ Telegram Stars
w-topup-stars-amount = 请选择星星数量。每颗 ⭐ 可充值 { $rate } 美元。
w-topup-yookassa = YooKassa (₽)
w-topup-crypto = 加密货币 ($)
w-topup-chain = 选择区块链
w-topup-amount = 选择金额或输入自己的金额
w-howto = 把订阅链接添加到 Hiddify、v2rayN、v2rayNG、Streisand 或 FoXray。俄罗斯和中国网站直连，不走 VPN。
w-m-ok = 密钥已创建
w-m-funds = 余额不足
w-m-stale = 余额已变化，请再确认
w-m-price = 价格已变化，请再确认
w-m-rates = 汇率暂不可用，请稍后再试
w-m-srv = 暂无可用服务器，请稍后再试
w-m-fail = 未能创建密钥，款项已退回
w-m-tariff = 此套餐不可用
w-m-gone = 未找到密钥
w-m-link = 链接已通过下方消息发送
w-m-inv = 支付链接已通过下方消息发送
w-m-payerr = 充值暂不可用，请稍后再试
w-m-dep = 余额已充值
w-m-slow = 操作太快，请稍等几秒
w-m-err = 出错了，请再试一次
w-m-trial = 密钥已创建
w-m-tried = 已经领取过
w-m-notrial = 当前不可用
w-m-tryfail = 未能创建密钥，请再试一次
w-m-renewed = 密钥已续期
w-m-again = 请重新打开续期
w-m-del = 密钥已删除
w-m-live = 此密钥仍可使用

# 密钥流量：已用 / 限额（D32）
traffic-of = { $used } / { $limit }
traffic-unlimited = { $used }，不限量
key-traffic = 流量：{ $traffic }

# 每小时检查使密钥失效时的消息（D56）
key-expired-notice = 密钥已到期

# 到期前 24 小时和 12 小时的提醒（D59）
key-expiry-soon-24 = 密钥将在 24 小时内到期。请续期。
key-expiry-soon-12 = 密钥将在 12 小时内到期。请续期。

# 订阅链接（普通消息）
sub-link = 这是你的密钥订阅链接。请添加到 Hiddify、v2rayN、v2rayNG、Streisand 或 FoXray：
sub-copy = 📋 复制链接

# 浏览器里的订阅页和链接卡片（D49）
sub-page-heading = 订阅
sub-page-status = 有效
sub-page-traffic = 流量
sub-page-expires = 有效期至
sub-page-servers = 服务器
sub-page-servers-empty = 至少有一台服务器可达时，这里会显示服务器
sub-page-hint = 在 Happ、v2rayNG、v2rayN、Streisand、Hiddify 或 FoXray 中打开此链接。本页显示到期时间、流量和服务器。
sub-page-description = { $traffic }。{ $expiresLabel }：{ $expires }

topup-description = IT-уроки · Консультация
topup-link = { $amount } 的账单。点击按钮支付。付款后余额会自动到账。
topup-pay = 💳 支付
topup-qr = { $amount } 的账单。请在微信中扫描二维码（或保存图片，再用微信「扫一扫」打开）。付款后余额会自动到账。
topup-crypto = { $amount } 的账单，网络 { $network }。请在钱包中扫描二维码。付款后余额会自动到账。
topup-crypto-exact = 请精确发送 { $amount }。
topup-crypto-address = 地址：
topup-crypto-memo = 备注：
topup-paid = ✅ 余额已充值 { $amount }

# /id 给所有人；服务器管理（D19），消息为 HTML
id-yours = 你的 id：<code>{ $id }</code>
command-servers = 服务器（管理员）
command-server_add = 添加服务器（管理员）
command-tariffs = 套餐（管理员）
command-tariff_add = 添加套餐（管理员）
command-sites = 网站（管理员）
command-geo = 国家（管理员）
admin-servers-title = <b>服务器</b>
admin-servers-empty = 还没有服务器。
admin-add-hint = 添加：/server_add &lt;code&gt; &lt;host&gt; &lt;api_key&gt; [api_port]
admin-add-usage =
    格式：<code>/server_add &lt;code&gt; &lt;host&gt; &lt;api_key&gt; [api_port]</code>
    示例：<code>/server_add nl 1.2.3.4 SECRET 440</code>
    code — 拉丁字母、数字和连字符（例如 nl、de-2）；api_port 默认为 440。
    机器人会删除含密钥的消息。
admin-add-invalid = 参数无效：<b>{ $field }</b>。请重新发送命令（含密钥的消息已删除）。
admin-add-checking = 正在检查节点 <b>{ $code }</b>…
admin-add-exists = 已有相同 code 或 host 的服务器。
admin-add-unreachable = 节点 <b>{ $code }</b> 无响应，服务器未保存：
    <code>{ $error }</code>
admin-see-list = 列表：/servers
admin-node-clients = 节点上的密钥：{ $count }
admin-node-down = ⚠️ 节点不可达
admin-node-not-disabled = 管理员未关闭，自 { $since } 起不在订阅中
admin-server-unreachable = 服务器 { $code }（{ $host }）自 { $since } 起无响应。它不在订阅中，也未被管理员关闭。下一条消息在 { $minutes } 分钟后，直到节点恢复或在 /servers 中关闭该服务器。
admin-btn-refresh = 🔄 刷新
admin-btn-delete = 🗑 确认删除
admin-btn-cancel = 取消
admin-delete-confirm = 删除服务器 <b>{ $code }</b>（{ $host }）？我们的密钥将从节点移除，服务器也会从订阅中消失。
admin-added = ✅ 服务器 <b>{ $code }</b> 已添加并启用，写入节点的密钥：+{ $added }
admin-added-node-down = ✅ 服务器 <b>{ $code }</b> 已添加，但密钥未能写入，将在同步时重试：
    <code>{ $error }</code>
admin-enabled = ▶️ <b>{ $code }</b> 已启用，写入节点的密钥：+{ $added }
admin-enabled-node-down = ▶️ <b>{ $code }</b> 已启用，但节点不可达，密钥将在同步时写入：
    <code>{ $error }</code>
admin-disabled = ⏸ <b>{ $code }</b> 已关闭，从节点删除的密钥：{ $removed }
admin-disabled-node-down = ⏸ <b>{ $code }</b> 已关闭，但节点不可达，密钥将在同步时删除：
    <code>{ $error }</code>
admin-synced = 🔄 <b>{ $code }</b>：+{ $added } −{ $removed }
admin-synced-node-down = 🔄 <b>{ $code }</b>：节点不可达
    <code>{ $error }</code>
admin-deleted = 🗑 <b>{ $code }</b> 已删除，从节点删除的密钥：{ $removed }
admin-deleted-node-down = 🗑 <b>{ $code }</b> 已删除，但节点不可达，我们的密钥仍留在上面，请手动删除：
    <code>{ $error }</code>
admin-none-enabled = ⚠️ 没有已启用的服务器，无法购买密钥。
admin-not-found = 未找到服务器。
admin-error = 出错了，请再试一次。
admin-progress-toast = ⏳ 处理中…
admin-progress-list = ⏳ 正在刷新列表并检查节点…
admin-progress-on = ⏳ 正在启用 <b>{ $code }</b> 并把密钥写入节点…
admin-progress-off = ⏳ 正在关闭 <b>{ $code }</b> 并从节点删除密钥…
admin-progress-sync = ⏳ 正在同步 <b>{ $code }</b>…
admin-progress-del = ⏳ 正在删除 <b>{ $code }</b> 并清理节点…

# 套餐管理：按钮与服务器相同。隐藏不影响已购买的密钥。
admin-tariffs-title = <b>套餐</b>
admin-tariffs-empty = 还没有套餐。
admin-tariff-add-hint = 添加：/tariff_add &lt;天数&gt; &lt;价格&gt; [货币] [流量_GB] [trial]
admin-tariff-edit-hint = 修改：点 ✏️，然后用一条消息发送天数和价格。
admin-tariff-add-usage =
    格式：<code>/tariff_add &lt;天数&gt; &lt;价格&gt; [货币] [流量_GB] [trial]</code>
    示例：<code>/tariff_add 30 299 rub 100</code>
    试用：<code>/tariff_add 3 0 rub 10 trial</code>
    天数 — 1 到 3650；价格 — 最多两位小数，0 表示免费。
    货币：rub、cny、usdt（默认 rub）。
    流量 — 吉字节；省略或填 0 表示不限量。
    末尾的 trial 表示试用套餐：价格必须为 0，不在商店中显示，且同时只能有一个处于启用状态。
    购买者看到在售的 6 个最短套餐。试用套餐不在其中。
admin-tariff-invalid = 参数无效：<b>{ $field }</b>。
admin-tariff-see-list = 列表：/tariffs
admin-tariff-free = 免费
admin-tariff-trial = 试用
admin-tariff-trial-taken = 已有试用套餐在售。请先隐藏它，再启用另一个。
admin-tariff-unlimited = 不限量
admin-tariff-traffic = { $gb } GB
admin-tariff-keys = 密钥：{ $count }
admin-tariff-hidden-keys = 已从销售中隐藏，密钥：{ $count }
admin-tariff-edit-prompt =
    套餐 <b>{ $label }</b>。
    请用一条消息发送新的数值，不要带命令。
    示例：<code>30 299 rub 100</code>
    当前：<code>{ $line }</code>
    未写货币则变为 rub，未写流量则变为不限量。
    没有 trial 一词时，套餐不再是试用。
    已购买密钥的期限和流量保持不变。等待 10 分钟。
admin-tariff-edit-usage =
    格式：<code>&lt;天数&gt; &lt;价格&gt; [货币] [流量_GB]</code>
    示例：<code>30 299 rub 100</code>
admin-tariff-added = ✅ 套餐已添加并上架：<b>{ $label }</b>
admin-tariff-updated = ✏️ 套餐已更新：<b>{ $label }</b>
admin-tariff-edit-keys-stay = 已购买密钥的期限和流量保持不变。
admin-tariff-shown = ▶️ <b>{ $label }</b> 重新上架
admin-tariff-hidden = ⏸ <b>{ $label }</b> 已从销售中隐藏
admin-tariff-keys-stay = 已购买的密钥继续可用。
admin-tariff-deleted = 🗑 套餐 <b>{ $label }</b> 已删除
admin-tariff-delete-confirm = 删除套餐 <b>{ $label }</b>？还没有人购买，它将被永久删除。
admin-tariff-in-use = 无法删除：已有人按此套餐购买密钥。请从销售中隐藏，已购密钥继续可用。
admin-tariff-none-active = ⚠️ 没有在售套餐，无法购买密钥。
admin-tariff-too-many = ⚠️ 在售套餐有 { $count } 个，购买者只能看到最短的 { $max } 个。
admin-tariff-not-found = 未找到套餐。
admin-tariff-progress-list = ⏳ 正在刷新套餐…
admin-tariff-progress-on = ⏳ 正在把 <b>{ $label }</b> 重新上架…
admin-tariff-progress-off = ⏳ 正在把 <b>{ $label }</b> 从销售中隐藏…
admin-tariff-progress-del = ⏳ 正在删除 <b>{ $label }</b>…

# 访问过的网站（D26），仅管理员
admin-sites-usage =
    格式：<code>/sites &lt;id&gt;</code>
    id — users.id、telegram id 或密钥 uuid。
admin-sites-unknown = 未找到。
admin-sites-empty = 还没有访问记录。
admin-sites-title = <b>网站</b>（{ $shown } / { $total }）
admin-sites-row = <code>{ $host }</code> — { $seen }，连接数：{ $hits }

# 订阅国家和连接国家（D29），仅管理员
admin-geo-usage =
    格式：<code>/geo &lt;id&gt;</code>
    id — users.id、telegram id 或密钥 uuid。
admin-geo-unknown = 未找到。
admin-geo-empty = 还没有地址。
admin-geo-sub = <b>订阅</b>（{ $shown } / { $total }）
admin-geo-conn = <b>连接</b>（{ $shown } / { $total }）
admin-geo-none = 无
admin-geo-row = { $country } <code>{ $ip }</code> — { $seen }

# 按钮菜单（D21）
menu-support = 支持
menu-language = 语言
menu-language-title = 选择语言
menu-subs = 我的订阅
menu-subs-title = 我的订阅
menu-apps = 应用链接
menu-apps-title = 应用链接
menu-apps-hint = 这些应用可以打开机器人里的订阅链接。如果商店里没有某个应用，说明这个账号所在地区没有它。
menu-apps-platform-hint = 安装应用，并把机器人里的订阅链接添加进去。
menu-apps-android = Android
menu-apps-ios = iOS
menu-apps-mac = Mac
menu-apps-windows = Windows
menu-price = 价格
menu-topup-custom = 自定义金额
menu-topup-amount = 请用消息发送充值金额，从 { $min } 到 { $max }。
menu-topup-invalid = 无法识别金额。请发送 { $min } 到 { $max } 之间的数字。
