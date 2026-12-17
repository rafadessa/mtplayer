# Samsung (Tizen)

A pasta `packages/tizen/` está pronta para o Tizen Studio. Os passos abaixo foram conferidos nas páginas oficiais da Samsung em 17/12/2026. Nada foi testado em uma TV real, e o Tizen Studio não está instalado nesta máquina, então os menus não foram vistos funcionando.

Antes de começar: gere os pacotes com o seu domínio (veja `packages/LEIA-ME.md`). O pacote que está no repositório usa um endereço de exemplo.

## 1. Baixar e instalar o Tizen Studio

- Página oficial: https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html
- Versão atual: Tizen Studio 6.1 para Windows 64 bits. O instalador da IDE tem cerca de 660 MB.
- Não precisa instalar o Java: o Tizen Studio já traz o JDK. A página de requisitos ainda pede JDK 1.8, mas isso ficou desatualizado.
- Instale fora de `C:\Program Files`, para não precisar de administrador. O instalador avisa se a pasta exigir privilégio.
- Na instalação: aceite a licença, escolha as pastas do SDK e dos dados, clique em **Install** e, no fim, marque **Launch the Package Manager** e clique em **Finish**.

## 2. Instalar as extensões da TV e de certificados

No Package Manager, abra a aba **Extension SDK** e clique em **install** ao lado de:

- **TV Extensions-\<versão\>**
- **Samsung Certificate Extension**

Aceite as licenças em **Accept All**.

> A Samsung avisou que versões do Samsung Certificate Extension anteriores à 2.0.73 não criam mais certificados desde setembro de 2025. Instale a versão mais nova.

## 3. Ativar o Modo Desenvolvedor na TV

1. Na TV, abra o **Smart Hub**, entre em **Apps** e role até **App Settings**.
2. Digite **12345** no controle (ou no teclado numérico da tela).
3. No painel que abre, mude **Developer mode** para **On**.
4. Digite o IP do computador que vai se conectar à TV e clique em **OK**.
5. Reinicie a TV.

A TV e o computador precisam estar na mesma rede. Se o IP do computador mudar, refaça este passo.

## 4. Cadastrar a TV no Tizen Studio

1. **Tools > Device Manager**.
2. Clique em **Remote Device Manager** e em **+**.
3. Dê um nome, digite o IP da TV e a porta, e clique em **Add**. A página oficial não diz qual porta digitar; a porta interna do aparelho é a 26101.
4. Selecione a TV na lista e mude **Connection** para **On**.

## 5. Criar o perfil de certificado

1. **Tools > Certificate Manager**. Se aparecer "Migration for Certificate Profile", clique em **Cancel**.
2. Clique em **+**. Em tipo de perfil, escolha **Samsung**; em tipo de aparelho, **TV**; e avance.
3. Dê um nome ao perfil e avance.
4. Em author certificate, escolha **Create a new author certificate**, preencha os dados, entre com sua conta de desenvolvedor da Samsung e indique uma pasta de backup. Avance.
5. Em distributor certificate, escolha **Create a new distributor certificate**, defina o nível de privilégio e adicione o DUID da TV. O DUID aparece na TV em **Menu > Support > Contact Samsung > Unique Device ID**. Se a TV estiver conectada, o **+** ao lado dela adiciona o DUID sozinho.
6. Clique em **Finish**.

Guarde o certificado de autor (`author.p12`) em lugar seguro: as próximas versões do app precisam ser assinadas com o mesmo, senão a Samsung trata como outro app.

## 6. Importar o projeto

1. Copie a pasta `packages/tizen` para outro lugar, por exemplo `C:\Users\SEU_USUARIO\mtplayer-tizen`. O Tizen Studio cria arquivos dentro dela, e assim eles não entram no repositório.
2. **File > Import**, escolha **Tizen > Tizen Project** e clique em **Next**.
3. Marque a pasta raiz, clique em **Browse**, escolha a pasta copiada e clique em **OK**. Depois, **Next**.
4. Se aparecer "Not installed profile" ou "Not installed version", escolha **tv-samsung** e a versão da TV instalada. A página oficial usa **5.0** como exemplo e avisa que isso não muda o `required_version` do `config.xml`.
5. Marque o projeto e clique em **Finish**.

## 7. Rodar na TV

No **Project Explorer**, clique com o botão direito no projeto e escolha **Run As > Tizen Web Application**. O Tizen Studio compila, assina, instala e abre o app na TV.

Para ver erros, use **Debug As > Tizen Web Application**: o Web Inspector abre sozinho.

## 8. Gerar o .wgt para a loja

Clique com o botão direito no projeto e escolha **Build Signed Package**. O arquivo `.wgt` é criado na pasta do projeto, com o nome do projeto.

## 9. Publicar na loja da Samsung

1. Entre no TV Seller Office: http://seller.samsungapps.com/tv. Use uma Samsung Account e faça o cadastro de vendedor.
2. Em **Applications**, crie o app com nome, tipo e idioma padrão.
3. Em **App Package**, envie o `.wgt`. O envio já faz um pré-teste do pacote.
4. Preencha as informações do serviço: imagens, título e descrição, países, cobrança (marque **Free** se não houver pagamento), recursos e dados de teste.
5. Em **Distribute**, clique em **Request New Release**, escolha o grupo de modelos de TV e confirme.

O que a Samsung pede:

- Ícones em dois tamanhos: 1920×1080 (PNG transparente, até 300 KB) e 512×423 (PNG, até 300 KB). Estão em `app/packaging/icons/` como `logo-1920x1080.png` e `icon-512x423.png`.
- Uma imagem de fundo 1920×1080 (JPG, até 2 MB).
- 4 capturas de tela 1920×1080 (JPG, até 500 KB).
- Um arquivo de descrição da interface (PPTX) e o "App Description File".
- Pelo menos uma conta de teste para cada grupo de modelos.
- O título do app na loja tem de ser igual ao nome no `config.xml` (MTPLAYER).

Sobre a conta: quem se cadastra começa como **Public Seller**, que só publica nos EUA. Para publicar em outros países é preciso virar **Partner Seller**, com aprovação da Samsung e contrato. A página de cadastro não fala em D-U-N-S; ele aparece na verificação de vendedores comerciais.

## 10. O que muda em 2026

A Samsung está trocando o Tizen Studio por uma extensão do VS Code. A página oficial de TV ainda ensina o Tizen Studio 6.1, mas a Samsung avisou que vai descontinuar o Tizen Studio e que os recursos novos vão para o VS Code. O caminho no VS Code usa as extensões **Tizen Extension** e **Tizen TV** (editora samsungtvsdk). Se o Tizen Studio 6.1 deixar de funcionar, o caminho alternativo é esse.

## O que não foi confirmado

- "Permit to install applications": aparece em alguns modelos, mas não está na página oficial. Se aparecer na sua TV, ative.
- TVs de 2018 e anteriores: a página oficial descreve um único fluxo.
- A porta a digitar no Device Manager.
- Qual versão da TV escolher na importação para este projeto.
- Se o instalador do Tizen Studio 6.1 continua disponível para download. A página oficial aponta para ele.
