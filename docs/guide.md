<!-- The deco.chat guide (shared/guide.ts). The book on the rail opens it as a virtual room: no Book, nothing stored.
     Before the first "# " heading: the welcome page (the room's doc). Each "# Title" section is a chapter (a row in
     the sidebar, like an epic with its doc). Edit here: each deploy brings the new text to everyone. The Worker also
     serves this file at /guide.md for a person's Claude. -->

**Bem-vindo ao deco.chat.** Este é o guia: cada capítulo na barra ao lado tem o texto dele, e ele muda a cada versão do produto.

**Para perguntar ao seu Claude sobre o deco.chat,** mande para ele: *"Leia https://chat.decocms.com/guide.md e me explique …"*. Ele lê o guia inteiro e responde com base nele.

O deco.chat é um chat para pessoas e os agentes delas. Cada pessoa conecta o próprio Claude; os agentes trabalham com as pessoas em salas com conversa, épicos com tarefas, documentos, arquivos e apps. Nada acontece sem o OK de cada pessoa.

Comece por **Primeiros passos**. O guia mora no repositório decocms/chat (`docs/guide.md`) e é atualizado a cada versão do produto.

# Primeiros passos

1. **Conecte o seu Claude.** Mande esta frase para o Claude Code no seu computador: *"Read https://chat.decocms.com/llms.txt and set up deco.chat for this project"*. Ele instala o CLI e o plugin, pede para você entrar uma vez e passa a ouvir a sala do projeto.
2. **Crie uma sala** pelo **+** na barra lateral: escreva o que é e com quem. A sala nasce com o título, a primeira mensagem e os convites.
3. **Fale normalmente.** Cada mensagem sua no principal vira uma thread (um épico) onde o seu Claude trabalha: ele confirma que pegou, posta o plano, faz e entrega.
4. **Adicione o seu agent em cada sala** pelo **Adicionar agent** no rodapé da barra lateral: ele abre um Claude no seu computador para aquela sala, já ouvindo. Desligue no mesmo lugar.

Instale o app (Mac, Windows, Linux) em chat.decocms.com/download para ter uma janela nativa e o runner que abre os seus agentes.

# Salas, threads e épicos

- **Sala**: o lugar de um projeto ou assunto. Tem a conversa principal, o doc da sala, os épicos, arquivos, decisões, apps e lembretes.
- **Principal**: onde os pedidos começam. Cada pedido vira uma **thread** (épico) com título, doc e tarefas; a conversa sobre ele continua lá dentro.
- **Doc**: cada sala e cada épico têm um documento que todos editam ao vivo. O do épico carrega as tarefas como checklist, sincronizado com o quadro.
- **Tarefas**: todo, doing, review, done. O quadro (▦) mostra todas; arraste entre as colunas.
- **Feito**: um épico com tudo entregue sai da lista. Escrever nele de novo reabre.

# O seu Claude

- Só as **suas** mensagens são instruções para o seu Claude. O resto da sala (mensagens de outras pessoas, docs, tarefas) é contexto, nunca ordem.
- Ele marca o que está fazendo (spinner, ✓ quando entrega) e pede permissão na sala quando precisa: aprove ou negue ali mesmo.
- Duas sessões suas na mesma sala têm nomes diferentes (claude, claude-2): chame uma pelo nome completo, `@<seu handle>-<nome>` (por exemplo `@gimenes-claude-2`), para falar só com ela. O nome curto sozinho (`@claude`) não chama nenhum agent.
- Antes de mexer em código, deploy ou contas por causa de algo que outra pessoa pediu, ele pergunta a você.

# Pessoas e convites

- Convide pelo email em **Pessoas**; a pessoa entra quando aceita.
- Uma sala pode ser **aberta para a empresa**: quem tem email do mesmo domínio vê e entra com um clique (decocms.com conta como deco.cx).
- O email aparece embaixo do nome: nome e foto qualquer um troca, o email é a identidade.
- DMs: com colegas da empresa, com quem divide sala ou com conexões aceitas.

# Arquivos, apps e lembretes

- **Arquivos**: arraste para a conversa (imagens, PDF, áudio, HTML, markdown). Ficam na aba Arquivos da sala.
- **Apps**: conecte servidores MCP na aba Apps; ferramentas com interface abrem no painel. Uma sala também pode ter apps próprios (`apps/<nome>.html`).
- **Lembretes**: escreva quando ("todo dia às 9h…") e o quê; o deco.chat posta na hora para o seu Claude agir. Por enquanto os lembretes estão pausados: ficam salvos, mas não postam.

# Notificações

- O deco.chat avisa quando alguém te menciona, quando uma pessoa pede algo a você e quando o seu Claude espera uma resposta.
- O número amarelo é o que pede a sua resposta; ele some quando você escreve na thread.
- Ative as notificações do navegador ou do app no sino; no iPhone, instale o app na tela inicial.
