# MTPLAYER

App de streaming multiplataforma com login por código e painel do revenda.

## Como funciona

1. O revenda se cadastra no painel e compra usuários (créditos) por Pix.
2. Com cada usuário, ele cadastra um código de acesso: informa o host do servidor, o usuário e a senha do servidor, e a senha que o cliente vai usar.
3. O cliente abre o app, digita o código e a senha. O servidor confere e devolve ao aparelho o host, o usuário e a senha do servidor do revenda.
4. O app mostra canais, filmes e séries. A lista vem do servidor do revenda, consultada pelo backend; o vídeo toca direto do servidor do revenda.

## Pastas

| Pasta | O que é |
| --- | --- |
| `server/` | API em Express com PostgreSQL: painel, app, administração e aviso do Mercado Pago |
| `panel/` | Painel do revenda e do administrador (React, Vite, Tailwind) |
| `app/` | App da TV (React, Vite). A compilação gera um único `index.html` |
| `db/schema.sql` | Tabelas do banco |
| `packages/` | Pacotes das TVs gerados por `npm run package -w app` |
| `docs/` | Passo a passo de cada plataforma |
| `DEPLOY.md` | Roteiro de instalação em uma VPS |

## Rodar no computador

Precisa de Node 22 ou mais novo e de um PostgreSQL.

1. `npm install`
2. Copie `.env.example` para `.env` e preencha `DATABASE_URL`, `JWT_SECRET`, `APP_ENCRYPTION_KEY`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`. Os dois segredos saem de `openssl rand -hex 32`.
3. `npm run dev:server` sobe a API em `http://localhost:4000`.
4. `npm run dev:panel` abre o painel em `http://localhost:5173`.
5. `npm run dev:app` abre o app em `http://localhost:5174`.

As tabelas e a conta de administrador são criadas na primeira subida do servidor.

Para instalar em uma VPS, siga o `DEPLOY.md`.

## Testes e compilação

- `npm test` roda os testes de ponta a ponta do servidor, com banco em memória.
- `npm run test:browser -w server` compila o app e percorre o fluxo dele no Chrome sem janela, com um servidor Xtream falso. Precisa do Chrome ou do Edge instalado.
- `npm run build` gera `panel/dist` e `app/dist/index.html`.
- `npm start` sobe o servidor, que também serve o painel em `/painel/` e o app em `/app/`.

## Pacotes das TVs

Com o endereço público da API definido, o comando abaixo gera a pasta `packages/`:

```
API_URL=https://api.seudominio.com npm run package -w app
```

No PowerShell, defina `$env:API_URL = "https://api.seudominio.com"` antes do comando.

- `packages/com.mtplayer.app_0.1.0_all.ipk`: pacote da LG (webOS), sem assinatura. Serve para instalar com o Modo Desenvolvedor ligado; para a loja da LG, o envio é pelo LG Seller Lounge.
- `packages/webos/`: o app da LG sem empacotar.
- `packages/tizen/`: projeto da Samsung, para abrir no Tizen Studio. O `.wgt` e a assinatura saem de lá, com o seu certificado.
- `packages/LEIA-ME.md`: instruções de cada pacote.

O pacote da LG é montado pelo `ares-package`, do webOS CLI. Com `ARES_PACKAGE` definido, o script usa a ferramenta desse caminho. Sem ela, ele baixa a ferramenta pelo `npx` na hora; esse segundo caminho não foi testado.

## Guias por plataforma

Cada guia traz o passo a passo para testar em uma TV e publicar na loja. Os passos foram conferidos na documentação oficial em 17/12/2026 e não foram executados em TVs reais.

- [Samsung (Tizen)](docs/SAMSUNG.md): Tizen Studio, certificado, Modo Desenvolvedor, `.wgt` e loja.
- [LG (webOS)](docs/LG.md): webOS CLI, Modo Desenvolvedor, `.ipk` e loja.
- [VIDAA (Hisense)](docs/VIDAA.md): cadastro de parceiro, que é só por convite.
- [Android](docs/ANDROID.md): celular, Android TV, Google TV e Fire TV.
- [iOS](docs/IOS.md)
- [Roku](docs/ROKU.md): exige um app à parte em BrightScript.
- [Outras TVs](docs/OUTRAS-TVS.md): qual sistema cada marca usa.

## Configuração

Todas as variáveis estão comentadas em `.env.example`. As que mais importam:

- `APP_ENCRYPTION_KEY`: protege as senhas dos servidores dos revendas. Se ela mudar, os códigos já cadastrados param de funcionar.
- `ALLOW_SIGNUP`: `off` fecha o cadastro de novos revendas.
- `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET`: Pix automático. Sem eles, o revenda paga na chave de `MANUAL_PIX_KEY` e o administrador libera os créditos.
- `ALLOWED_HOST_PORTS`: portas aceitas no host do servidor do revenda.
- `VITE_API_URL`: endereço público da API. Defina no ambiente antes de compilar o app para as TVs, por exemplo `https://api.seudominio.com`.

## Limites e pontos de atenção

- **A senha do servidor do revenda vai para o aparelho do cliente.** Ela fica criptografada no banco, mas é entregue no login porque o app precisa dela para tocar o vídeo. Quem tiver o aparelho pode extraí-la.
- **No computador, o servidor do revenda precisa liberar CORS.** Nos navegadores de computador o app usa o hls.js, que exige CORS. Nas TVs e nos celulares ele usa o player nativo, que não exige.
- **Use HTTPS** na API e no painel.
- **Não testado em TVs reais.** O app foi testado só no Chrome de computador. Ele é compilado para navegadores antigos (Chromium 56 e Safari 11) e evita recursos que faltam nas TVs de 2017 e 2018, mas isso foi conferido só por análise do pacote gerado.

## Próximos passos

- Testar em TVs reais e ajustar o que aparecer.
- Samsung: seguir `docs/SAMSUNG.md` e gerar o `.wgt`.
- Android e iOS: gerar os apps com Capacitor.
- Roku: escrever o app em BrightScript.
- Vidaa: depende do cadastro de parceiro.
