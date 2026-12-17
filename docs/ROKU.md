# Roku

O Roku não roda o app web. Ele exige um app em BrightScript com SceneGraph, que ainda não foi escrito. Os passos abaixo foram conferidos em 17/12/2026 por resumos de busca das páginas oficiais: developer.roku.com não abriu para leitura direta.

## 1. Conta

Crie uma conta Roku e inscreva-se no Roku Developer Program. É gratuito.

## 2. Ativar o modo desenvolvedor no aparelho

No controle: Home três vezes, Up duas vezes, Right, Left, Right, Left, Right. No diálogo que aparece, ative o instalador, defina uma senha e reinicie o aparelho.

## 3. Instalar um app para teste

1. Abra no navegador `http://IP_DO_ROKU`.
2. Entre com o usuário `rokudev` e a senha definida.
3. Na página "Development Application Installer", clique em **Upload**, escolha o `.zip` e clique em **Install**.

O `.zip` precisa ter na raiz: `manifest`, `source/` (com `main.brs`), `components/` e `images/`.

## 4. Publicar

1. No Developer Dashboard, em **Manage My Apps**, escolha o app e envie o pacote em **Package Upload**.
2. A certificação é obrigatória para apps públicos, e a Roku pede testes em vários modelos de aparelho antes do envio.
3. A cada versão publicada, aumente `major_version`, `minor_version` e `build_version` no `manifest`.
