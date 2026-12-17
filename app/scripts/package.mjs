// Monta os pacotes das TVs a partir do app compilado.
// Uso: API_URL=https://api.seudominio.com npm run package -w app
//
// A variável ARES_PACKAGE pode apontar para o executável ares-package (webOS CLI).
// Sem ela, o script usa o npx para baixar a ferramenta na hora.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { generateIcons } from './gen-icons.mjs';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rootDir = path.resolve(appDir, '..');
const outDir = path.join(rootDir, 'packages');
const iconDir = path.join(appDir, 'packaging', 'icons');
const apiUrl = (process.env.API_URL || '').trim().replace(/\/+$/, '');

if (!/^https:\/\/\S+$/.test(apiUrl)) {
  console.error('Informe o endereço público da API, com https. Exemplo:');
  console.error('  API_URL=https://api.seudominio.com npm run package -w app');
  process.exit(1);
}

const isWindows = process.platform === 'win32';

// No Windows, npm e as ferramentas instaladas por ele são scripts .cmd, que só rodam por shell.
// Para não depender de shell, o script chama o arquivo .js direto no Node.
function nodeScript(command) {
  if (!isWindows) return null;
  const npmBin = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin');
  if (command === 'npm.cmd') return path.join(npmBin, 'npm-cli.js');
  if (command === 'npx.cmd') return path.join(npmBin, 'npx-cli.js');
  if (!command.toLowerCase().endsWith('.cmd')) return null;
  try {
    // O shim do npm contém o caminho do .js, no formato "%dp0%\..\pacote\bin\comando.js".
    const shim = fs.readFileSync(command, 'utf8');
    const match = /%dp0%\\([^"\r\n]+\.js)"/i.exec(shim);
    if (!match) return null;
    const file = path.resolve(path.dirname(command), match[1]);
    return fs.existsSync(file) ? file : null;
  } catch {
    return null;
  }
}

function run(command, args, options = {}) {
  const script = nodeScript(command);
  const result = script
    ? spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', ...options })
    : spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

const npm = isWindows ? 'npm.cmd' : 'npm';
const npx = isWindows ? 'npx.cmd' : 'npx';

// 1. Compila o app já com o endereço da API, numa pasta separada para não mexer em app/dist
//    (que é o que o servidor publica em /app/).
const buildDir = path.join(appDir, 'dist-package');
console.log(`Compilando o app com VITE_API_URL=${apiUrl}`);
fs.rmSync(buildDir, { recursive: true, force: true });
if (run(npm, ['run', 'build:package'], { cwd: appDir, env: { ...process.env, VITE_API_URL: apiUrl } }) !== 0) {
  console.error('A compilação do app falhou.');
  process.exit(1);
}
const built = path.join(buildDir, 'index.html');
if (!fs.existsSync(built)) {
  console.error('app/dist-package/index.html não foi gerado.');
  process.exit(1);
}

// 2. Ícones.
generateIcons(iconDir);
const icon = (size) => path.join(iconDir, `icon-${size}.png`);
const { version } = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));

// 3. LG (webOS): pasta do app e pacote .ipk.
const webosDir = path.join(outDir, 'webos');
fs.rmSync(webosDir, { recursive: true, force: true });
fs.mkdirSync(webosDir, { recursive: true });
const appinfo = JSON.parse(fs.readFileSync(path.join(appDir, 'webos', 'appinfo.json'), 'utf8'));
appinfo.version = version;
fs.writeFileSync(path.join(webosDir, 'appinfo.json'), `${JSON.stringify(appinfo, null, 2)}\n`);
fs.copyFileSync(built, path.join(webosDir, 'index.html'));
fs.copyFileSync(icon(80), path.join(webosDir, 'icon.png'));
fs.copyFileSync(icon(130), path.join(webosDir, 'largeIcon.png'));
fs.copyFileSync(path.join(iconDir, 'splash.png'), path.join(webosDir, 'splash.png'));

fs.mkdirSync(outDir, { recursive: true });
for (const name of fs.readdirSync(outDir)) {
  if (name.endsWith('.ipk')) fs.rmSync(path.join(outDir, name));
}
const ares = process.env.ARES_PACKAGE
  ? { command: process.env.ARES_PACKAGE, args: [] }
  : { command: npx, args: ['--yes', '--package', '@webos-tools/cli', 'ares-package'] };
const ipkStatus = run(ares.command, [...ares.args, '--outdir', outDir, webosDir]);
const ipk = fs.readdirSync(outDir).find((name) => name.endsWith('.ipk'));
if (ipkStatus !== 0 || !ipk) {
  console.warn('Não foi possível gerar o .ipk. A pasta packages/webos está pronta para empacotar com o webOS CLI.');
}

// 4. Samsung (Tizen): pasta do projeto, pronta para o Tizen Studio.
const tizenDir = path.join(outDir, 'tizen');
fs.rmSync(tizenDir, { recursive: true, force: true });
fs.mkdirSync(tizenDir, { recursive: true });
fs.copyFileSync(path.join(appDir, 'tizen', 'config.xml'), path.join(tizenDir, 'config.xml'));
fs.copyFileSync(built, path.join(tizenDir, 'index.html'));
fs.copyFileSync(icon(117), path.join(tizenDir, 'icon.png'));

// 5. Aviso de como usar.
const readme = `# Pacotes das TVs

Gerados por \`npm run package -w app\` com a API em \`${apiUrl}\`.

**Se esse endereço for só um exemplo, gere de novo com o seu domínio antes de instalar.**

Se o endereço da API mudar, gere de novo:

    API_URL=${apiUrl} npm run package -w app

## LG (webOS)

${ipk ? `- \`${ipk}\`: pacote para instalar em uma TV com o Modo Desenvolvedor ligado (\`ares-install\`).` : '- O pacote \`.ipk\` não foi gerado; empacote a pasta \`webos/\` com o webOS CLI.'}
- \`webos/\`: o mesmo app sem empacotar, caso você queira mudar o \`appinfo.json\`.

O pacote não é assinado. Para a loja da LG, o envio é feito pelo LG Seller Lounge, com a sua conta.

## Samsung (Tizen)

- \`tizen/\`: pasta do projeto, pronta para abrir no Tizen Studio.

O \`.wgt\` final e a assinatura são feitos no Tizen Studio, com o seu certificado da Samsung. O \`config.xml\` usa IDs de exemplo (\`com.mtplayer\`) e um domínio de exemplo; troque pelo seu domínio e pelo ID que você registrar na Samsung, se quiser outro.

## Vidaa, Android, iOS e Roku

Ainda não têm pacote. Veja o \`README.md\`.
`;
fs.writeFileSync(path.join(outDir, 'LEIA-ME.md'), readme);

fs.rmSync(buildDir, { recursive: true, force: true });
console.log(`\nPacotes em ${outDir}`);
