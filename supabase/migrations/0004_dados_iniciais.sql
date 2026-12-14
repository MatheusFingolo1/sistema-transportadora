-- =====================================================================
-- Dados iniciais informados pelo responsável (dados reais, não exemplos).
-- Não sobrescreve registros que já existam com o mesmo nome ou placa.
-- =====================================================================

insert into public.motoristas (nome, motivo_alteracao)
select v.nome, 'Cadastro inicial'
  from (values ('Daniel'), ('Rafael'), ('Felipe'), ('Elias')) v(nome)
 where not exists (select 1 from public.motoristas m where lower(m.nome) = lower(v.nome));

insert into public.postos (nome, motivo_alteracao)
select v.nome, 'Cadastro inicial'
  from (values ('Via light'), ('Via iguaçu'), ('V1'), ('Dinnei'), ('Cascão'), ('Providência'),
               ('Josi'), ('Nordeste petróleo'), ('Novo Sonap'), ('Netinho'), ('Fórmula V1'),
               ('Queimados'), ('Parada certa')) v(nome)
 where not exists (select 1 from public.postos p where lower(p.nome) = lower(v.nome));

insert into public.bases (nome, motivo_alteracao)
select v.nome, 'Cadastro inicial'
  from (values ('Bcax - shell'), ('Bcell - Shell'), ('BADUC - Vibra BR'), ('Economy'),
               ('Paranapanema'), ('Ale')) v(nome)
 where not exists (select 1 from public.bases b where lower(b.nome) = lower(v.nome));

-- Caminhões e compartimentos
with dados(placa, capacidade, compartimentos) as (
  values ('LRO6G11', 25000, array[5000, 5000, 5000, 5000, 5000]),
         ('KYI5513', 20000, array[5000, 5000, 5000, 5000]),
         ('KVR9813', 25000, array[5000, 5000, 5000, 3000, 7000]),
         ('RIT9C17', 37000, array[7000, 5000, 5000, 5000, 5000, 5000, 5000])
),
novos as (
  insert into public.caminhoes (placa, capacidade_total_l, motivo_alteracao)
  select placa, capacidade, 'Cadastro inicial' from dados
   where not exists (select 1 from public.caminhoes c where c.placa = dados.placa)
  returning id, placa
)
insert into public.compartimentos (caminhao_id, numero, capacidade_l, motivo_alteracao)
select n.id, k.numero, k.capacidade, 'Cadastro inicial'
  from novos n
  join dados d on d.placa = n.placa
  cross join lateral unnest(d.compartimentos) with ordinality as k(capacidade, numero);
