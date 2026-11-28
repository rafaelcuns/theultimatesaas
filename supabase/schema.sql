-- Tabela de perfis vinculada ao auth.users do Supabase
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'starter'
    check (plan in ('starter', 'pro', 'enterprise')),
  subscription_status text not null default 'free'
    check (subscription_status in (
      'free',
      'active',
      'trialing',
      'paused',
      'past_due',
      'unpaid',
      'canceled',
      'incomplete',
      'incomplete_expired'
    )),
  stripe_customer_id text,
  stripe_subscription_id text,
  dark_mode_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Habilita Row Level Security (RLS)
alter table public.profiles enable row level security;

-- Apenas SELECT do próprio perfil; INSERT/UPDATE/DELETE ficam bloqueados para clientes
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles
  for select
  using (auth.uid() = id);

-- Atualiza updated_at automaticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

-- Cria perfil starter automaticamente quando um usuário se cadastra
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
