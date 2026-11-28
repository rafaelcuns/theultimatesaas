# Planejamento Enxuto — The Ultimate SaaS

Roteiro direto e simplificado para construir o **The Ultimate SaaS** usando:
- **Frontend & Backend:** Next.js (App Router + Server Actions), React, TypeScript e Tailwind CSS
- **Auth & Banco:** Supabase (Auth + PostgreSQL com RLS)
- **Pagamentos:** Stripe (Test Mode / Sandbox — Checkout Sessions + Webhooks assinados)
- **Deploy:** Vercel

> **Por que ficou tão menor?** Substituímos 6 rotas de API e vários clientes separados por **Next.js Server Actions** em um único `actions.ts`, mantendo toda a segurança de paywall no servidor e apenas 1 rota HTTP dedicada (`/api/webhook`) para o Stripe.

---

## Árvore de Arquivos

```text
theultimatesaas/
├── .env.example
├── .env.local                     # Variáveis locais (ignorado pelo git)
├── package.json
├── readme.md
├── supabase/
│   └── schema.sql                 # Tabela profiles, RLS e trigger de signup
└── src/
    ├── lib/
    │   ├── supabase.ts            # Clientes Supabase (Server + Admin) e getUserProfile()
    │   └── saas.ts                # Planos (Starter/Pro/Enterprise), RBAC e helpers Stripe
    ├── components/
    │   ├── Navbar.tsx             # Menu, badge do plano, toggle DMaaS e modal de paywall
    │   ├── PricingCards.tsx       # Cards de preço + toggle anual "0% OFF" + checkout
    │   └── DashboardTools.tsx     # Quantum Calculator, Friday Checker e Password Generator
    └── app/
        ├── globals.css            # Tailwind CSS + variante .dark
        ├── layout.tsx             # RootLayout com SSR de tema e Navbar
        ├── page.tsx               # Landing Page satírica
        ├── login/page.tsx         # Login e Cadastro
        ├── pricing/page.tsx       # Enterprise Pricing Page
        ├── dashboard/page.tsx     # Painel autenticado com micro-ações
        ├── actions.ts             # Server Actions (Auth, 3 micro-ações, DMaaS e Checkout)
        └── api/
            └── webhook/route.ts   # Webhook Stripe (verificação de assinatura -> Supabase)
```

---

## Etapas de Desenvolvimento

- [x] **Etapa 1 — Setup do Next.js e Banco no Supabase**
  - **O que fazer:**
    - Inicializar o projeto Next.js (App Router, TypeScript, Tailwind CSS, pasta `src/`) e instalar `@supabase/supabase-js`, `@supabase/ssr` e `stripe`.
    - Configurar `@custom-variant dark (&:where(.dark, .dark *));` em `src/app/globals.css`.
    - Criar `.env.example` e `.env.local` com as chaves: `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` e os 4 Price IDs (`STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_ENTERPRISE_MONTHLY`, `STRIPE_PRICE_ENTERPRISE_ANNUAL`).
    - Criar `supabase/schema.sql` com a tabela `public.profiles` (`id`, `email`, `plan`, `subscription_status`, `stripe_customer_id`, `stripe_subscription_id`, `dark_mode_enabled`, `updated_at`), RLS permitindo apenas `SELECT` pelo próprio usuário e trigger automático criando perfil `starter` no signup.
  - **Ação Manual:** Criar o projeto no Supabase, rodar `supabase/schema.sql` no **SQL Editor**, desativar *Confirm email* em **Auth → Providers → Email** (para agilizar testes) e colar as chaves do Supabase no `.env.local`.
  - **Validação:** `npm run dev` sobe sem erros, `npx tsc --noEmit` passa e a tabela `profiles` aparece no Table Editor com RLS ativo.

- [x] **Etapa 2 — Core Server-Side (Supabase, Planos e Server Actions)**
  - **O que fazer:**
    - Criar `src/lib/supabase.ts` com `createSupabaseServer()`, `createSupabaseAdmin()` (Service Role) e `getUserProfile()`.
    - Criar `src/lib/saas.ts` com os tipos, catálogo de planos (*Starter* grátis, *Pro* \$29/mês ou \$348/ano — **0% OFF**, *Enterprise* \$999/mês ou \$11.988/ano — **0% OFF**), helper `isPaid(profile)` e funções `createStripeCheckout()` + `constructStripeEvent()` usando o SDK oficial `stripe`.
    - Criar `src/app/actions.ts` com as Server Actions:
      - `signIn`, `signUp`, `signOut`
      - `runQuantumCalculator(a, b)`: delay artificial de `1.2s`; no Free retorna `locked: true, result: null`; no Paid retorna `a + b`.
      - `checkFriday()`: no Free retorna `"Maybe"`; no Paid retorna a resposta real do dia da semana.
      - `generatePassword(length)`: no Free retorna `"123456"`; no Paid gera senha aleatória com `crypto.randomInt`.
      - `toggleDarkMode(enabled)`: rejeita Free; no Paid atualiza `dark_mode_enabled` via `createSupabaseAdmin()`.
      - `startCheckout(planId, interval)`: cria Checkout Session no Stripe passando `metadata.user_id` e retorna a URL.
  - **Validação:** `npx tsc --noEmit` conclui sem erros.

- [x] **Etapa 3 — Webhook do Stripe**
  - **O que fazer:**
    - Criar `src/app/api/webhook/route.ts` (`POST /api/webhook`): valida o header `stripe-signature` com `constructStripeEvent()`, trata `checkout.session.completed`, `customer.subscription.updated` e `customer.subscription.deleted`, e atualiza `public.profiles` via `createSupabaseAdmin()` (fazendo downgrade para `starter` e desativando `dark_mode_enabled` ao cancelar/expirar).
  - **Ação Manual:** No **Stripe (Test Mode / Sandbox)**, criar os produtos *Pro* e *Enterprise* (preços mensal e anual com 0% de desconto), copiar `STRIPE_SECRET_KEY` e os 4 `STRIPE_PRICE_*` para o `.env.local`, e obter o `STRIPE_WEBHOOK_SECRET` (via **Stripe CLI** `stripe listen --forward-to localhost:3000/api/webhook` para testes locais).
  - **Validação:** Enviar um `POST` com assinatura inválida para `/api/webhook` (deve retornar `401`) e outro assinado com `STRIPE_WEBHOOK_SECRET` ou disparado via Stripe CLI (deve retornar `200`).

- [ ] **Etapa 4 — Navbar (com DMaaS), Layout, Landing Page e Login**
  - **O que fazer:**
    - Criar `src/components/Navbar.tsx` com links (`Home`, `Pricing`, `Dashboard`), badge do plano, botão de **Dark Mode as a Service** (abre modal satírico de paywall se Free; chama `toggleDarkMode` se Paid) e botão `Sign In` / `Sign Out`.
    - Atualizar `src/app/layout.tsx` para aplicar a classe `dark` no `<html>` via SSR para assinantes pagos e renderizar `<Navbar />`.
    - Atualizar `src/app/page.tsx` com a Landing Page satírica (hero enterprise, prévia das 4 micro-ações e CTAs).
    - Criar `src/app/login/page.tsx` com formulário simples de Login / Cadastro usando as Server Actions.
  - **Validação:** Criar uma conta em `/login`, confirmar o perfil `starter` criado no Supabase e verificar que o botão de Dark Mode abre o modal de paywall.

- [ ] **Etapa 5 — Pricing Page ("0% OFF") e Dashboard de Micro-Ações**
  - **O que fazer:**
    - Criar `src/components/PricingCards.tsx` e `src/app/pricing/page.tsx` com os 3 planos, perks absurdos, toggle Mensal/Anual exibindo **Save 0%!** e botão de upgrade chamando `startCheckout`.
    - Criar `src/components/DashboardTools.tsx` e `src/app/dashboard/page.tsx` (redireciona para `/login` se deslogado, exibe banner quando `?checkout=success`, status do plano e os 3 cards interativos: *Quantum Calculator* com resultado borrado no Free, *Friday Checker* e *Insecure Password Generator*).
  - **Validação ponta a ponta:** Testar as 4 micro-ações no plano Free (confirmando bloqueio visual e no servidor), concluir um checkout de teste do Stripe (cartão `4242 4242 4242 4242`) e verificar o desbloqueio de tudo + persistência do Dark Mode após recarregar a página.

- [ ] **Etapa 6 — Build e Deploy na Vercel**
  - **O que fazer:**
    - Rodar `npm run build` localmente e revisar instruções curtas de setup no `readme.md`.
  - **Ação Manual:** Subir o código no GitHub, importar na **Vercel**, configurar as variáveis de ambiente (atualizando `NEXT_PUBLIC_APP_URL` para a URL de produção) e cadastrar o webhook no **Stripe (Test Mode)** apontando para `https://<sua-url>.vercel.app/api/webhook`.
  - **Validação:** Acessar a URL publicada, criar uma conta, validar os paywalls no plano Free e confirmar o upgrade automático após o checkout de teste.
