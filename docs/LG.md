# LG (webOS)

O pacote `packages/com.mtplayer.app_0.1.0_all.ipk` já está pronto e sem assinatura. Os passos abaixo foram conferidos na documentação oficial da LG em 17/12/2026, e os comandos foram testados na versão 3.2.6 do webOS CLI. Nada foi testado em uma TV real.

Antes de começar: gere os pacotes com o seu domínio (veja `packages/LEIA-ME.md`). O pacote que está no repositório usa um endereço de exemplo.

## 1. Instalar o webOS CLI

Precisa de Node 20 ou mais novo. A versão 3.2.6 do CLI exige Node 20 ou superior; a página de instalação da LG ainda cita Node 14 a 16, que é antigo.

    npm install -g @webos-tools/cli
    ares -V

Se já tiver o CLI antigo ("webOS TV" ou "webOS OSE"), desinstale antes.

## 2. Ativar o Modo Desenvolvedor na TV

1. Ligue a TV e confira que ela está na mesma rede do computador.
2. Na loja de apps da TV (LG Apps), procure "Developer Mode" e instale.
3. Abra o app e entre com uma conta de desenvolvedor da LG. É uma conta separada da conta comum da LG.
4. Ative "Dev Mode Status". A TV reinicia sozinha.

Em TVs mais antigas, o app "Developer Mode" aparece ao apertar cinco vezes o botão de configurações do controle. Isso não está na página oficial atual.

## 3. Cadastrar a TV no computador

O IP da TV aparece no app Developer Mode.

    ares-setup-device --add tv -i "host=IP_DA_TV" -i "port=9922" -i "username=prisoner"

## 4. Liberar a chave de acesso

1. Na TV, no app Developer Mode, abra "Key Server". Aparece uma senha de seis caracteres no canto de baixo da tela.
2. No computador, rode:

       ares-novacom --device tv --getkey

   Digite a senha que aparece na TV. Ela diferencia maiúsculas e minúsculas.
3. Confira a conexão:

       ares-device --system-info --device tv

## 5. Instalar e abrir o app

Na pasta do projeto:

    ares-install --device tv packages/com.mtplayer.app_0.1.0_all.ipk
    ares-launch --device tv com.mtplayer.app

Outros comandos:

    ares-launch --device tv --close com.mtplayer.app          # fechar
    ares-install --device tv --remove com.mtplayer.app        # remover
    ares-inspect --device tv --app com.mtplayer.app --open    # inspetor, para ver erros

## 6. Enviar para a loja (LG Content Store)

1. Crie a conta de vendedor no LG Seller Lounge: http://seller.lgappstv.com/seller/main/Main.lge. Pode ser pessoa física ou empresa.
2. Cadastre o app e envie:
   - o `.ipk`;
   - as imagens, incluindo o ícone de 400×400 px (`app/packaging/icons/icon-400.png`);
   - um "UX scenario", que é um roteiro de uso para os testadores da LG;
   - o "Self-checklist" preenchido com os seus resultados de teste. O modelo está em https://webostv.developer.lge.com/distribute/app-self-checklist.
3. A LG testa o app em três etapas (pretest, teste funcional e teste de conteúdo) antes de publicar.

O ID do app (`com.mtplayer.app`) não pode mudar depois de publicado, e não dá para reenviar a mesma versão: cada atualização precisa de um número novo em `app/package.json`.

## O que não foi confirmado

- Como a assinatura funciona no envio. A documentação oficial não diz se a LG assina o pacote enviado.
- Tamanhos e quantidade das capturas de tela.
- Os campos exatos dos formulários do Seller Lounge, que só aparecem dentro do portal.
