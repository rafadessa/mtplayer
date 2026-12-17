# Android (celular, Android TV e Google TV)

O app Android ainda não foi gerado. O app web será empacotado com o Capacitor 9. Os passos foram conferidos na documentação oficial em 17/12/2026 e não foram executados.

## 1. Instalar as ferramentas

- Node 24 ou mais novo (o mesmo que você já usa no projeto).
- Android Studio 2026.1.4 ou mais novo, com o SDK do Android (API 26 ou mais). Não precisa instalar o Java separado: o Android Studio já traz.
- Download: https://developer.android.com/studio

## 2. Preparar o projeto

Dentro da pasta `app`, com o app já compilado com o seu domínio (`VITE_API_URL=https://api.seudominio.com npm run build`):

    npm install @capacitor/core
    npm install -D @capacitor/cli
    npm install @capacitor/android
    npx cap init "MTPLAYER" com.rafadessa.mtplayer --web-dir dist
    npx cap add android

O `npx cap init` cria o `capacitor.config.ts`. Depois de cada compilação do app web, rode `npx cap sync` para copiar o `dist` para o projeto Android. Para abrir no Android Studio: `npx cap open android`.

## 3. Liberar o vídeo em http

A API é HTTPS, mas os servidores dos revendas normalmente são `http://`. No Android o app abre de um endereço `https://localhost`, e o WebView bloqueia tanto o texto simples quanto o conteúdo misto. Sem liberar isso, o login funciona e o vídeo não toca.

No `capacitor.config.ts`:

    server: { cleartext: true },
    android: { allowMixedContent: true },

A documentação do Capacitor diz que essas opções "não são para uso em produção". A alternativa mais restrita é um arquivo de configuração de segurança de rede que libera só os domínios dos servidores, o que não serve quando cada revenda usa um host diferente. Isso não foi testado.

## 4. Botão Voltar do controle

No Android, o botão Voltar fecha o app em vez de voltar uma tela, porque o app não usa o histórico do navegador. Isso precisa ser corrigido no código: instalar `@capacitor/app`, ouvir o evento `backButton` e chamar a função de voltar do app; na tela inicial, chamar `App.exitApp()`.

## 5. Android TV e Google TV

Para o app aparecer na TV:

- No `AndroidManifest.xml`, a activity principal precisa de um `intent-filter` com a categoria `LEANBACK_LAUNCHER`.
- Adicionar `uses-feature android.software.leanback` com `required="false"` e `uses-feature android.hardware.touchscreen` com `required="false"`.
- Adicionar `android:banner` na aplicação, com uma imagem de 320×180 px.
- Na Play Store: pelo menos uma captura de tela da TV e um banner de 1280×720 px.

As setas e o OK do controle devem chegar ao app como teclas de teclado, que o app já trata. Isso não foi testado.

## 6. Gerar o APK ou AAB assinado

No Android Studio: **Build > Generate Signed Bundle/APK**. Escolha **Android App Bundle** (para a Play Store) ou **APK** (para instalar direto). Em **Key store path**, clique em **Create new**, crie o arquivo `.jks` e guarde a senha. Escolha o tipo **release** e clique em **Create**. O arquivo sai em `android/app/build/outputs/`.

## 7. Publicar no Google Play

1. Crie a conta no Play Console: taxa única de US$ 25, com verificação de identidade.
2. Crie o app, preencha a ficha e suba o AAB em **Test and release**.
3. Conta pessoal criada depois de 13/11/2023: antes de pedir produção, o app precisa passar por um teste fechado com no mínimo 12 testadores por 14 dias seguidos. A análise costuma levar até 7 dias.

## 8. Amazon Fire TV

O Fire OS é um derivado do Android, então o app provavelmente roda. A distribuição é pela Amazon Appstore, com conta de desenvolvedor da Amazon e envio do APK ou AAB. Panasonic, TCL e Hisense têm modelos com Fire TV.
