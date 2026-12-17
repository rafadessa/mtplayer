# Pacotes das TVs

Gerados por `npm run package -w app` com a API em `https://api.seudominio.com`.

**Se esse endereço for só um exemplo, gere de novo com o seu domínio antes de instalar.**

Se o endereço da API mudar, gere de novo:

    API_URL=https://api.seudominio.com npm run package -w app

## LG (webOS)

- `com.mtplayer.app_0.1.0_all.ipk`: pacote para instalar em uma TV com o Modo Desenvolvedor ligado (`ares-install`).
- `webos/`: o mesmo app sem empacotar, caso você queira mudar o `appinfo.json`.

O pacote não é assinado. Para a loja da LG, o envio é feito pelo LG Seller Lounge, com a sua conta.

## Samsung (Tizen)

- `tizen/`: pasta do projeto, pronta para abrir no Tizen Studio.

O `.wgt` final e a assinatura são feitos no Tizen Studio, com o seu certificado da Samsung. O `config.xml` usa IDs de exemplo (`com.mtplayer`) e um domínio de exemplo; troque pelo seu domínio e pelo ID que você registrar na Samsung, se quiser outro.

## Vidaa, Android, iOS e Roku

Ainda não têm pacote. Veja o `README.md`.
