language-name = Русский

start = Привет, { $name }! Здесь ваш VPN: баланс, тарифы и ключи. Команды: /help
help =
    Команды:
    /start — начать
    /help — эта справка
    /language — сменить язык

language-current =
    Текущий язык: { $language }.

    Доступные языки:
    { $list }

    Сменить: /language <код>, например /language en
language-changed = Язык переключён: { $language }.
language-unknown = Неизвестный язык «{ $code }». Доступные: { $codes }.

# Профиль бота. При старте бот сверяет эти строки с Telegram и обновляет только расхождения.
# bot-name — имя, до 64 символов.
# bot-about — «О боте» в профиле и в превью ссылки, до 120 символов.
# bot-description — текст в пустом чате до кнопки «Старт», до 512 символов.
bot-name = Huayun VPN
bot-about = Банки и сайты напрямую, остальное через VPN. Безлимит устройств. Платите ₽, ¥, криптой или Stars. @huayun_support
bot-description =
    Huayun VPN замечает, из какой страны вы заходите, и подстраивается сам.

    Банк, карты и привычные местные приложения открываются напрямую, в обход туннеля. Зарубежное идёт через VPN, и локальные сервисы из-за этого не путаются.

    На одну подписку — безлимитное количество устройств.

    Платите как удобно: юани, рубли, крипта или Telegram Stars.

    Поддержка: @huayun_support — ответит живой человек, не бот.

    Нажмите «Старт» и получите ключ.

# Описания команд в меню Telegram
command-start = Начать
command-help = Справка
command-language = Сменить язык

# Меню (w-*): короткие строки кнопок и экранов, без переменных
w-balance = Баланс
w-keys = Ключи
w-no-keys = Ключей пока нет
w-buy = Купить ключ
w-back = Назад
w-refresh = Обновить
w-loading = Загрузка…
w-tariffs = Тарифы
w-no-tariffs = Нет доступных тарифов
w-days = дн.
w-until = до
w-expired = истёк
w-traffic-out = трафик закончился
w-renew = Продлить
w-renew-title = Продление
w-renew-hint = Дни прибавятся к дате окончания. Если срок уже вышел — отсчёт от сегодня.
w-delete = Удалить ключ
w-delete-yes = Да, удалить
w-delete-ask = Удалить этот ключ? Подписка перестанет открываться.
w-pay-title = Оплата
w-pay = Оплатить
w-copy = Получить ссылку-подписку
w-topup = Пополнить баланс
w-topup-title = Пополнение
w-topup-hint = Ссылку на оплату бот пришлёт сообщением. Рубли — через ЮKassa, юани — через WeChat Pay.
w-topup-method = Выберите способ оплаты
w-topup-wechat = WeChat (¥)
w-topup-stars = ⭐ Telegram Stars
w-topup-stars-amount = Выберите количество звёзд. На баланс поступит { $rate } $ за каждую ⭐.
w-topup-yookassa = ЮKassa (₽)
w-topup-crypto = Криптовалюта ($)
w-topup-chain = Выберите блокчейн
w-topup-amount = Выберите сумму или введите свою
w-howto = Добавьте ссылку-подписку в Hiddify, v2rayN, v2rayNG, Streisand или FoXray. Сайты России и Китая открываются напрямую, без VPN.
w-m-ok = Ключ создан
w-m-funds = Недостаточно средств
w-m-stale = Баланс изменился, проверьте ещё раз
w-m-price = Цена изменилась, проверьте ещё раз
w-m-rates = Курс валют недоступен, попробуйте позже
w-m-srv = Нет доступных серверов, попробуйте позже
w-m-fail = Не удалось создать ключ, деньги возвращены
w-m-tariff = Тариф недоступен
w-m-gone = Ключ не найден
w-m-link = Ссылка отправлена сообщением ниже
w-m-inv = Ссылка на оплату отправлена сообщением ниже
w-m-payerr = Пополнение сейчас недоступно, попробуйте позже
w-m-dep = Баланс пополнен
w-m-slow = Слишком часто, подождите пару секунд
w-m-err = Ошибка, попробуйте ещё раз
w-m-trial = Ключ создан
w-m-tried = Уже получено
w-m-notrial = Сейчас недоступно
w-m-tryfail = Не удалось создать ключ, попробуйте ещё раз
w-m-renewed = Ключ продлён
w-m-again = Откройте продление ещё раз
w-m-del = Ключ удалён
w-m-live = Ключ ещё работает

# Трафик ключа: потрачено из лимита (D32)
traffic-of = { $used } из { $limit }
traffic-unlimited = { $used }, без лимита
key-traffic = Трафик: { $traffic }

# Сообщение, когда часовая проверка гасит ключ (D56)
key-expired-notice = Ключ просрочился

# Напоминание, пока до просрочки ещё есть время (D59)
key-expiry-soon-24 = Ключ скоро просрочится: осталось не больше 24 часов. Продлите ключ.
key-expiry-soon-12 = Ключ скоро просрочится: осталось не больше 12 часов. Продлите ключ.

# Ссылка-подписка (обычное сообщение)
sub-link = Ссылка-подписка для вашего ключа. Добавьте её в Hiddify, v2rayN, v2rayNG, Streisand или FoXray:
sub-copy = 📋 Скопировать ссылку

# Страница подписки в браузере и карточка ссылки (D49)
sub-page-heading = Подписка
sub-page-status = Активна
sub-page-traffic = Трафик
sub-page-expires = Действует до
sub-page-servers = Серверы
sub-page-servers-empty = Серверы появятся, когда хотя бы один будет доступен
sub-page-hint = Откройте эту ссылку в Happ, v2rayNG, v2rayN, Streisand, Hiddify или FoXray. Здесь видны срок, трафик и серверы.
sub-page-description = { $traffic }. { $expiresLabel }: { $expires }

topup-description = IT-уроки · Консультация
topup-link = Счёт на { $amount }. Нажмите кнопку, чтобы оплатить. Баланс пополнится сам после оплаты.
topup-pay = 💳 Оплатить
topup-qr = Счёт на { $amount }. Отсканируйте QR-код в WeChat (или сохраните картинку и откройте её через «Сканировать» в WeChat). Баланс пополнится сам после оплаты.
topup-crypto = Счёт на { $amount }, сеть { $network }. Отсканируйте QR в кошельке. Баланс пополнится сам после оплаты.
topup-crypto-exact = Отправьте ровно { $amount }.
topup-crypto-address = Адрес:
topup-crypto-memo = Комментарий:
topup-paid = ✅ Баланс пополнен на { $amount }

# /id — для всех; админка серверов (D19), сообщения в HTML
id-yours = Ваш id: <code>{ $id }</code>
command-servers = Серверы (админ)
command-server_add = Добавить сервер (админ)
command-tariffs = Тарифы (админ)
command-tariff_add = Добавить тариф (админ)
command-sites = Сайты (админ)
command-geo = Страны (админ)
admin-servers-title = <b>Серверы</b>
admin-servers-empty = Серверов пока нет.
admin-add-hint = Добавить: /server_add &lt;code&gt; &lt;host&gt; &lt;api_key&gt; [api_port]
admin-add-usage =
    Формат: <code>/server_add &lt;code&gt; &lt;host&gt; &lt;api_key&gt; [api_port]</code>
    Пример: <code>/server_add nl 1.2.3.4 SECRET 440</code>
    code — латиница, цифры и дефис (например nl, de-2); api_port по умолчанию 440.
    Сообщение с ключом бот удаляет.
admin-add-invalid = Неверный параметр: <b>{ $field }</b>. Отправьте команду ещё раз (сообщение с ключом удалено).
admin-add-checking = Проверяю ноду <b>{ $code }</b>…
admin-add-exists = Сервер с таким code или host уже есть.
admin-add-unreachable = Нода <b>{ $code }</b> не отвечает, сервер не сохранён:
    <code>{ $error }</code>
admin-see-list = Список: /servers
admin-node-clients = ключей на ноде: { $count }
admin-node-down = ⚠️ нода недоступна
admin-node-not-disabled = админом не выключен, в подписку не входит с { $since }
admin-server-unreachable = Сервер { $code } ({ $host }) не отвечает с { $since }. В подписку не входит, админом не выключен. Следующее сообщение через { $minutes } мин, пока нода не ответит или сервер не выключат в /servers.
admin-btn-refresh = 🔄 Обновить
admin-btn-delete = 🗑 Да, удалить
admin-btn-cancel = Отмена
admin-delete-confirm = Удалить сервер <b>{ $code }</b> ({ $host })? Наши ключи будут удалены с ноды, сервер пропадёт из подписок.
admin-added = ✅ Сервер <b>{ $code }</b> добавлен и включён, ключей на ноду: +{ $added }
admin-added-node-down = ✅ Сервер <b>{ $code }</b> добавлен, но ключи поставить не удалось — повторится при синхронизации:
    <code>{ $error }</code>
admin-enabled = ▶️ <b>{ $code }</b> включён, ключей на ноду: +{ $added }
admin-enabled-node-down = ▶️ <b>{ $code }</b> включён, но нода недоступна — ключи поставятся при синхронизации:
    <code>{ $error }</code>
admin-disabled = ⏸ <b>{ $code }</b> выключен, ключей удалено с ноды: { $removed }
admin-disabled-node-down = ⏸ <b>{ $code }</b> выключен, но нода недоступна — ключи удалятся при синхронизации:
    <code>{ $error }</code>
admin-synced = 🔄 <b>{ $code }</b>: +{ $added } −{ $removed }
admin-synced-node-down = 🔄 <b>{ $code }</b>: нода недоступна
    <code>{ $error }</code>
admin-deleted = 🗑 <b>{ $code }</b> удалён, ключей удалено с ноды: { $removed }
admin-deleted-node-down = 🗑 <b>{ $code }</b> удалён, но нода недоступна — наши ключи на ней остались, удалите их вручную:
    <code>{ $error }</code>
admin-none-enabled = ⚠️ Включённых серверов не осталось — покупка ключей недоступна.
admin-not-found = Сервер не найден.
admin-error = Ошибка, попробуйте ещё раз.
admin-progress-toast = ⏳ Выполняю…
admin-progress-list = ⏳ Обновляю список и проверяю ноды…
admin-progress-on = ⏳ Включаю <b>{ $code }</b> и ставлю ключи на ноду…
admin-progress-off = ⏳ Выключаю <b>{ $code }</b> и удаляю ключи с ноды…
admin-progress-sync = ⏳ Синхронизирую <b>{ $code }</b>…
admin-progress-del = ⏳ Удаляю <b>{ $code }</b> и чищу ноду…

# Админка тарифов: те же кнопки, что у серверов. Скрытие не трогает купленные ключи.
admin-tariffs-title = <b>Тарифы</b>
admin-tariffs-empty = Тарифов пока нет.
admin-tariff-add-hint = Добавить: /tariff_add &lt;дни&gt; &lt;цена&gt; [валюта] [трафик_гб] [trial]
admin-tariff-edit-hint = Изменить: кнопка ✏️, затем дни и цена одним сообщением.
admin-tariff-add-usage =
    Формат: <code>/tariff_add &lt;дни&gt; &lt;цена&gt; [валюта] [трафик_гб] [trial]</code>
    Пример: <code>/tariff_add 30 299 rub 100</code>
    Пробный: <code>/tariff_add 3 0 rub 10 trial</code>
    дни — от 1 до 3650; цена — число до 2 знаков после запятой, 0 значит бесплатно.
    валюта: rub, cny, usdt (по умолчанию rub).
    трафик — гигабайты; не указывайте или поставьте 0, тогда безлимит.
    Слово trial в конце делает тариф пробным: цена только 0, в магазине он не показывается, такой активный тариф может быть один.
    Покупателю видны 6 самых коротких тарифов в продаже. Пробный туда не входит.
admin-tariff-invalid = Неверный параметр: <b>{ $field }</b>.
admin-tariff-see-list = Список: /tariffs
admin-tariff-free = бесплатно
admin-tariff-trial = пробный
admin-tariff-trial-taken = Уже есть пробный тариф в продаже. Скройте его, потом включите другой.
admin-tariff-unlimited = безлимит
admin-tariff-traffic = { $gb } ГБ
admin-tariff-keys = ключей: { $count }
admin-tariff-hidden-keys = скрыт с продажи, ключей: { $count }
admin-tariff-edit-prompt =
    Тариф <b>{ $label }</b>.
    Пришлите новые значения одним сообщением, без команды.
    Пример: <code>30 299 rub 100</code>
    Сейчас: <code>{ $line }</code>
    Пропущенная валюта станет rub, пропущенный трафик — безлимит.
    Без слова trial тариф перестаёт быть пробным.
    Срок и трафик уже купленных ключей не меняются. Жду 10 минут.
admin-tariff-edit-usage =
    Формат: <code>&lt;дни&gt; &lt;цена&gt; [валюта] [трафик_гб]</code>
    Пример: <code>30 299 rub 100</code>
admin-tariff-added = ✅ Тариф добавлен и показан в продаже: <b>{ $label }</b>
admin-tariff-updated = ✏️ Тариф обновлён: <b>{ $label }</b>
admin-tariff-edit-keys-stay = Срок и трафик уже купленных ключей не меняются.
admin-tariff-shown = ▶️ <b>{ $label }</b> снова в продаже
admin-tariff-hidden = ⏸ <b>{ $label }</b> скрыт с продажи
admin-tariff-keys-stay = Уже купленные ключи работают как прежде.
admin-tariff-deleted = 🗑 Тариф <b>{ $label }</b> удалён
admin-tariff-delete-confirm = Удалить тариф <b>{ $label }</b>? Его ещё никто не покупал, он пропадёт совсем.
admin-tariff-in-use = Нельзя удалить: по этому тарифу уже есть ключи. Скройте его с продажи — купленные ключи останутся работать.
admin-tariff-none-active = ⚠️ Тарифов в продаже не осталось — купить ключ нельзя.
admin-tariff-too-many = ⚠️ В продаже { $count } тарифов, покупателю видны только { $max } самых коротких.
admin-tariff-not-found = Тариф не найден.
admin-tariff-progress-list = ⏳ Обновляю список тарифов…
admin-tariff-progress-on = ⏳ Возвращаю в продажу <b>{ $label }</b>…
admin-tariff-progress-off = ⏳ Скрываю <b>{ $label }</b> с продажи…
admin-tariff-progress-del = ⏳ Удаляю <b>{ $label }</b>…

# Посещённые сайты (D26), только админ
admin-sites-usage =
    Формат: <code>/sites &lt;id&gt;</code>
    id — users.id, telegram id или uuid ключа.
admin-sites-unknown = Не найдено.
admin-sites-empty = Заходов пока нет.
admin-sites-title = <b>Сайты</b> ({ $shown } из { $total })
admin-sites-row = <code>{ $host }</code> — { $seen }, соединений: { $hits }

# Страны подписки и подключений (D29), только админ
admin-geo-usage =
    Формат: <code>/geo &lt;id&gt;</code>
    id — users.id, telegram id или uuid ключа.
admin-geo-unknown = Не найдено.
admin-geo-empty = Адресов пока нет.
admin-geo-sub = <b>Подписка</b> ({ $shown } из { $total })
admin-geo-conn = <b>Подключения</b> ({ $shown } из { $total })
admin-geo-none = нет
admin-geo-row = { $country } <code>{ $ip }</code> — { $seen }

# Меню на кнопках (D21)
menu-support = Поддержка
menu-language = Язык
menu-language-title = Выберите язык
menu-subs = Мои подписки
menu-subs-title = Мои подписки
menu-apps = Ссылки на приложение
menu-apps-title = Ссылки на приложение
menu-apps-hint = Эти приложения открывают ссылку-подписку из бота. Если в магазине приложения нет, его нет в регионе этого аккаунта.
menu-apps-platform-hint = Установите приложение и добавьте в него ссылку-подписку из бота.
menu-apps-android = Android
menu-apps-ios = iOS
menu-apps-mac = Mac
menu-apps-windows = Windows
menu-price = Цена
menu-topup-custom = Своя сумма
menu-topup-amount = Напишите сумму пополнения сообщением — от { $min } до { $max }.
menu-topup-invalid = Не получилось распознать сумму. Напишите число от { $min } до { $max }.
