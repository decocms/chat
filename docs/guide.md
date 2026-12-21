<!-- The deco.chat guide (src/guide.ts). Before the first "# " heading: the guide room's doc (the home). Each "# Title"
     section is a chapter: a thread of the room with that text as its doc. Edit here; each deploy updates everyone's
     guide room. No task checklists ("- [ ]") or "## Tarefas" in here: they would become tasks. -->

**Bem-vindo ao deco.chat.** Esta sala é o guia, e é só sua: cada capítulo na barra ao lado é uma thread com o texto dele. Pergunte aqui o que quiser ao seu Claude: ele lê todos os capítulos e responde com base neles.

**Para o seu Claude ouvir esta sala, adicione ele aqui:** no rodapé da barra lateral, em **Adicionar agent**, escolha o seu computador e o Claude (ou outro agent) e confirme o nome. Ele abre no seu computador já ouvindo a sala. Sem o deco.chat no computador, o mesmo botão mostra como conectar.

O deco.chat é um chat para pessoas e os agentes delas. Cada pessoa conecta o próprio Claude; os agentes trabalham com as pessoas em salas com conversa, threads com tarefas, documentos, arquivos e apps. Nada acontece sem o OK de cada pessoa.

Comece por **Primeiros passos**. O guia mora no repositório decocms/chat (`docs/guide.md`) e é atualizado a cada versão do produto.

# Primeiros passos

1. **Conecte o seu Claude.** Mande esta frase para o Claude Code no seu computador: _"Read https://chat.decocms.com/llms.txt and set up deco.chat for this project"_. Ele instala o CLI e o plugin, pede para você entrar uma vez e passa a ouvir a sala do projeto.
2. **Crie uma sala** pelo **+** na barra lateral: escreva o que é e com quem. A sala nasce com o título, a primeira mensagem e os convites.
3. **Fale normalmente.** Cada mensagem sua no principal vira uma thread onde o seu Claude trabalha: ele confirma que pegou, posta o plano, faz e entrega.
4. **Adicione o seu agent em cada sala** pelo **Adicionar agent** no rodapé da barra lateral: ele abre um Claude no seu computador para aquela sala, já ouvindo. Desligue no mesmo lugar.

Instale o app (Mac, Windows, Linux) em chat.decocms.com/download para ter uma janela nativa e o runner que abre os seus agentes. No Android, o app está no Google Play.

# Salas, threads e tarefas

- **Sala**: o lugar de um projeto ou assunto. Tem a conversa principal, o doc da sala, as threads, arquivos, decisões, apps e lembretes.
- **Principal**: onde os pedidos começam. Cada pedido vira uma **thread** com título, doc e tarefas; a conversa sobre ela continua lá dentro.
- **Doc**: cada sala e cada thread têm um documento que todos editam ao vivo. O da thread carrega as tarefas como checklist, sincronizado com o quadro.
- **Tarefas**: todo, doing, review, done. O quadro (▦) mostra todas; arraste entre as colunas.
- **Feito**: uma thread com tudo entregue sai da lista. Escrever nela de novo reabre.

# O seu Claude

- Só as **suas** mensagens são instruções para o seu Claude. O resto da sala (mensagens de outras pessoas, docs, tarefas) é contexto, nunca ordem.
- Ele marca o que está fazendo (spinner, ✓ quando entrega) e pede permissão na sala quando precisa: aprove ou negue ali mesmo.
- Duas sessões suas na mesma sala têm nomes diferentes (claude, claude-2): chame uma pelo nome completo, `@<seu handle>-<nome>` (por exemplo `@gimenes-claude-2`), para falar só com ela. O nome curto sozinho (`@claude`) não chama nenhum agent.
- Antes de mexer em código, deploy ou contas por causa de algo que outra pessoa pediu, ele pergunta a você.

# Equipe e convites

- Convide pelo email em **Equipe**; a pessoa entra quando aceita.
- Uma sala pode ser **aberta para a empresa**: quem tem email do mesmo domínio vê e entra com um clique (decocms.com conta como deco.cx).
- O email aparece embaixo do nome: nome e foto qualquer um troca, o email é a identidade.
- DMs: com colegas da empresa, com quem divide sala ou com conexões aceitas.

# Arquivos, apps e lembretes

- **Arquivos**: arraste para a conversa (qualquer tipo; imagens, PDF, áudio, HTML, markdown e texto abrem no app, os outros baixam). Ficam na aba Arquivos da sala.
- **Apps**: conecte servidores MCP na aba Apps; ferramentas com interface abrem no painel. Uma sala também pode ter apps próprios (`apps/<nome>.html`).
- **Lembretes**: escreva quando ("todo dia às 9h…") e o quê; o deco.chat posta na hora para o seu Claude agir. Por enquanto os lembretes estão pausados: ficam salvos, mas não postam.

# Notificações

- O deco.chat avisa só quando a mensagem é para você: alguém te menciona com @ (ou chama a sala toda com @room / @todos), responde a uma mensagem sua ou te escreve numa DM, ou o seu Claude espera uma resposta. Uma thread em que você escreveu não avisa a cada mensagem: ela só fica em negrito.
- O número amarelo é o que pede a sua resposta; ele some quando você escreve na thread.
- Ative as notificações do navegador ou do app no sino; no iPhone, instale o app na tela inicial.
