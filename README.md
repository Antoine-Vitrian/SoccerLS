# SoccerLS

Simulador de campeonatos de futebol com Python/FastAPI, React/TypeScript e SQLite. Aplicativo local, em português, com interface para computador e celular.

A interface usa um tema único azul-marinho com azul elétrico e violeta, inspirado nas noites de Champions League. Todos os campeonatos usam a mesma paleta, sem personalização manual do site. As cores dos clubes são preservadas nas camisas e escudos.

## Iniciar

Requisitos: Python 3.12+ e Node.js 20.19+ ou 22.12+.

```powershell
.\start.ps1
```

O script instala as dependências, compila o frontend e inicia o SoccerLS em **http://127.0.0.1:8001**. Se o PowerShell bloquear a execução de scripts, use `powershell -ExecutionPolicy Bypass -File .\start.ps1`. Use `Ctrl+C` para parar o servidor.

Os quatro clubes de demonstração têm 23 jogadores cada e uma liga com calendário pronto. Os dados são criados somente quando o banco está vazio. Você pode consultar tudo como visitante. Para jogar, use **Entrar → Criar conta**, cadastre seu acesso e escolha **Simular jogo**.

## Acesso e gestão compartilhada

Não há conta ou senha padrão. Crie uma conta com nome, e-mail e senha de pelo menos oito caracteres. Visitantes consultam times, elencos, jogos ao vivo, tabelas, estatísticas e campeões; criar, editar, excluir e controlar simulações exige login, inclusive nas chamadas diretas à API.

Todos os usuários conectados têm o mesmo acesso às ligas e aos times de todos. Não existem ligas privadas ou restrições por proprietário. Use **Sair da conta** para voltar ao modo visitante.

Em **Gerenciar ligas**, pesquise campeonatos, consulte uma edição, edite suas informações ou exclua uma edição específica ou o campeonato inteiro. Salvar uma edição exige confirmação. A exclusão apresenta uma confirmação com o alcance da remoção; cancelar preserva os dados. Excluir uma edição preserva as outras; excluir o campeonato remove todas as suas edições, partidas, estatísticas e títulos. Em ambos os casos, times e jogadores são preservados.

Antes da primeira partida, a edição permite ajustar participantes, formato e regras, reorganizando o calendário. Após o início, nome, logo e região continuam editáveis; para alterar as regras ou participantes, crie uma nova edição.

Senhas usam PBKDF2-HMAC-SHA256 com salt individual e 600 mil iterações. Sessões de sete dias usam cookie HttpOnly/SameSite Strict e tokens armazenados como hash; sair invalida a sessão no servidor. Há limitação de tentativas de autenticação e verificação de origem nas alterações. Referências: [armazenamento de senhas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) e [gestão de sessões](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Para servir por HTTPS, defina `SOCCERLS_SECURE_COOKIE=1`.

## Campeonatos e edições

- Cadastre nome, logo PNG/JPEG/WebP de até 2 MB e abrangência nacional, continental ou internacional. As cores do site são padronizadas automaticamente em todas as edições, inclusive as antigas.
- O país é informado para competições nacionais; nas continentais, escolha o continente. O país dos clubes é independente da região do campeonato.
- **Pontos corridos:** de 2 a 40 clubes, turno único ou turno e returno. Calendário pelo método circular, incluindo folgas para números ímpares.
- **Mata-mata:** 2, 4, 8, 16 ou 32 equipes. Escolha eliminatórias em jogo único ou ida e volta, com placar agregado. O formato da final é independente: jogo único ou ida e volta. Na ida não há pênaltis nem classificação antecipada. Se o confronto terminar empatado, a decisão vai diretamente aos pênaltis, sem gol qualificado ou prorrogação.
- **Grupos + mata-mata:** grupos com o mesmo número de times, ao menos dois clubes por grupo e ao menos um eliminado em cada grupo. Defina grupos e classificados; o total de classificados deve ser 2, 4, 8, 16 ou 32. A tabela considera apenas a fase de grupos e os cruzamentos são gerados automaticamente.
- **Liga + playoffs:** fase de pontos corridos em turno único ou turno e returno, seguida de eliminatórias entre os 2, 4, 8, 16 ou 32 melhores. O primeiro enfrenta o último classificado, o segundo enfrenta o penúltimo e assim por diante na abertura dos playoffs. A classificação da liga fica preservada durante as eliminatórias.
- Opções extras: final única em campo neutro, todas as partidas em campo neutro e disputa de terceiro lugar entre os derrotados das semifinais. Campo neutro remove os bônus de mando da posse e das chances. O terceiro colocado aparece no Hall dos Campeões.
- Modelos rápidos em **Formato e regras**: copa continental (ida e volta, final única neutra), copa de seleções (grupos e eliminatórias em campo neutro) e liga com playoffs. São configurações ajustáveis do simulador. A combinação de ida e volta com final única se inspira na [UEFA](https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-20-Match-system-knockout-phase-Online?contentId=5j1kwD2WHBsLErtGHWuxOA); a organização em liga seguida de playoffs é encontrada em competições como a [MLS](https://www.mlssoccer.com/playoffs/2025/news/audi-2025-mls-cup-playoffs-format-how-it-works). O simulador usa decisão direta nos pênaltis e não reproduz integralmente esses regulamentos.
- Pesquise participantes por nome, inclusive sem acentos, e filtre por país e por tipo de equipe: clube ou seleção. Os filtros preservam as equipes selecionadas.
- As regras e o formato ficam fixados depois da primeira partida da edição. A opção de personalização manual de cores foi removida.
- Use **Nova edição** para disputar novamente o campeonato, reaproveitando sua configuração e participantes. É possível mudar formato, regras e times antes de criar a nova edição.
- Os seletores de campeonato e edição permitem consultar temporadas anteriores. Resultados, classificação, notas e estatísticas são independentes por edição.
- A aba **Tabela** mostra somente a classificação completa da edição selecionada, com pontuação, jogos, vitórias, empates, derrotas, gols e últimos resultados. Competições por grupos mostram suas tabelas; mata-mata mostra o chaveamento. O layout tem espaçamento compacto para uso com zoom de 100%; no celular, a tabela completa permite rolagem horizontal.
- O **Hall dos Campeões** registra campeão e vice de cada edição concluída, com filtros por campeonato, região e edição, além do ranking de títulos. A identidade dos clubes vencedores é preservada mesmo se o clube for editado depois.

## Amistosos

Na aba **Amistosos**, escolha mandante e visitante em dois painéis. Use as setas para alternar país, campeonato/série e equipe; também é possível escolher diretamente nas listas ou usar as setas esquerda e direita do teclado com o seletor em foco. Os campeonatos/séries correspondem à edição mais recente das ligas nacionais cadastradas. **Todos os clubes** reúne os clubes do país, inclusive os que não têm liga, e **Seleções nacionais** reúne suas seleções. Não é possível enfrentar a própria equipe ou usar equipes com atletas em comum.

Clique em **Ajustar escalações** para trocar titulares e reservas no campo, mudar formação, postura e estratégias de ataque e defesa. Confirme a escalação de cada equipe; o botão **Iniciar amistoso** fica disponível após as duas confirmações. Alterar uma escalação exige confirmá-la novamente. As mudanças valem somente para a partida e preservam o cadastro dos times. É necessário entrar na conta para preparar e iniciar um amistoso.

A partida usa a central de transmissão, com pausa, alterações e opção de ir ao resultado. Empates são permitidos, sem disputa de pênaltis. Amistosos não geram campeonatos, títulos ou suspensões para as ligas; lesões estão desativadas. **Últimos amistosos** permite reabrir as 20 partidas mais recentes ou acompanhar uma transmissão em andamento.

## Times, escalação e estratégias

Em **Times e elencos**, alterne entre **Cards** e **Lista / tabela**. A tabela permite ordenar por equipe, país, GER, DEF, MEI, ATA e tamanho do elenco, consultar a formação e a situação da escalação e abrir a gestão do time. Busca e filtros funcionam nas duas visualizações; o navegador guarda a escolha. No celular, a tabela tem rolagem horizontal.

Cadastre nome, sigla, país, cidade, estádio, técnico, cor e escudo. Cada elenco pode ter até 50 atletas com nome, camisa exclusiva, idade, posição, habilidade de 1 a 99, nacionalidade e pé dominante. Defina um capitão e até três cobradores de pênaltis em ordem de prioridade.

Na aba **Clube** (ou **Seleção**), a seção **Uniformes do time** permite configurar o **Uniforme 1** (titular) e o **Uniforme 2** (reserva). Cada um tem dez modelos de camisa, com cor principal, cor secundária e cor da gola e detalhes, além de prévia imediata. Clique em **Salvar time** para guardar as escolhas. Nas partidas, o mandante usa o uniforme 1 e o visitante usa o uniforme 2.

Em **Tipo de equipe**, escolha **Clube** ou **Seleção nacional**. País da equipe e nacionalidade do jogador têm uma lista de países e seleções para escolher; clubes podem ter jogadores de qualquer nacionalidade.

Para uma seleção, escolha o país e abra **Elenco → Convocar jogadores**. A lista reúne os atletas já cadastrados daquela nacionalidade, inclusive os que jogam em clubes de outros países. Pesquise por jogador ou equipe de origem e filtre por posição. A convocação mantém o atleta no clube e preserva a identidade: nome, idade, posição, habilidade, pé e nacionalidade acompanham o cadastro de origem. Camisa, capitão, prioridade de pênalti, titulares e estratégia são próprios da seleção. Camisas repetidas são ajustadas automaticamente ao convocar.

Uma seleção também pode cadastrar atletas novos com sua nacionalidade. Os limites de 50 jogadores, onze titulares e capitão único valem para clubes e seleções. O mesmo atleta não pode representar duas equipes na mesma edição; clube e seleção com atletas em comum devem jogar edições separadas. Para excluir um cadastro de origem ou mudar sua nacionalidade, primeiro desfaça as convocações correspondentes. Partidas já iniciadas preservam os dados registrados no início do jogo.

O campo interativo permite escolher os titulares e trocar jogadores. Formações: 4-3-3, 4-4-2, 4-2-3-1, 3-5-2 e 5-3-2. O time precisa de onze titulares, um goleiro, capitão e ao menos um cobrador para participar de uma competição. Clubes em preparação podem ser salvos como rascunho.

Na aba **Escalação**, as camisas dos jogadores de linha mostram o uniforme titular cadastrado; o goleiro mantém a camisa padrão. Arraste um titular sobre outro para trocar as posições, puxe atletas de qualquer parte da linha da tabela para o campo ou solte um titular na lista para retirá-lo. Você também pode clicar numa posição e depois na linha do jogador, ou selecionar a linha primeiro e clicar no campo. Funciona com mouse e toque; `Esc` cancela o arraste. Goleiros só podem ocupar o gol. Clique em **Salvar time** para guardar a escalação.

Na aba **Escalação**, escolha a postura equilibrada, ofensiva ou defensiva e combine:

| Ataque | Efeito |
| --- | --- |
| Equilibrado | Construção variada |
| Posse de bola | Mais controle do meio-campo |
| Contra-ataque | Explora espaços, principalmente contra pressão alta |
| Pelas pontas | Mais força ofensiva pelos lados |
| Bolas longas | Jogo direto e menor posse |

| Defesa | Efeito |
| --- | --- |
| Equilibrada | Equilíbrio entre pressão e desgaste |
| Pressão alta | Mais controle do meio, mais desgaste e faltas, vulnerabilidade a contra-ataques |
| Bloco baixo | Proteção defensiva, conservação de energia e menor controle do meio |
| Marcação individual | Mais força defensiva e faltas, vulnerabilidade pelas pontas |
| Por zona | Organização e ocupação de espaços |

Salve as alterações antes de sair. As estratégias influenciam o motor de simulação; não garantem vitórias. Edições e partidas já disputadas preservam os dados usados em cada jogo.

O GER exibido no campo considera a posição escalada. A seta para baixo mostra quantos pontos o atleta perde em relação ao seu geral natural. Posições do mesmo grupo têm redução de 3%, funções relacionadas de 6,5% e funções distantes de 16%, com arredondamento para pontos inteiros. Ao devolver o jogador à posição natural, ele recupera o GER original. A regra é compartilhada com o motor da partida. Ao selecionar uma posição, a lista de reservas mostra o GER ajustado para aquela função e permite ordenar por ele.

## Regras, lesões e suspensões

Ao criar uma edição, defina quantos amarelos acumulados suspendem por um jogo (1 a 10), quantos jogos de suspensão recebe um expulso (1 a 5), se lesões estão ativadas e a duração mínima e máxima de recuperação (1 a 12 rodadas). Para uma duração fixa, use o mesmo valor no mínimo e no máximo.

Na central do time, a aba **Disponibilidade** mostra, por edição, cartões acumulados, atletas aptos, suspensos, lesionados, jogos restantes de suspensão, rodadas de recuperação e rodada de retorno após lesão. Lesões contam rodadas do campeonato, inclusive folgas; suspensões são cumpridas nos jogos do clube. Lesão sofrida na rodada 1 por três rodadas impede as rodadas 2, 3 e 4, com retorno na rodada 5.

Jogadores indisponíveis são retirados dos relacionados e substituídos automaticamente por reservas adequados à posição. Cadastre reservas suficientes; se não houver atletas aptos para completar onze, a partida não inicia e informa o problema. Cartões, suspensões e lesões são separados por edição e zerados em uma nova disputa.

## Partidas e notas

A transmissão usa um único ritmo padrão, sem seletores de duração ou velocidade. Cada cena recebe tempo para concluir os passes, as conduções e as corridas necessárias. A duração total depende das jogadas da partida. Preferências antigas de velocidade e duração são ignoradas.

Cada minuto tem um lance principal. Na construção normal, há apenas um passe, condução ou recuperação por minuto, inclusive na estratégia de posse de bola. O histórico **Últimas jogadas** mostra uma entrada por minuto e mantém o destaque de uma finalização mesmo durante a reposição. Finalizações, defesas, rebotes e cobranças preservam os movimentos necessários para concluir o mesmo lance.

O ritmo é dinâmico: passes, conduções, finalizações e reposições têm tempos mais curtos, e cada lance comum leva de 0,7 a 4 segundos. Os movimentos de uma mesma jogada são acelerados juntos, preservando o momento do chute e a atualização do placar. Nas três partidas de referência, o tempo caiu mais 42–47%, de cerca de seis minutos para aproximadamente 3–4 minutos. Partidas diferentes podem durar mais ou menos.

Somente os pênaltis mantêm o ritmo mais lento, tanto durante a partida quanto na disputa final. Preparação e introdução preservam ao menos 4,5 segundos; a cobrança durante o jogo mantém ao menos 5,5 segundos, e o resultado de cada cobrança da disputa final, ao menos 3,5 segundos. O contato que origina um pênalti e sua câmera conservam os tempos anteriores.

O placar, a autoria do gol e a comemoração aguardam a chegada do chute na animação. As atualizações do servidor alimentam uma sequência de cenas completas: um lance em andamento termina antes de o seguinte começar, inclusive quando a conexão entrega vários minutos juntos. O fim de jogo aguarda as cenas pendentes. Pausar congela a reprodução; Ir ao resultado encerra a exibição imediatamente. O lado de ataque muda depois dos acréscimos do primeiro tempo.

As opções de passe consideram distância, espaço para receber, pressão e adversários entre o portador e o destino. Sem um passe seguro, o jogador pode procurar espaço conduzindo; os companheiros próximos oferecem apoio em diagonal. Depois de tocar, o passador procura outro ângulo, enquanto o restante da equipe mantém a estrutura e o defensor mais próximo pressiona. Posse de bola privilegia combinações; jogo direto procura progressão; ataque pelas pontas valoriza largura. São aproximações visuais de princípios do [FIFA Training Centre sobre apoio e movimentação](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/sessions/support-and-off-the-ball-movements.php), [passes e recepção](https://www.fifatrainingcentre.com/en/practice/elite-sessions/in-possession/john-peacock-passing-and-receiving.php), [combinações no último terço](https://www.fifatrainingcentre.com/en/practice/elite-sessions/in-possession/combination-play-in-the-final-third.php) e [transição defensiva](https://www.fifatrainingcentre.com/en/practice/elite-sessions/transition-to-defending/defensive-transitions.php). O motor continua uma reconstrução 2D dos eventos simulados, não uma reprodução do motor do EA Sports FC.

O campo usa sequências de movimento por ação: conduções com a bola aos pés, corridas de apoio, passes curtos, lançamentos, cruzamentos e recomposição. Os jogadores começam cada sequência onde terminaram a anterior. O goleiro se movimenta e se estica na finalização; a defesa pode terminar em encaixe, rebote afastado pela zaga ou bola espalmada para escanteio. No escanteio, atacantes e marcadores ocupam os dois postes antes do cruzamento ou do escanteio curto. Faltas próximas da área posicionam a barreira. O lateral é cobrado pelo jogador mais próximo, a saída no meio fica com um atacante e o impedimento aparece com o atacante além da linha.

Faltas e cartões distinguem o infrator de quem recebe o direito à cobrança: a posse e a bola parada ficam com o adversário. A ação seguinte executa a reposição correspondente, incluindo escanteios, faltas, laterais e tiros de meta. Estatísticas de defesas, escanteios e faltas acompanham os eventos gerados. Os movimentos 2D são reconstruções da simulação de futebol, com distâncias estimadas. Partidas antigas recebem a nova reconstrução sem sortear novamente os resultados.

A central da partida abre em **Jogo 2D**, um campo animado em Canvas com Konva. As bolinhas numeradas identificam as duas equipes. O destaque acompanha a bola e identifica o destinatário de cada passe. Na faixa do campo você vê quem passou, quem recebeu, o tipo de passe e a distância estimada. Em **Últimas jogadas**, role a lista para consultar os lances recentes e as finalizações. O servidor salva a reconstrução das trajetórias junto com os lances da partida. O campo fica horizontal no computador e vertical no celular.

Use **Nomes**, **Trajetória**, **Animar** e **Ampliar** para ajustar a transmissão. Clique numa bolinha ou use **Destacar jogador** para consultar o atleta. A animação respeita a preferência de movimento reduzido do sistema e pode ser ligada pelo botão **Animar**. O modo **Formação** preserva a visão com camisas e marcadores de gols, cartões e substituições. Os autores dos gols continuam abaixo do placar, com camisa e minuto.

As abas **Visão geral**, **Escalações** e **Notas da partida** separam o campo e os lances, os atletas em campo/reservas/substituídos e as avaliações individuais. Os marcadores de gols e cartões continuam registrados na escalação depois que um jogador sai. O minuto a minuto mostra apenas gols, cartões, substituições, pênaltis, acréscimos, início, intervalo e fim. Os destaques de gols e cobranças mostram autor, equipe e placar. A torcida comemora o gol e reage com decepção ao pênalti perdido. Use o controle de som para ativar ou silenciar; a preferência fica salva no navegador.

O ritmo padrão considera a trajetória da bola e o deslocamento mais longo dos jogadores em cada ação, com tempo de domínio e preparação. Assim, um passe comprido ou uma recomposição exigem mais tempo que um toque curto. Os pênaltis têm preparação e câmera próprias, depois do contato mostrado no campo. Há acréscimos jogados nos dois tempos e relógio em 45+N e 90+N. Depois do gol, os jogadores voltam ao meio antes da saída de quem sofreu o gol. O servidor preserva o relógio, as cenas e os eventos para retomar a partida.

Nos pênaltis, a câmera mostra o gol pela visão do cobrador. A trajetória em azul indica o ponto de chegada da bola e a linha amarela acompanha o salto do goleiro. Depois do lance, use **Rever cobrança** no minuto a minuto. O replay também está disponível no resumo da partida. As direções e a altura são reconstruções visuais do resultado simulado.

Com a bola rolando, **Alterar equipe** pausa o jogo e abre a área técnica. Arraste um reserva até o titular ou selecione os dois jogadores em qualquer ordem. Faça o mesmo entre dois titulares para trocar suas posições. No celular, arraste pela alça ao lado do número ou toque nos dois atletas. Você pode desfazer trocas e alternar entre os times sem perder as edições. Ajuste formação, postura, ataque e defesa e use **Aplicar e continuar**. Se você já tinha pausado, o jogo continua parado até você escolher **Continuar**.

As mudanças valem somente para o jogo atual e afetam o restante da simulação, preservando placar e lances anteriores. São até cinco substituições por equipe. Quem saiu, foi expulso ou se lesionou não pode retornar. Após aplicar mudanças numa equipe, você assume as suas substituições, exceto trocas forçadas por lesão. A aba **Escalações** mostra os dois times em campinhos e mantém a lista detalhada de atletas e eventos.

O técnico automático avalia trocas em diferentes momentos do segundo tempo. O cansaço e a situação do placar influenciam a chance de mexer. Para escolher a dupla que sai e entra, considera energia, GER ajustado à posição, encaixe tático e cartões. Quando precisa do resultado, prioriza renovar opções ofensivas. Quando está à frente, dá mais peso à proteção da vantagem. Em confrontos de ida e volta, considera também o agregado. A escolha é ponderada e inclui variação, permitindo que um reserva de GER menor entre. O lance a lance informa o motivo da troca e a energia do atleta que saiu. Lesões podem exigir trocas antes, respeitando o limite de cinco.

Os cartões de tática mostram a vantagem e a desvantagem da postura, do ataque e da defesa selecionados. As escolhas afetam força dos setores, posse, ritmo das chances, qualidade das finalizações, recuperações, faltas e desgaste. Na reconstrução 2D, também mudam o número de passes de apoio, a progressão da bola, a largura e a altura das linhas. A configuração compartilhada fica em `shared/tactics.json`.

Ao rolar para além do placar principal, um placar compacto permanece fixo no topo com escudos, resultado e minuto. Ele também acompanha a partida nas outras abas, inclusive **Estatísticas**, e permite voltar ao jogo com um clique. O placar usa o estado atual do servidor e desaparece ao encerrar a partida.

O motor considera habilidade, posição escalada, energia, presença do capitão, mando de campo, postura, estratégias, expulsões e reservas. O meio-campo determina a posse; ataque contra defesa e qualidade das finalizações determinam as chances. Atacantes e pontas tendem a marcar mais. Há gols, assistências, pênaltis, faltas, cartões, desarmes, lesões, defesas, escanteios, acréscimos e até cinco substituições automáticas por time.

As **notas de 1 a 10** usam ações da partida: gols, assistências, defesas do goleiro, desarmes, chances perdidas e disciplina. Defensores recebem ajustes por gols sofridos e partidas sem sofrer gol. As notas ao vivo usam somente lances já ocorridos. Ao fim, o melhor em campo é registrado. Reservas que não entraram não recebem nota.

Em **Estatísticas**, cada aba mostra apenas o indicador escolhido: gols na artilharia, assistências, notas médias, cartões na disciplina e prêmios de melhor em campo. Os rankings e seus resumos são filtrados pela edição selecionada. As notas médias são médias aritméticas por participação. Gols nas cobranças da disputa de pênaltis ficam separados do placar normal e não contam para a artilharia.

O backend gera a simulação em uma transação ao iniciar o jogo e revela seus eventos de acordo com o relógio. Repetir a chamada de início não sorteia outro resultado. A área técnica usa o elenco registrado no início e recalcula apenas os minutos seguintes às alterações.

## Desenvolvimento

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --reload --port 8001
```

Em outro terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Vite: http://127.0.0.1:5173, com proxy para o backend na porta 8001. Após `npm run build`, o FastAPI também serve o frontend na porta 8001. Fontes e escudos são servidos localmente; depois da instalação das dependências, o aplicativo não depende de serviços externos.

Banco: `backend/data/soccerls.db`. A variável `SOCCERLS_DB` permite usar outro arquivo. As migrações preservam os dados e transformam os campeonatos antigos em primeiras edições. Antes da atualização para a versão 2 foi criada uma cópia em `backend/data/backups/`. Para cópias manuais, pare o servidor ou use a API de backup do SQLite, que inclui transações do WAL.

O aplicativo escuta em `127.0.0.1`. API interativa: **http://127.0.0.1:8001/docs**. As consultas são públicas; alterações exigem o cookie de sessão obtido pelo login ou cadastro.

| Método | Rota | Função |
| --- | --- | --- |
| GET | `/api/bootstrap` | Times, campeonatos, edições, posições e formações |
| GET | `/api/auth/me` | Conta da sessão atual ou `null` |
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Cadastro, entrada e saída |
| POST / PUT | `/api/teams`, `/api/teams/{id}` | Cadastro e edição dos clubes |
| GET | `/api/teams/{id}/availability` | Disponibilidade por edição; filtro opcional `league_id` |
| GET | `/api/players` | Catálogo de atletas únicos e equipe de origem; filtro opcional `country` pela nacionalidade |
| POST | `/api/leagues` | Novo campeonato ou nova edição com `competition_id` |
| PUT | `/api/leagues/{id}` | Edição; regras e participantes alteráveis antes da primeira partida |
| DELETE | `/api/leagues/{id}` | Excluir edição; corpo com `confirm_name` igual ao nome da edição |
| DELETE | `/api/competitions/{id}` | Excluir campeonato completo; corpo com `confirm_name` igual ao nome do campeonato |
| GET | `/api/leagues/{id}` | Calendário, classificação, grupos, chaveamento e estatísticas |
| GET | `/api/hall` | Campeões e vices; filtro opcional `competition_id` |
| GET | `/api/matches/{id}` | Estado visível e notas dos jogadores |
| GET | `/api/live-matches` | Placares compactos atuais das partidas em andamento |
| POST | `/api/matches/{id}/start` | Início idempotente da simulação |
| POST | `/api/matches/{id}/control` | `pause`, `resume`, `speed` ou `finish` |
| POST | `/api/matches/{id}/changes` | Alterações de uma ou das duas equipes durante a pausa. Use `?resume=true` para retomar ao aplicar. |

## Verificações

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm run build
npx playwright install chromium
npm run test:e2e
npm run format:check
```

Os testes usam bancos temporários, sem alterar seus campeonatos. Verificam calendário, três formatos completos, classificação, avanço e pênaltis, campeões, novas edições, notas, táticas, cartões, lesões, migrações, cadastros, upload de escudos, filtros, tema padrão, pausa e retomada, autenticação, acesso compartilhado, confirmações de gestão, exclusão e preservação de clubes, placar flutuante e layout em computador e celular.

O cansaço é calculado durante cada partida, com variações aleatórias por jogador e por minuto. Cada atleta começa com energia cheia ao entrar em campo; a intensidade defensiva influencia o desgaste. Não há resistência física para cadastrar. O desgaste fica preservado ao pausar ou recarregar o jogo.

Em **Elenco** e **Escalação**, clique no título de qualquer coluna de jogador para ordenar em ordem crescente ou decrescente. Os filtros de cada coluna podem ser combinados com a busca geral. Colunas numéricas também aceitam comparações, como `>=80` em GER e `<25` em Idade.
