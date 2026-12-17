# Instalar o MTPLAYER na VPS

> **Este roteiro ainda não foi executado em uma VPS de verdade.** Ele foi escrito para Ubuntu 22.04/24.04 e Debian 12, com os comandos habituais de cada ferramenta. Se algum comando falhar na sua máquina, me mande a mensagem de erro.
>
> Os comandos com `sudo` precisam de um usuário com permissão de administrador. Troque `api.seudominio.com` pelo seu domínio em todos os lugares.

## 1. Antes de começar

- Um domínio ou subdomínio, por exemplo `api.seudominio.com`, com um registro A apontando para o IP da VPS. TVs e celulares só aceitam HTTPS, e o certificado é emitido para esse nome.
- Acesso por SSH à VPS.
- Portas 80 e 443 liberadas no firewall do provedor, se houver.
- A VPS de 2 núcleos, 8 GB de memória e 127 GB de disco atende com folga: o vídeo não passa por ela. Ela cuida só do login, do painel e da lista de canais e filmes.

## 2. Node.js

A versão testada no desenvolvimento foi a 24. O projeto exige a 22 ou mais nova.

```bash
sudo apt update
sudo apt install -y curl ca-certificates git
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

O `node -v` deve mostrar `v24.x`.

## 3. PostgreSQL

Gere uma senha com `openssl rand -hex 24` e cole no lugar de `TROQUE_ESTA_SENHA`.

```bash
sudo apt install -y postgresql
sudo -u postgres psql -c "CREATE USER mtplayer WITH PASSWORD 'TROQUE_ESTA_SENHA';"
sudo -u postgres psql -c "CREATE DATABASE mtplayer OWNER mtplayer;"
```

O comando com a senha fica no histórico do shell. Se a VPS for compartilhada com outras pessoas, apague a linha do histórico depois.

## 4. Código

```bash
sudo mkdir -p /opt/mtplayer
sudo chown "$USER:$USER" /opt/mtplayer
git clone https://github.com/rafadessa/mtplayer /opt/mtplayer
cd /opt/mtplayer
npm ci
npm run build
```

Se o repositório for privado, a VPS precisa de acesso a ele: cadastre uma chave SSH da VPS como chave de implantação (deploy key) no GitHub e clone com `git@github.com:rafadessa/mtplayer`. O `npm run build` gera o painel (`panel/dist`) e o app (`app/dist`), que o servidor publica em `/painel/` e `/app/`.

## 5. Configuração

```bash
cd /opt/mtplayer
cp .env.example .env
openssl rand -hex 32   # saída para JWT_SECRET
openssl rand -hex 32   # saída para APP_ENCRYPTION_KEY
nano .env
```

Preencha o `.env`:

```
DATABASE_URL=postgresql://mtplayer:TROQUE_ESTA_SENHA@127.0.0.1:5432/mtplayer
PORT=4000
PUBLIC_URL=https://api.seudominio.com
JWT_SECRET=<primeira saída>
APP_ENCRYPTION_KEY=<segunda saída>
ADMIN_EMAIL=seu@email.com
ADMIN_PASSWORD=<senha forte, com 8 caracteres ou mais>
ALLOW_SIGNUP=on
CREDIT_PRICE_CENTS=500
```

- `ALLOW_SIGNUP=on` deixa os revendas criarem a própria conta. Para cadastrar só você, use `off`.
- Pix: com `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET`, o pagamento é reconhecido sozinho. Sem eles, o revenda paga na chave `MANUAL_PIX_KEY` e você libera os créditos na aba Administração.
- `ALLOWED_HOST_PORTS`: portas aceitas para o servidor do revenda. Se o servidor dele usa outra porta, acrescente.
- `APP_ALLOWED_ORIGINS`: deixe vazio.

> **Guarde a `APP_ENCRYPTION_KEY` fora da VPS.** Ela protege as senhas dos servidores dos revendas. Sem ela, um backup do banco não serve, porque os códigos cadastrados não podem ser lidos. Trocar a chave depois de cadastrar servidores exige recadastrar os códigos.

## 6. Serviço

```bash
sudo useradd --system --no-create-home --shell /usr/sbin/nologin mtplayer
sudo chown -R mtplayer:mtplayer /opt/mtplayer
sudo chmod 600 /opt/mtplayer/.env

sudo tee /etc/systemd/system/mtplayer.service >/dev/null <<EOF
[Unit]
Description=MTPLAYER
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=mtplayer
WorkingDirectory=/opt/mtplayer
Environment=NODE_ENV=production
ExecStart=$(command -v node) /opt/mtplayer/server/src/index.js
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=full

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now mtplayer
sudo systemctl status mtplayer
curl http://127.0.0.1:4000/api/health
```

O `curl` deve responder `{"ok":true}`. As tabelas do banco e a conta de administrador são criadas no primeiro start. O `.env` é lido pelo próprio servidor; o systemd só define `NODE_ENV=production`.

Rode uma única instância. O limite de tentativas de login e o cache da lista de canais ficam na memória de cada processo.

## 7. HTTPS

```bash
sudo apt install -y caddy
sudo tee /etc/caddy/Caddyfile >/dev/null <<'EOF'
api.seudominio.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:4000
}
EOF
sudo systemctl reload caddy
```

O Caddy emite o certificado sozinho. Para isso, o domínio já precisa apontar para a VPS e as portas 80 e 443 precisam estar liberadas. Confira com `curl https://api.seudominio.com/api/health`.

## 8. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

A porta 4000 fica fechada para a internet. O servidor usa o cabeçalho `X-Forwarded-For` para identificar o cliente, e quem acessa a porta direto poderia forjar esse cabeçalho.

## 9. Primeiro acesso

- Painel: `https://api.seudominio.com/painel/`. Entre com `ADMIN_EMAIL` e `ADMIN_PASSWORD`; a aba **Administração** aparece para essa conta.
- App no navegador, para conferir: `https://api.seudominio.com/app/`.
- Pacotes das TVs: são gerados na sua máquina com `API_URL=https://api.seudominio.com npm run package -w app`. Veja `packages/LEIA-ME.md`.

O funcionamento do painel e do app está no `README.md`.

## 10. Mercado Pago

No painel do Mercado Pago, em Webhooks, cadastre:

- URL: `https://api.seudominio.com/api/webhooks/mercadopago`
- Evento: pagamentos

Copie a assinatura secreta para `MERCADO_PAGO_WEBHOOK_SECRET` e o token de acesso para `MERCADO_PAGO_ACCESS_TOKEN` no `.env`. Depois reinicie:

```bash
sudo systemctl restart mtplayer
```

## 11. Backup

```bash
sudo mkdir -p /var/backups/mtplayer
sudo chmod 700 /var/backups/mtplayer
sudo tee /usr/local/bin/mtplayer-backup.sh >/dev/null <<'EOF'
#!/bin/sh
set -e
DEST=/var/backups/mtplayer
STAMP=$(date +%F)
sudo -u postgres pg_dump -Fc mtplayer > "$DEST/banco-$STAMP.dump"
cp /opt/mtplayer/.env "$DEST/env-$STAMP"
find "$DEST" -type f -mtime +30 -delete
EOF
sudo chmod +x /usr/local/bin/mtplayer-backup.sh
sudo /usr/local/bin/mtplayer-backup.sh
sudo crontab -e
```

No crontab, acrescente a linha abaixo para rodar todo dia às 3h30:

```
30 3 * * * /usr/local/bin/mtplayer-backup.sh
```

- A cópia do `.env` guarda a `APP_ENCRYPTION_KEY`. A pasta `/var/backups/mtplayer` só pode ser lida pelo root, mas fica na mesma VPS: copie os arquivos para outro lugar (outro servidor, armazenamento de objetos ou seu computador).
- Para testar a restauração:

```bash
sudo -u postgres createdb mtplayer_teste
sudo -u postgres pg_restore -d mtplayer_teste /var/backups/mtplayer/banco-AAAA-MM-DD.dump
sudo -u postgres dropdb mtplayer_teste
```

## 12. Atualizar

```bash
cd /opt/mtplayer
git pull
npm ci
npm run build
sudo systemctl restart mtplayer
sudo systemctl status mtplayer
```

Os pacotes das TVs não mudam com isso. Eles só precisam ser refeitos se o endereço da API mudar.

## 13. Se algo der errado

```bash
sudo journalctl -u mtplayer -n 100 --no-pager   # mensagens do servidor
sudo systemctl status postgresql
curl http://127.0.0.1:4000/api/health            # o servidor responde?
sudo caddy validate --config /etc/caddy/Caddyfile
```

## O que este roteiro não garante

- Não foi testado em uma VPS real, nem em uma TV real, nem com um servidor Xtream de verdade.
- O pagamento automático do Mercado Pago foi testado só com o modo manual.
- A capacidade com muitos usuários ao mesmo tempo não foi medida.
