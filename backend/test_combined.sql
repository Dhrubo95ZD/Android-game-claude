begin; do $$ declare a text:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');b text:=reverse(a);s jsonb;v jsonb;oid text;begin
s:=public.frontier_game('create',jsonb_build_object('class','assassin','name','Q'||left(a,10)),a);
v:=public.frontier_game('create',jsonb_build_object('class','deadeye','name','Q'||left(b,10)),b);
s:=public.frontier_game('hunt_on','{}',a);
update frontier_private.players set last_tick=now()-interval '1 hour' where device_hash=sha256(convert_to(a,'UTF8'));
s:=public.frontier_game('discipline','{"choice":1}',a);
s:=public.frontier_game('expedition','{"choice":1}',a);
s:=public.frontier_game('tool_upgrade','{}',a);
s:=public.frontier_game('market_list','{"choice":50}',a);oid:=s#>>'{offers,0,id}';
v:=public.frontier_game('market_take',jsonb_build_object('offer',oid),b);
if (v#>>'{frontier,materials,0}')::int<>10 then raise exception 'purchase';end if;
s:=public.frontier_game('market_take',jsonb_build_object('offer',oid),a);
if exists(select 1 from frontier_private.stalls where id::text=oid) then raise exception 'collection';end if;
s:=public.frontier_game('friend','{"npc":"omar"}',a);
s:=public.frontier_game('equip_best','{}',a);
s:=public.frontier_game('fortress','{}',a);
if (s#>>'{frontier,floor}')::int<>1 then raise exception 'floor';end if;
end $$;rollback;