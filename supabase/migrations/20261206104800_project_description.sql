-- M6.2: optional free-text project context, proposed by multi-document AI synthesis and
-- written only after explicit user approval. Existing table-level RLS policies cover it.
alter table public.projects
  add column description text check (char_length(description) <= 2000);
