# 把服务器放到一台 Linux 上

一台机器、一个程序、一个 SQLite 文件，前面一个管 https 的代理。例子里应用叫 `notes`，程序叫 `notes-server`，网址是 `notes.example.com`，换成自己的。服务器怎么写见 `SERVERS.md`。

**试过哪些写在最后一节。systemd 和 nginx 没有真的跑过。**

## 放在哪

| 地方 | 是什么 | 谁能动 |
|---|---|---|
| `/opt/notes/releases/0.1.0/` | 解开的包，每一版一个文件夹 | 只有 root 能写 |
| `/opt/notes/current` | 链接，指向正在用的那一版 | 只有 root |
| `/etc/notes/notes.env` | 变量和密钥 | 只有 root 能读；systemd 读了交给程序 |
| `/var/lib/notes/` | 数据库，不在程序的文件夹里，换版本碰不到它 | 只有 `notes` |
| `/var/backups/notes/` | 备份 | 只有 `notes` |

## 第一次装

在自己的电脑上 `verx pack -t server-linux-x64 --release`（或 `-arm64`），把 `.tar.gz` 传过去。下面都用 root：

```sh
useradd --system --no-create-home --shell /usr/sbin/nologin notes
install -d -m 755 /opt/notes/releases/0.1.0
install -d -m 700 /etc/notes
install -d -m 700 -o notes -g notes /var/lib/notes /var/backups/notes
tar -xzf notes-server-0.1.0-linux-x64.tar.gz -C /opt/notes/releases/0.1.0 --strip-components=1 --no-same-owner
ln -s releases/0.1.0 /opt/notes/current

(umask 077; cat > /etc/notes/notes.env) <<'END'
NOTES_PORT=8080
NOTES_DB=/var/lib/notes/notes.db
NOTES_KEY=在这里填
END
```

密钥不要写在命令里，会留在历史记录和 `ps` 里；也不要写进 `.service`，谁都能看。

`/etc/systemd/system/notes.service`：

```ini
[Unit]
Description=Notes server
After=network.target
StartLimitIntervalSec=60
StartLimitBurst=5

[Service]
User=notes
EnvironmentFile=/etc/notes/notes.env
WorkingDirectory=/opt/notes/current
ExecStart=/opt/notes/current/notes-server
Restart=always
RestartSec=2
# 缺设置时退出码是 2，重试也没有用。
RestartPreventExitStatus=2
# 停的时候：最多等请求 5 秒（drain_ms），再等写到一半的写完。比两样加起来长。
TimeoutStopSec=15

StateDirectory=notes
StateDirectoryMode=0700
UMask=0077
NoNewPrivileges=yes
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
PrivateDevices=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX

[Install]
WantedBy=multi-user.target
```

```sh
systemctl daemon-reload && systemctl enable --now notes
curl --fail http://127.0.0.1:8080/readyz    # ok
journalctl -u notes -f                      # 一个请求一行 JSON
```

- `TimeoutStopSec` 到了还没退，systemd 会强行结束它。库不会坏，没提交的那次写入会丢。有更慢的写入就加长。
- **处理请求时崩了，整个进程就退出**（退出码 101），手上别的请求也断了：Blood 接不住这种错。`Restart=always` 过 2 秒再拉起来，已提交的数据都在。原因在 `journalctl -u notes` 里。
- 一分钟里拉起 5 次以后还要再拉，systemd 就不再试，服务一直停着；崩掉和起不来都算在内。修好后 `systemctl reset-failed notes` 再启动。能让它崩的请求被人反复发，也会走到这一步；宁可一直拉的，写 `StartLimitIntervalSec=0`。
- 放在容器里就没有 systemd：`docker run --restart unless-stopped …`。缺设置（退出码 2）时它也会一直重试，先看日志。
- 上面三条照文档写的，**都没有真的试过**。

## 前面的代理

服务器只说 http。它听哪个地址由设置定，写错时说出名字，退出码 2：

- **代理和它在同一台机器上**：不用设，默认只听 `127.0.0.1`。防火墙只开 80 和 443。
- **服务器在容器里**：容器里的 `127.0.0.1` 外面访问不到，设 `NOTES_HOST=0.0.0.0`，端口只映射到本机，代理照旧连 `127.0.0.1:8080`：
  `docker run -p 127.0.0.1:8080:8080 -e NOTES_HOST=0.0.0.0 …`。
  不能写成 `-p 8080:8080`：那样整个网络都能绕过代理直接访问，Docker 开的端口常常也不受防火墙管。

Caddy（证书自己申请、自己续）：

```
notes.example.com {
    request_body {
        max_size 10MB
    }
    header Strict-Transport-Security "max-age=86400"
    reverse_proxy 127.0.0.1:8080 {
        lb_try_duration 10s
    }
}
```

`lb_try_duration`：换版本的那一两秒里，新来的请求等着，不报错。

nginx（证书用 certbot 等另外办）：

```nginx
server {
    listen 443 ssl;
    server_name notes.example.com;
    ssl_certificate     /etc/letsencrypt/live/notes.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/notes.example.com/privkey.pem;
    client_max_body_size 10m;
    add_header Strict-Transport-Security "max-age=86400" always;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
    }
}
```

nginx 自己不会等：换版本时有一两秒回 502。

`Strict-Transport-Security`（HSTS）让来过的浏览器在这段时间里只用 https 来。它写在代理里，因为服务器自己只说 http。**说出去就收不回**：证书坏了，来过的人在这段时间里进不来。所以先写一天（86400），用几周没有问题再改成一年（31536000）。两份例子里这一行都没有试过。

## 备份

`notes-server backup 文件` 是应用自己的几行，里面用 `data/database_backup`（见 `SERVERS.md`）。它是另一个进程，服务器照常读写。**不要直接复制 `notes.db`**：最近提交的还在旁边的 `-wal` 里。

`/etc/systemd/system/notes-backup.service`：

```ini
[Unit]
Description=Back up the notes

[Service]
Type=oneshot
User=notes
EnvironmentFile=/etc/notes/notes.env
UMask=0077
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/lib/notes /var/backups/notes
ExecStart=/bin/sh -c 'exec /opt/notes/current/notes-server backup /var/backups/notes/$$(date -u +%%Y%%m%%dT%%H%%M%%SZ).db'
# 只在上一步成功后才删旧的。
ExecStartPost=/usr/bin/find /var/backups/notes -name '*.db' -mtime +14 -delete
```

`/etc/systemd/system/notes-backup.timer`：

```ini
[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
```

`systemctl enable --now notes-backup.timer`。同一块磁盘上的备份挡不住磁盘坏，要再传一份到别处；里面是全部内容，传出去前先加密。

## 换新版

```sh
v=0.2.0
systemctl start notes-backup && readlink /opt/notes/current     # 备份成功才往下；记住旧版是哪个
install -d -m 755 /opt/notes/releases/$v
tar -xzf notes-server-$v-linux-x64.tar.gz -C /opt/notes/releases/$v --strip-components=1 --no-same-owner
ln -sfn releases/$v /opt/notes/next && mv -T /opt/notes/next /opt/notes/current
systemctl restart notes
curl --fail --retry 10 --retry-delay 1 --retry-all-errors http://127.0.0.1:8080/readyz
```

新版启动时自己升级数据库的表，成功了才开端口。

## 退回旧版

```sh
ln -sfn releases/0.1.0 /opt/notes/next && mv -T /opt/notes/next /opt/notes/current
systemctl restart notes
```

数据库不退：表只往前升，旧程序看到它不认识的新步骤会跳过，照常启动。所以**新版只加表、加可以为空的列**，要删、要改名的放到再下一版，那时已经没有会退回去的旧程序。退回后不用恢复备份，新版写进去的也还在。

## 从备份恢复

只在库坏了或内容被误删时用；备份之后写的都会没有。

```sh
systemctl stop notes
install -d -m 700 -o notes -g notes /var/lib/notes/before
mv /var/lib/notes/notes.db* /var/lib/notes/before/         # 连 -wal 和 -shm 一起挪走，不能留
install -m 600 -o notes -g notes /var/backups/notes/备份.db /var/lib/notes/notes.db
systemctl start notes
```

隔一段时间真的恢复一次试试，没有恢复过的备份不能算有。

## 试过什么

2026-12-28，用 `e2e/serving` 的 Linux 包：

- **在容器里照着走过一遍**（OrbStack，arm64，Alpine）：第一次装、换新版、退回旧版、写着的时候备份、从备份恢复。变量文件程序的用户读不到，程序没有任何特权，日志里没有密钥。
  旧程序在新版升级过的库上照常读写；从备份恢复后内容正好是备份那一刻的。
- 容器里没有 systemd，是用 shell 照它的意思做的（用 root 读变量，换成 `notes` 用户，去掉特权，发 SIGTERM）。**两个 `.service` 和 `.timer` 没有真的装过**，第一次用时先 `systemd-analyze verify`；建用户在容器里用的是 `adduser`。
- **Caddy** 2.11.9 在 Mac 上真的跑过，用它自己发的证书：换版本时停了一秒多，同时发的 40 个请求全是 200，最慢 1.3 秒；11 MB 的正文回 413。申请真的证书没有试。
- **服务器放在容器里、端口映射到本机没有试**：上面走的那一遍，服务器和请求都在同一个容器里。
- **nginx 没有试**，手边没有。x64 的包只转译着跑过，没有照这一页走。
