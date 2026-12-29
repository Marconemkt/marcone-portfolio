-- Execute apenas depois de implantar e verificar central-deadline-push.
do $$
begin
  if coalesce(current_setting('cron.timezone',true),'GMT') not in ('GMT','UTC','Etc/UTC','Etc/GMT') then
    raise exception 'conferir o fuso do pg_cron antes da instalação';
  end if;
  perform cron.schedule('central-entregas-push-0900', '0 12 * * *', 'select central_private.enqueue_deadline_push()');
end $$;
