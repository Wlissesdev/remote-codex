<div align="center">

# Remote Codex

**Seu terminal PowerShell no navegador — acessível com segurança pela sua rede Tailscale.**

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-ws-010101)
![xterm.js](https://img.shields.io/badge/xterm.js-6-2C2C2C)
![node-pty](https://img.shields.io/badge/node--pty-1.1-4B5563)
![Helmet](https://img.shields.io/badge/Helmet-8-0B7285)
![Tailscale](https://img.shields.io/badge/Tailscale-rede%20privada-242424?logo=tailscale&logoColor=white)
[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](./LICENSE)

</div>

---

## 📖 Sobre

O **Remote Codex** é um terminal web privado: ele expõe um shell real da sua máquina (por padrão, PowerShell) em uma interface no navegador, com suporte a execução do **Codex** via um botão dedicado. A conexão roda sobre WebSocket e é pensada para ser acessada de qualquer dispositivo — inclusive celular — pela malha privada do **Tailscale**, sem publicar nada na internet aberta.

O problema que ele resolve é simples: às vezes você está longe do computador e precisa de um terminal para acompanhar um processo, disparar um agente de código ou reiniciar algo. Em vez de abrir uma porta pública ou instalar um cliente SSH, o Remote Codex usa o `Tailscale Serve` para expor um endereço HTTPS privado (`*.ts.net`) e protege o acesso com autenticação por senha (hash bcrypt) e um conjunto de defesas no servidor.

O projeto é focado em segurança e em sobreviver a quedas de conexão: o servidor mantém um buffer circular do histórico e serializa o estado do terminal, de modo que um cliente que reconecta recebe um *snapshot* do que estava na tela. A autenticação, os *rate limits*, a validação de origem/host e a limpeza de variáveis sensíveis do ambiente do pseudo-terminal são tratadas pelo backend.

> [!NOTE]
> **Projeto completo.** O backend (`server/`), a interface web (`public/`), os utilitários (`scripts/`) e os testes (`test/`) estão todos incluídos. Rode `npm run check` para validar o ambiente antes de iniciar.

## ✨ Funcionalidades

- **Terminal real no navegador** via `node-pty`, com `TERM=xterm-256color` e suporte a cores truecolor.
- **Interface xterm.js** servida localmente como *vendor* (`/vendor/xterm.js`, `/vendor/xterm.css`, `/vendor/addon-fit.js`).
- **Streaming por WebSocket** (`/ws`) com limite de 8 clientes simultâneos e broadcast de saída para todos.
- **Snapshot na reconexão**: buffer circular de histórico + addon de serialização reconstroem a tela para quem reconecta.
- **Autenticação por senha** com hash **bcrypt** (custo 12) e sessão em cookie `httpOnly`, `SameSite=Strict` (e `Secure` quando acessível pelo domínio público).
- **Geração automática da senha inicial**: se não houver `AUTH_PASSWORD_HASH`, uma senha aleatória é criada e salva em `data/first-login.txt`.
- **Rate limiting**: 120 req/min na API e 10 tentativas/15 min no login; limite de sessões ativas e de verificações bcrypt concorrentes.
- **Defesas de rede**: allowlist de `Host`, checagem de mesma origem (`Origin`), CSP via Helmet, `X-Powered-By` desativado e `Cache-Control: no-store`.
- **Restrição de bind**: o host só pode ser `127.0.0.1` ou um IPv4 da faixa Tailscale (`100.64.0.0/10`), validado contra as interfaces de rede locais.
- **`PUBLIC_URL` obrigatoriamente HTTPS** e terminando em `.ts.net` (uso com `Tailscale Serve`).
- **Integração com o Codex**: detecta o binário (`where.exe codex`) e oferece o botão que envia `codex` ao terminal; ações `restart`/`new` reiniciam o shell.
- **Telemetria do sistema** a cada 4 s: uso de CPU, RAM, uptime, tamanho/estado do terminal, se o Codex está em execução, clientes conectados, hostname e sistema.
- **Heartbeat ping/pong** e verificação de validade da sessão a cada 10 s, encerrando conexões ociosas ou expiradas.
- **Limites de entrada** no WebSocket: tamanho de payload, taxa de mensagens/bytes por segundo e proteção contra clientes lentos.
- **Log em arquivo** (`data/server.log`) com rotação de 1 MB e encerramento controlado em sinais/exceções.

## 🛠️ Tecnologias

![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![ws](https://img.shields.io/badge/ws-WebSocket-010101)
![xterm.js](https://img.shields.io/badge/xterm.js-6-2C2C2C)
![node-pty](https://img.shields.io/badge/node--pty-1.1-4B5563)
![bcryptjs](https://img.shields.io/badge/bcryptjs-3-5C3EE8)
![helmet](https://img.shields.io/badge/helmet-8-0B7285)
![Express Rate Limit](https://img.shields.io/badge/express--rate--limit-8-4B5563)
![systeminformation](https://img.shields.io/badge/systeminformation-5-4B5563)
![Tailscale](https://img.shields.io/badge/Tailscale-rede%20privada-242424?logo=tailscale&logoColor=white)
![JavaScript ESM](https://img.shields.io/badge/JavaScript-ESM-F7DF1E?logo=javascript&logoColor=black)

## 📁 Estrutura do projeto

```
remote-codex/
├── server/
│   ├── server.js             # Express + WebSocket, rotas da API e ciclo de vida
│   ├── config.js             # Carrega .env, valida HOST/PORT/PUBLIC_URL e senha
│   ├── auth.js               # Sessões, login/logout e checagens de origem
│   ├── terminal-manager.js   # node-pty + xterm headless + buffer/snapshot
│   ├── circular-buffer.js    # Buffer circular do histórico do terminal
│   └── system-info.js        # Telemetria e detecção do Codex
├── public/
│   ├── index.html            # Tela de login + terminal
│   ├── styles.css            # Tema da interface
│   └── app.js                # Cliente xterm.js + WebSocket
├── scripts/
│   ├── password.js           # Define/gera a senha de acesso (bcrypt)
│   ├── check.js              # Valida Node, dependências e arquivos
│   ├── setup-tailscale.ps1   # Expõe o app via Tailscale Serve
│   └── setup-startup.ps1     # Inicia automaticamente no logon
├── test/
│   └── circular-buffer.test.js  # Testes do buffer de histórico
├── data/                     # Logs e artefatos locais (primeiro login)
├── .env.example              # Modelo das variáveis de ambiente
└── package.json
```

## 🚀 Como rodar localmente

Requer **Node.js ≥ 22**.

```bash
# 1. Instale as dependências
npm install

# 2. (Opcional) Copie o modelo de ambiente
copy .env.example .env      # Windows

# 3. Inicie o servidor
npm start
```

Na primeira execução sem `AUTH_PASSWORD_HASH`, o servidor gera uma senha aleatória e a grava em `data/first-login.txt`. Guarde-a em um gerenciador de senhas e apague o arquivo.

Ao subir, o servidor imprime a URL local (`http://127.0.0.1:8765` por padrão), o status do Codex e, se `PUBLIC_URL` estiver definido, um QR Code para o endereço Tailscale.

> Comandos auxiliares: `npm run check` (valida o ambiente), `npm run password` (define ou gera a senha), `npm run setup-tailscale` (expõe via Tailscale Serve), `npm run setup-startup` (inicia no logon) e `npm test` (testes do buffer de histórico).

## ⚙️ Configuração

Variáveis lidas de `.env` (veja `.env.example`):

| Variável | Descrição |
| --- | --- |
| `HOST` | Endereço de escuta; deve ser `127.0.0.1` ou um IPv4 Tailscale |
| `PORT` | Porta HTTP (padrão `8765`) |
| `PUBLIC_URL` | URL pública HTTPS `.ts.net` (Tailscale Serve) |
| `AUTH_PASSWORD_HASH` | Hash bcrypt da senha de acesso |
| `SESSION_HOURS` | Duração da sessão em horas (padrão `12`, entre 1 e 24) |
| `TERMINAL_CWD` | Diretório inicial do shell |
| `SHELL` | Shell a ser iniciado (padrão `powershell.exe`) |
| `HISTORY_BYTES` | Tamanho do buffer de histórico do terminal |

## 📄 Licença

Distribuído sob a **Licença MIT**. Veja [`LICENSE`](./LICENSE).

## Segurança: limites e operação

O Remote Codex inicia um shell real com as permissões da conta do sistema operacional. A allowlist de ambiente evita herdar a maioria dos segredos do processo Node, mas **não isola o terminal do sistema de arquivos ou dos recursos acessíveis à conta do Windows/Linux**.

Para uso real:
- Rode o processo com uma conta padrão dedicada, sem privilégios de administrador/root e com acesso somente aos arquivos necessários.
- Restrinja o Tailscale ACL aos seus dispositivos e mantenha o acesso por Tailscale Serve (HTTPS privado). Não exponha a porta 8765 à internet e não crie port forwarding.
- Mantenha o Tailscale atualizado, revise os dispositivos autorizados e remova os que não reconhecer.
- A sessão é mantida em memória; reiniciar o processo invalida todas as sessões ativas. O projeto ainda não tem MFA nem cadastro formal de dispositivos confiáveis.
- O log de auditoria é local e protegido por permissões do sistema de arquivos; não é um registro remoto inviolável.

### Alertas no celular (opcional)

1. Instale um cliente ntfy no seu telefone e crie ou selecione um tópico privado com nome aleatório longo.
2. No arquivo .env do servidor, configure NTFY_BASE_URL, NTFY_TOPIC e NTFY_TOKEN. O token fica somente no servidor; nunca o publique no GitHub nem no navegador.
3. Inscreva o telefone no mesmo tópico usando as credenciais apropriadas.
4. Reinicie o Remote Codex e teste uma nova sessão e o limite de tentativas de login.

Sem as três variáveis configuradas, nenhuma notificação push é enviada. Os alertas contêm somente tipo de evento, horário e, quando aplicável, contagem de tentativas — nunca comandos, conteúdo do terminal, caminhos locais ou credenciais. A notificação não prova uma invasão; ela sinaliza atividade que merece revisão.