# Пространства на облачном сервере (Redroid)

Redroid запускает Android прямо в Docker-контейнере. Контейнеры делят ядро
сервера, поэтому одно пространство в простое занимает ~0,5–1 ГБ ОЗУ, а не
2 ГБ, как эмулятор на ноутбуке.

## Какой сервер брать

- Linux x86_64 (Ubuntu 22.04/24.04), **не** ARM.
- 4 ГБ ОЗУ на 2–3 пространства, 8 ГБ на 5–7.
- Обычная виртуалка (KVM) подходит, нужен root, чтобы загрузить модуль ядра.
- **Важно для России:** выбирай хостинг, чей адрес открывается из РФ без VPN
  (проверь с телефона в РФ, что открывается `http://IP-сервера`).

## 1. Модуль binder

```bash
sudo apt install -y linux-modules-extra-$(uname -r) docker.io docker-compose-v2
sudo modprobe binder_linux devices="binder,hwbinder,vndbinder"
echo 'binder_linux' | sudo tee /etc/modules-load.d/redroid.conf
echo 'options binder_linux devices=binder,hwbinder,vndbinder' | sudo tee /etc/modprobe.d/redroid.conf
```

## 2. Образ с Google Play

Официальный образ Redroid идёт без Google Play. Собери образ с GApps
скриптом [redroid-script](https://github.com/ayasa520/redroid-script):

```bash
git clone https://github.com/ayasa520/redroid-script && cd redroid-script
python3 redroid.py -a 13.0.0 -mtg      # MindTheGapps
# получится образ redroid/redroid:13.0.0_mindthegapps
```

И в `.env` рядом с `docker-compose.yml`:

```
REDROID_IMAGE=redroid/redroid:13.0.0_mindthegapps
SILO_TOKEN=длинный-случайный-пароль
```

Google считает такое устройство «несертифицированным». Чтобы Play Store
пускал и пуши (FCM) работали, зарегистрируй Android ID каждого пространства:

```bash
docker compose exec space1 sh -c "sqlite3 /data/data/com.google.android.gsf/databases/gservices.db \"select * from main where name='android_id';\""
```

Число из ответа вставь на https://www.google.com/android/uncertified и
подожди 10–30 минут.

## 3. Запуск

```bash
docker compose up -d
docker compose logs -f hub
```

Хаб слушает только `127.0.0.1:8080`. Наружу его выставляем через HTTPS
(push-уведомления без HTTPS не работают), например Caddy с доменом:

```
silo.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

## 4. Вход в аккаунты

Открой `https://silo.example.com` на телефоне, войди паролем из `.env`,
выбери пространство и прямо с экрана телефона войди в Google, поставь
Riot Mobile / Max.
