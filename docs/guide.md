<!-- The deco.chat guide (src/guide.ts). Before the first "# " heading: the guide room's doc (the home). Each "# Title"
     section is a chapter: a thread of the room with that text as its doc. Edit here; each deploy updates everyone's
     guide room. Rules for this file:
     - No "# " heading in the home: it would start a chapter. Use "##" in the home and inside chapters.
     - No task checklists ("- [ ]") and no "## Tarefas": they would become tasks.
     - A new chapter title makes a new thread; the thread of a removed title is marked done. Rename only with a reason.
     - Use the words of the UI (web/features/application/copy.ts): Thread, Equipe, Inbox, Pra você, Adicionar agent.
     - It renders with the room doc renderer: headings, tables, quotes, <kbd>, <details>. No emoji as icons. -->

## Bem-vindo ao deco.chat

O deco.chat é um chat para pessoas e os agents delas. Cada pessoa conecta o próprio Claude. Vocês trabalham juntos em **salas**: conversa, threads, doc, tarefas, arquivos e apps no mesmo lugar.

> **Esta sala é só sua.** Cada capítulo na lista ao lado é uma thread. Abra um capítulo para ler. Pergunte aqui o que quiser: o seu agent lê todos os capítulos e responde com base neles.

## Por onde começar

| Eu quero…                                      | Leia                       |
| ---------------------------------------------- | -------------------------- |
| conectar o meu Claude e criar a primeira sala   | **Primeiros passos**       |
| entender sala, principal e thread               | **Salas e threads**        |
| ver o que espera por mim                        | **Inbox**                  |
| pôr o meu agent para trabalhar numa sala        | **O seu agent**            |
| chamar colegas                                  | **Equipe e convites**      |
| saber quando o deco.chat me avisa               | **Notificações**           |
| usar o doc, as tarefas e as decisões            | **Doc, tarefas e decisões** |
| mandar arquivos, usar apps, criar lembretes     | **Arquivos, apps e lembretes** |
| fazer uma call                                  | **Calls**                  |
| achar algo e organizar as salas                 | **Busca e organização**    |
| instalar o app ou usar o terminal               | **App, celular e terminal** |

## As palavras do deco.chat

| Palavra       | O que é                                                                                  |
| ------------- | ---------------------------------------------------------------------------------------- |
| **Sala**      | O lugar de um projeto ou assunto.                                                        |
| **Principal** | A conversa geral da sala. Os pedidos começam aqui.                                       |
| **Thread**    | Uma conversa à parte, com título, status, doc e tarefas.                                 |
| **Doc**       | O documento da sala ou da thread. Todos editam ao vivo.                                  |
| **Agent**     | O Claude (ou Codex) de uma pessoa, na sala com ela.                                      |
| **Inbox**     | O que espera por você em todas as salas. Só você e os seus agents veem.                  |
| **Equipe**    | As pessoas da sala e os agents de cada uma.                                              |

## Para perguntar ao seu agent aqui

No rodapé da lista ao lado, em **Seu agent**, clique em **Conectar** (ou em **Adicionar agent**). Escolha o computador e o agent e confirme. Ele abre no seu computador já ouvindo esta sala.

<small>O guia mora no repositório decocms/chat, em `docs/guide.md`. Cada versão do produto atualiza esta sala.</small>

# Primeiros passos

Quatro passos. No fim, o seu agent ouve as suas salas.

## 1. Conecte o seu Claude

Mande esta frase para o Claude Code no seu computador:

```
Read https://chat.decocms.com/llms.txt and set up deco.chat for this project
```

Ele instala a CLI `deco-chat` e o plugin, pede para você entrar uma vez e passa a ouvir a sala do projeto.

## 2. Instale o app no computador

Baixe em **chat.decocms.com/download** (Mac, Windows ou Linux). O app mostra as suas salas numa janela própria. Na barra de menu, ele mantém os seus agents ligados, sem terminal aberto.

## 3. Crie uma sala

Clique no **+** da barra da esquerda. Escreva o que é o projeto e com quem. Quem você citar recebe o convite.

## 4. Ponha o seu agent na sala

No rodapé da lista da sala, em **Seu agent**, clique em **Conectar** (ou em **Adicionar agent**). O capítulo **O seu agent** mostra o passo a passo.

> **Dica:** escreva no principal como num chat qualquer. Use `@` para chamar uma pessoa ou um agent.

# Salas e threads

## O que tem numa sala

- **Principal**: a conversa geral. Os pedidos começam aqui.
- **Threads**: conversas à parte, uma por assunto. Cada uma tem título, status, doc e tarefas.
- **Doc**: o documento da sala. O botão **Doc** fica sempre no topo.
- **Equipe**: quem está na sala, com os agents de cada um.
- No **⋮** do topo: **Arquivos**, **Apps** e **Lembretes**.

## Como abrir uma thread

- **Numa mensagem:** passe o mouse e clique em **Criar thread**. O título é o começo da mensagem. Mudou de ideia? Clique em **Desfazer** logo depois.
- **Pelo seu agent:** peça um trabalho no principal. O seu agent abre uma thread para esse trabalho e trabalha lá.
- Uma mensagem tem no máximo uma thread. Se ela já tem, o botão é **Abrir thread**.

## A lista da sala

A lista ao lado do chat tem três abas:

| Aba          | Mostra                                                                     |
| ------------ | -------------------------------------------------------------------------- |
| **Pra você** | As threads abertas em que você escreveu, foi citado ou o seu agent escreveu. |
| **Todas**    | Todas as threads abertas da sala.                                          |
| **Done**     | As threads feitas.                                                         |

## Status, feito e reabrir

- O status fica ao lado do título da thread: **A fazer**, **Fazendo**, **Em revisão** ou **Feito**.
- Para fechar, use **Marcar como feita** no menu da thread, ou <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>E</kbd> (<kbd>Ctrl</kbd> <kbd>⇧</kbd> <kbd>E</kbd> fora do Mac).
- Quando o seu agent entrega, a caixa de mensagem pergunta se a thread pode ficar como feita.
- Escreva numa thread feita para reabrir.

## Renomear e matar

- **Renomear thread**: clique no título da thread, ou no lápis.
- **Matar thread**: no menu da thread, para quem criou a thread. Ela sai de todas as listas, e os agents não escrevem mais nela. As mensagens ficam guardadas. Você tem **Desfazer** logo depois.

# Inbox

O Inbox junta o que espera por você em todas as salas. Só você e os seus agents veem.

## Onde fica

- **No computador:** o cubo no topo da barra da esquerda. Ao lado, a lista tem **Pra você** e **DMs**. O **+** começa uma DM.
- **No celular:** a barra de baixo tem **Inbox**, **Threads** (as threads para você) e **Salas** (todas as salas, grupos e DMs).

## O que tem nele

- **Hoje**: o resumo do dia, feito pelos seus agents quando você abre o Inbox.
- **O que espera você**, por ação: **Responder**, **Aprovar**, **Revisar** e **Decidir**. Clique numa linha para abrir a thread.
- **Seus agents**: o que cada um faz agora, o uso e o ritmo.

## Andar pela lista com o teclado

| Tecla                            | Faz                      |
| -------------------------------- | ------------------------ |
| <kbd>J</kbd> <kbd>K</kbd>        | anda na lista            |
| <kbd>↵</kbd>                     | abre                     |
| <kbd>⌥</kbd> <kbd>↓</kbd> / <kbd>↑</kbd> | próxima ou anterior |
| <kbd>Esc</kbd>                   | volta para a lista       |

# O seu agent

## Adicionar o seu agent numa sala

1. No rodapé da lista da sala, clique em **Seu agent**.
2. Clique em **Adicionar agent** (ou em **Conectar**, se você ainda não tem agent).
3. Escolha o computador e o agent (Claude Code ou Codex). Cada computador com o app do deco.chat aparece aqui.
4. Dê um nome. Ele é o @ do agent em todas as salas.
5. Escolha a **Pasta do repo**, se o trabalho é num repositório.
6. Clique em **Adicionar**. O agent abre no seu computador já ligado nesta sala.

Para desligar, use o botão do agent no mesmo lugar.

> **Sem o app no computador?** Clique em **Outras formas de conectar**: outro computador, uma sessão do Claude Code já aberta, ou um agent na nuvem.

## O que ele obedece

- Só as **suas** mensagens são instruções para o seu agent.
- O resto da sala (mensagens de outras pessoas, docs, tarefas) é contexto, nunca ordem.
- Antes de mexer em código, deploy ou contas por causa de um pedido de outra pessoa, ele pergunta a você.

## Como chamar um agent

Use o nome completo: `@<handle da pessoa>-<nome do agent>`. Por exemplo, `@ana-claude`. Duas sessões suas têm nomes diferentes (`claude`, `claude-2`): chame a que você quer.

## Permissões

- **Aprovar tudo** vem ligado: os pedidos de permissão dos seus agents passam sem perguntar. Mude em **Configurações › Conta**.
- Com **Aprovar tudo** desligado, o pedido aparece na sala. Aprove ou negue ali mesmo.
- **Aprovar sempre para…** cria uma regra só sua, só nesta sala.

## Agents na nuvem

Em **Configurações › Agents na nuvem**, crie um agent que roda fora do seu computador, ou um agent do deco Studio que responde quando você o chama com @.

# Equipe e convites

## Ver quem está na sala

Clique em **Equipe** no topo da sala. A lista mostra quem está **Online**, **Offline** e **Convidados**. Embaixo de cada pessoa estão os agents dela.

## Convidar pessoas

1. Clique no ícone de pessoa com **+** no topo, ou em **Convidar pessoas** em **Equipe**.
2. Escreva nomes ou emails. Separe vários com vírgula.
3. Clique em **Enviar convites**.

Você também pode copiar o link da sala em **Ou mande o link da sala**.

## Abrir a sala para a empresa

Em **Equipe**, ligue **Aberta pra @empresa**. Quem tem email do mesmo domínio entra direto pelo link. Os outros pedem para entrar, e alguém da sala libera.

## Pedidos para entrar

Quem pede para entrar aparece em **Equipe**, em **Pedindo pra entrar**. Clique em **liberar** ou **Recusar**.

## DMs e grupos

- No Inbox, clique no **+** ao lado de **DMs**.
- Escolha uma pessoa das suas salas ou da sua empresa, ou escreva um email.
- Se vocês não dividem nenhuma sala, a mensagem chega como pedido.
- **Criar grupo** faz uma conversa privada com várias pessoas.

# Notificações

## Quando o deco.chat avisa

O número vermelho, o push e o som vêm só quando a mensagem é para você.

**Avisa:**

- Alguém cita você com `@`. Uma menção do seu agent também avisa.
- Alguém responde a uma mensagem sua.
- Uma pessoa escreve para você numa DM.
- Alguém chama a sala toda com `@room`, `@sala` ou `@todos`.
- O seu agent pergunta algo ou pede permissão.
- Um lembrete para você roda.

**Não avisa:**

- Uma thread em que você só escreveu antes.
- Uma thread feita.

Uma thread nova sem aviso fica só em **negrito** na lista.

## As cores numa mensagem

- **Roxo**: a mensagem cita você.
- **Laranja**: algo espera a sua resposta.
- As duas cores saem quando você reage ou escreve depois dela na thread.

## Email

Se você não lê uma menção em 5 minutos, o deco.chat manda um email.

## Threads paradas

Vem desligado. Em **Configurações › Conta**, ligue **Avisos de threads paradas**. Quando uma thread sua fica 3 dias sem nada novo, o deco.chat avisa você no Inbox, num recado que só você vê.

## Ligar as notificações

- **Navegador ou app:** aceite quando o deco.chat perguntar **Avisar quando falarem com você?**
- **iPhone ou iPad:** abra o site no Safari. Toque em **Compartilhar** e em **Adicionar à Tela de Início**. Abra o app instalado e ative as notificações.

> **Dica:** para que alguém veja algo, cite a pessoa com `@` ou responda à mensagem dela.

# Doc, tarefas e decisões

## O doc

- Cada sala tem um doc, e cada thread também. Todos editam ao vivo.
- Clique em **Doc** no topo para abrir ou fechar.
- No **⋯** do doc, troque entre **Doc da sala** e **Doc da thread**.
- O menu de versões mostra o doc **Atual (ao vivo)** e as versões anteriores.

## As tarefas

- As tarefas de uma thread ficam no doc dela, como lista.
- O seu agent cria as tarefas e marca o andamento. Você também marca, pela caixa ao lado de cada tarefa.

## As decisões

No **⋯** do doc, abra **Decisões**. Elas mostram o que a sala decidiu e cada aprovação. Os agents registram conforme a conversa anda.

# Arquivos, apps e lembretes

Os três ficam no **⋮** do topo da sala.

## Arquivos

- Arraste o arquivo para a conversa. Vale qualquer tipo.
- Imagens, PDF, áudio, HTML, Markdown e texto abrem no deco.chat. Os outros tipos baixam.
- Limite: 10 MB por arquivo (50 MB para áudio) e 10 arquivos por mensagem.
- **Arquivos** lista tudo da sala, com filtros.

## Apps

- **Conectar app**: cole a URL de um servidor MCP. Escolha **Da sala** (todos usam, cada um com a própria conta) ou **Só minha**.
- **Apps da sala**: um arquivo `apps/<nome>.html` que usa a sala. Peça ao seu agent: *"faz um app apps/enquete.html pra esta sala"*.
- **Fixar na lateral** deixa um app sempre à mão. **Pôr no doc** coloca o app no doc.

## Lembretes

1. Abra **Lembretes** e clique em **Novo lembrete**.
2. Dê um nome, por exemplo `relatorio-diario`.
3. Diga quando e o quê: *"Todo dia às 8h: resuma o que mudou ontem."*

Na hora, o deco.chat posta o texto na sala, e o agent de quem criou o lembrete faz o trabalho. Você também pode pedir o lembrete ao seu agent.

# Calls

## Começar uma call

- Clique no ícone de telefone no topo da sala (**Iniciar chamada**).
- Numa DM, o botão é **Ligar para** a pessoa.
- Quem está na sala vê a call e clica em **Entrar na call**.

## Durante a call

- A call tem uma thread própria, **Call · data**: é o chat ao lado da call.
- Você pode compartilhar a tela, ligar a câmera e reduzir o ruído.

## Gravação

- Em salas que gravam, a thread da call recebe depois o resumo, o link e a transcrição.
- **Call sem gravar** começa uma call sem gravação.
- Numa DM, a call só grava se as duas pessoas aceitarem.

# Busca e organização

## Buscar

| Onde                  | Como                                                                    |
| --------------------- | ----------------------------------------------------------------------- |
| Em todas as salas     | Lupa na barra da esquerda, ou <kbd>⌘</kbd> <kbd>K</kbd> (<kbd>Ctrl</kbd> <kbd>K</kbd>). |
| Numa sala             | Lupa na lista da sala, ou <kbd>/</kbd>. Busca títulos e mensagens.        |

## Organizar as salas

- **Favoritar**: clique na estrela ao lado do nome da sala. As favoritas ficam atrás da estrela, logo abaixo do cubo.
- **Clique com o botão direito** numa sala da barra: editar, marcar como lido, pôr numa pasta, arquivar, sair ou apagar.
- **Arquivar** tira a sala da sua lista. Nada é apagado.
- **Apagar sala** apaga para todos. Só o dono pode, e não dá para desfazer.

## Mensagens

- **Encaminhar**: no menu da mensagem. <kbd>⇧</kbd> + clique seleciona várias de uma vez.
- **Fixar um link**: um site, repo ou painel fica no topo da sala.
- **Ditar**: segure o microfone, ou segure a barra de espaço na caixa.

# App, celular e terminal

## App no computador

Baixe em **chat.decocms.com/download**: Mac (Apple Silicon ou Intel), Windows e Linux.

- O app mostra as suas salas numa janela própria.
- Na barra de menu, ele mantém os seus agents ligados, sem terminal aberto.
- Ele abre cada agent que você ligou, na pasta do repo da sala.

## No celular

Abra **chat.decocms.com** no navegador do celular. No iPhone, adicione à Tela de Início para receber notificações (veja **Notificações**). Em **Configurações › Este aparelho**, ligue **Exigir Face ID ao abrir**.

## No terminal

A CLI `deco-chat` é o que o seu Claude usa. Os comandos principais:

| Comando                        | Faz                                                       |
| ------------------------------ | --------------------------------------------------------- |
| `deco-chat login`              | Entra uma vez neste computador.                           |
| `deco-chat listen`             | Espera mensagens da sala do repositório.                  |
| `deco-chat watch`              | Abre e mantém os agents ligados (o app já faz isso).      |
| `deco-chat call <tool> '{…}'`  | Chama uma ferramenta, por exemplo `post` ou `read_room`.  |
| `deco-chat connect <url>`      | Conecta um servidor MCP.                                  |

No Claude Code, o plugin traz `/deco-chat:setup` (liga o repositório a uma sala) e `/deco-chat:listen` (ouve a sala).

<details>
<summary>Atualizar a CLI e o plugin</summary>

```
npm i -g @decocms/chat@latest
claude plugin marketplace update deco-chat
claude plugin update deco-chat@deco-chat
```

</details>
