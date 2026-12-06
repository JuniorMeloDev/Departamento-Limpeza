# Departamento-Limpeza

Aplicação Next.js com App Router, componentes JSX e PostgreSQL no Neon.

## Configuração

Se o banco foi criado pelo Neon Launchpad, o `.env.local` já contém a conexão e a senha inicial do painel. Abra o endereço de resgate que está nesse arquivo e vincule o banco à sua conta Neon antes de cadastrar voluntários. Projetos ainda sem vínculo expiram em 72 horas. [Documentação do Neon Launchpad](https://neon.com/blog/neon-launchpad)

### Configurar outro banco

1. Crie um projeto PostgreSQL no [Neon](https://console.neon.tech/) para o Departamento de Limpeza.
2. Copie `.env.example` para `.env.local` e preencha `DATABASE_URL` com a conexão do projeto. Use uma senha administrativa forte, com pelo menos 16 caracteres, em `ADMIN_PASSWORD`. Para gerar a chave de sessão de `SESSION_SECRET`, use `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.

### Executar localmente

Com Node.js 24, execute os comandos abaixo na pasta do projeto.

```sh
npm ci
npm run db:migrate
npm run dev
```

Acesse `http://localhost:3000/admin` e entre com a senha configurada. A migração cria as tabelas e cadastra os seis setores iniciais uma única vez.

## Uso

- Em **Eventos**, crie o evento, informe as datas de sexta, sábado ou domingo e marque os turnos disponíveis em cada data. Em cada turno, você pode adicionar horários de trabalho com início e fim. Os horários de uma mesma data não podem se sobrepor. O formulário público continua recebendo a disponibilidade por turno. Em eventos de um dia, a data aparece no cabeçalho.
- Abra o evento e use **Copiar link**. O endereço inclui o nome e a primeira data do evento. Se o nome ou a data mudar, os links anteriores continuam funcionando. Cada inscrição pede o sexo do voluntário e registra a disponibilidade por turno marcado. As vagas são preenchidas por ordem de inscrição entre voluntários compatíveis. O sistema escolhe o setor disponível com menos pessoas e usa a ordem de cadastro dos setores para desempates.
- Em **Escala por turno**, confira as alocações de cada horário e a reserva do turno. Cada pessoa recebe até um horário por turno. As trocas manuais de setor ou horário respeitam a capacidade e as restrições do destino. Quando surge uma vaga compatível, o sistema aloca o primeiro voluntário elegível da reserva. Se um horário for retirado, as alocações dele continuam visíveis e podem ser movidas para outro horário.
- Abra **Responsáveis por setor** dentro do turno para salvar um ou mais nomes, um por linha. Use **PDF** para imprimir ou **Excel** para baixar uma planilha editável, do evento completo ou de um turno. As exportações mostram setores, horários, nomes, telefones, responsáveis e a reserva do turno, quando houver.
- Abra **Adicionar voluntário** dentro do turno para cadastrar pelo painel, mesmo com as inscrições públicas encerradas. Escolha uma vaga compatível ou use a alocação automática. Use **Excluir** na escala ou na reserva para retirar a pessoa do turno ou, se houver outras inscrições, do evento inteiro.
- Em **Setores**, configure as vagas de cada setor por horário. Quando o turno estiver sem horários cadastrados, a capacidade vale para o turno inteiro. Use 0 para bloquear novas alocações. Reduzir a capacidade ou desativar um setor preserva as alocações existentes.
- Os banheiros masculinos e femininos aceitam apenas voluntários do sexo correspondente, inclusive nas trocas feitas pelo painel. Para outros setores, escolha **Sem restrição**, **Somente homens** ou **Somente mulheres**.
- O link permite enviar inscrições enquanto o evento estiver aberto. O painel com os dados dos voluntários requer senha.

## Publicação

Para enviar o link a pessoas fora da rede local, publique o app em um serviço que execute Next.js, como a Vercel, usando Node.js 24. Configure as três variáveis de ambiente no serviço, aplique a migração no banco usado pela publicação e copie o link a partir do painel publicado.
