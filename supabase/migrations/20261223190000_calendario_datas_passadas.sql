-- Calendário como histórico: permite datas passadas e corrigir a data de publicações já publicadas.
-- Só muda a regra (função do gatilho); nenhum dado existente é alterado.
-- Continua bloqueado: mudar a data de um post publicado pela integração (ex.: publicação automática
-- no Instagram), porque a data real vem do Instagram.
CREATE OR REPLACE FUNCTION public.guard_calendar_schedule()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
begin
  if (new.scheduled_date, new.scheduled_time) is distinct from (old.scheduled_date, old.scheduled_time) then
    if old.publication_source is not null and old.publication_source <> 'manual' then
      raise exception 'Esta publicação foi confirmada pelo Instagram; a data real vem de lá e não pode ser alterada aqui';
    end if;
  end if;
  return new;
end
$function$;
