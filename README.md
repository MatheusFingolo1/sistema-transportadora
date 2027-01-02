# Sistema da transportadora

Sistema web para controle da transportadora de combustíveis: cadastros de caminhões, motoristas, postos e bases, com perfis de acesso, anexos e histórico de todas as alterações.

**Etapa atual (1):** base do sistema, login, perfis e cadastros de Informações.
**Conciliação:** o escritório do posto que recebeu o produto precisa informar estoque inicial (00:00 do dia da descarga), descarga e estoque final (00:00 do dia seguinte) para concluir.
**Fretes a receber:** tela `/fretes`, por posto ou caminhão, com planilha para baixar. Só entram descargas conciliadas por todos os postos envolvidos. Frete = litros descarregados (arredondados ao múltiplo de 1.000 L mais próximo) × valor geral do dia, ou o valor especial da viagem. Viagens = litros ÷ capacidade do caminhão. O período é escolhido na tela.

## O que já existe

| Área | O que faz | Quem acessa |
|---|---|---|
| Caminhões | Ficha com placa, capacidade, compartimentos (confere se a soma bate com a capacidade e marca diferenças para revisão), documentos por categoria | Administrador edita; motorista consulta |
| Histórico administrativo do caminhão | Manutenções, trocas de pneus, rotas, abastecimentos, consumo médio (km/L) calculado, anexos | Só administrador, ou quem ele autorizar |
| Motoristas | Nome e número de acesso (5 primeiros dígitos do CPF) | Administrador; o motorista vê só a própria ficha |
| Postos | Dados e documentos do posto | Administrador e motoristas; cada posto vê só o próprio |
| Bases | Dados e documentos da base | Todos os usuários liberados |
| Usuários | Criar usuários, definir perfil, senha (cofre do administrador), autorizações | Só administrador |
| Histórico geral | Toda alteração com autor, data, valores anteriores, valores novos e motivo | Só administrador |

As permissões são aplicadas no próprio banco de dados (Row Level Security), não apenas nas telas.

### Como entrar

- **Administrador e posto:** e-mail e senha.
- **Motorista:** número de acesso (5 primeiros dígitos do CPF, com zeros) e senha.
- As senhas são definidas pelo administrador, que pode consultá-las depois no cofre (ficam criptografadas, e cada consulta fica registrada no histórico).

### Etiquetas na tela

- verde: dado real informado
- azul: valor calculado pelo sistema
- amarelo: pendente / aguardando definição
- roxo: exemplo de demonstração (nenhum no momento)
- vermelho: precisa de revisão
- preto: área de acesso restrito
- "não informado": campo sem dado (o sistema não inventa valores)

## Tecnologia

- [Next.js](https://nextjs.org) (site e telas) hospedado na [Vercel](https://vercel.com)
- [Supabase](https://supabase.com) (banco PostgreSQL, login e armazenamento de arquivos)

## Como colocar no ar (passo a passo)

### 1. Supabase (banco de dados)

1. Crie uma conta em https://supabase.com e clique em **New project**. Escolha a região **South America (São Paulo)** e anote a senha do banco.
2. No menu **SQL Editor**, abra cada arquivo da pasta `supabase/migrations` **na ordem** (0001 a 0015), cole o conteúdo e clique em **Run**.
3. Em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up** (só o administrador cria usuários).
4. Em **Authentication → Users → Add user → Create new user**, crie o seu usuário com e-mail e senha e marque **Auto Confirm User**. O **primeiro usuário** criado vira administrador automaticamente.
5. Em **Project Settings → API Keys**, copie a *Project URL*, a *Publishable key* e a *Secret key*.

### 2. Vercel (site)

1. Crie uma conta em https://vercel.com entrando com o GitHub.
2. Clique em **Add New → Project** e importe o repositório `sistema-transportadora`.
3. Em **Environment Variables**, cadastre:

| Nome | Valor |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL do Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key |
| `SUPABASE_SECRET_KEY` | Secret key (nunca compartilhe) |
| `SENHAS_CHAVE` | Uma frase longa e aleatória, com pelo menos 32 caracteres. Guarde uma cópia em local seguro: sem ela, as senhas do cofre não podem ser lidas |
| `ANTHROPIC_API_KEY` | Chave da Anthropic (platform.claude.com → API keys), usada pela IA do bot de WhatsApp |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET` | Dados do app de WhatsApp na Meta. Só são necessários quando o número estiver ligado ao bot |

Para ligar o WhatsApp: no app da Meta (developers.facebook.com → caso de uso "Conectar-se com clientes pelo WhatsApp" → Etapa 2), em **Configurar webhooks**, use a URL de callback `https://<seu-site>/api/whatsapp`, o mesmo valor de `WHATSAPP_VERIFY_TOKEN` e assine o campo **messages**. O número de teste gratuito só conversa com até 5 celulares cadastrados na Meta, e cada celular precisa estar no cadastro do motorista. Se as mensagens não chegarem, use o botão "Ligar recebimento de mensagens" na Central WhatsApp.

4. Clique em **Deploy**. Ao terminar, abra o endereço e entre com o usuário criado no passo 1.4.

## Para desenvolvedores

```bash
npm install
cp .env.example .env.local   # preencha os valores
npx supabase start           # banco local (precisa de Docker); aplica as migrações
npm run dev
```

Estrutura principal:

- `supabase/migrations/` estrutura do banco, permissões, histórico e dados iniciais
- `src/app/(sistema)/` telas do sistema
- `src/lib/acoes/` ações do servidor (salvar, criar usuário etc.)
- `src/components/` componentes reutilizáveis (anexos, histórico, formulários)
