-- Foto do jogador.
--
-- A coluna guarda o CAMINHO dentro do bucket ("<person_id>/<hash>.webp"), NUNCA
-- uma URL completa. Três motivos, nesta ordem:
--
--   1. Segurança. O relatório em PDF é montado no servidor e o @react-pdf
--      busca sozinho qualquer URL que receba em <Image src>. Guardar URL no
--      banco daria a quem escreve na tabela o poder de fazer o servidor buscar
--      um endereço interno (SSRF) — o próprio route.tsx do relatório já avisa
--      disso. Guardando o caminho, a URL é construída pela aplicação a partir
--      de NEXT_PUBLIC_SUPABASE_URL: o destino é nosso por construção, não por
--      confiança.
--   2. Tamanho. Um caminho ocupa ~50 bytes; a alternativa de gravar a imagem
--      em base64 na própria linha encheria o banco, que é justamente o que o
--      organizador pediu para evitar.
--   3. Portabilidade. Trocar o projeto Supabase não invalida as linhas.

alter table public.people add column if not exists avatar_path text;

-- Espelha o formato que a aplicação gera (src/lib/avatars/paths.ts). Barra a
-- travessia de diretório ("../"), caminho absoluto e extensão inesperada.
alter table public.people drop constraint if exists people_avatar_path_format;
alter table public.people add constraint people_avatar_path_format
  check (
    avatar_path is null
    or avatar_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-z]{8,32}\.(webp|jpe?g|png)$'
  );

-- Bucket público para leitura: a foto aparece em telas que qualquer
-- espectador enxerga, então exigir assinatura só complicaria sem proteger nada
-- (o conteúdo é uma foto de rosto que o próprio organizador publicou).
-- 192 KB é folga larga: a aplicação envia 256x256 em WebP, que fica na casa
-- dos 10 KB. O limite existe para o caso de alguém chamar a rota na mão.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 196608, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public read avatars" on storage.objects;
create policy "public read avatars" on storage.objects
  for select
  using (bucket_id = 'avatars');

-- Escrita só pelo servidor, como nas tabelas endurecidas em 0011/0015. A chave
-- secreta (service_role) IGNORA o RLS e continua gravando de qualquer forma —
-- é o caminho normal do upload. Esta política existe para o modo restrito por
-- header (EVENTO_SERVER_DB_SECRET), que passa por evento_server_authorized().
--
-- Essa função nasce na migração 0015. Se ela ainda não foi aplicada, a
-- referência direta faria ESTE arquivo falhar com "function does not exist".
-- Por isso o bloco abaixo confere antes: com a função, a política a usa; sem
-- ela, a política nega anon/authenticated (o service_role passa mesmo assim),
-- e assim que você rodar a 0015 é só rodar esta migração de novo para ligar o
-- modo por header.
drop policy if exists "server writes avatars" on storage.objects;
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'evento_server_authorized'
  ) then
    execute $p$
      create policy "server writes avatars" on storage.objects
        for all
        to anon, authenticated
        using (bucket_id = 'avatars' and public.evento_server_authorized())
        with check (bucket_id = 'avatars' and public.evento_server_authorized())
    $p$;
  else
    execute $p$
      create policy "server writes avatars" on storage.objects
        for all
        to anon, authenticated
        using (false)
        with check (false)
    $p$;
  end if;
end $$;
