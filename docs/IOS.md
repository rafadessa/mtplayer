# iOS

O app iOS ainda não foi gerado. Os passos foram conferidos na documentação oficial em 17/12/2026 e não foram executados.

## O que precisa

- Um Mac com Xcode 27 ou mais novo.
- Apple Developer Program: US$ 99 por ano (pode variar por país). Organização precisa de número D-U-N-S.

## Passos

1. No Mac, dentro da pasta `app`, com o app compilado com o seu domínio:

       npm install @capacitor/core
       npm install -D @capacitor/cli
       npm install @capacitor/ios
       npx cap init "MTPLAYER" com.rafadessa.mtplayer --web-dir dist
       npx cap add ios
       npx cap sync ios
       npx cap open ios

2. No Xcode, escolha o time de assinatura e o aparelho ou simulador.
3. Crie o registro do app no App Store Connect (botão "+" em Apps > **New App**).
4. No Xcode, gere o arquivo do app e envie para o App Store Connect. O caminho costuma ser **Product > Archive**; os nomes exatos dos menus não foram conferidos na página da Apple.
5. Teste com o TestFlight e depois envie para revisão.

## Pontos de atenção

- O iOS bloqueia conexões `http://` (App Transport Security). Como os servidores dos revendas costumam ser `http://`, o app precisa de uma exceção no `Info.plist`. Isso não foi conferido nesta pesquisa.
- A App Store pode pedir comprovação de direitos sobre o conteúdo que o app transmite.
