-- Dedicated Saffron Frontier project; all ownership/loot writes occur through one narrow RPC.
create schema if not exists frontier_private;
revoke all on schema frontier_private from public, anon, authenticated;
create table if not exists frontier_private.players (
  id uuid primary key default gen_random_uuid(),
  device_hash bytea not null unique,
  auth_user uuid unique references auth.users(id),
  name text not null check(char_length(name) between 3 and 18),
  class text not null check(class in ('warrior','assassin','deadeye')),
  state jsonb not null,
  last_tick timestamptz not null default now(),
  hunt_until timestamptz,
  last_seen timestamptz not null default now(),
  x numeric not null default .5, y numeric not null default .65,
  created_at timestamptz not null default now()
);
alter table frontier_private.players enable row level security;
revoke all on frontier_private.players from public, anon, authenticated;
create unique index if not exists frontier_unique_name on frontier_private.players(lower(name));
create table if not exists frontier_private.bosses (
 zone integer primary key, hp integer not null, max_hp integer not null, cycle integer not null default 1,
 respawn_at timestamptz, updated_at timestamptz not null default now()
);
alter table frontier_private.bosses enable row level security;
revoke all on frontier_private.bosses from public, anon, authenticated;
insert into frontier_private.bosses(zone,hp,max_hp) values(0,900,900),(1,2200,2200),(2,6000,6000),(3,16000,16000) on conflict do nothing;
-- Slot and roll weights are entirely server-side. Each item has independently rolled attributes.
create or replace function frontier_private.roll_item(c text, lv int, rarity_override int default null, slot_override text default null)
returns jsonb language plpgsql volatile set search_path='' as $$
declare
 slots text[]:=array['weapon','offhand','helmet','chest','legs','boots','gloves','pouch','belt'];
 rr float:=random(); r int; sl text; tier int; base int; score int; aff jsonb:='[]'; attr text; val int; i int; n int;
 names text[]:=array['Worn','Fine','Veteran','Exquisite','Renowned','Heirloom'];
 attrs text[]:=array['Attack','Armor','Critical chance','Attack speed','Stamina','Armor penetration','Loot find','Critical damage','Block','Accuracy','Recovery','Bleed damage'];
 bname text; setname text; icon text; count_aff int;
begin
 r:=coalesce(rarity_override,case when rr<.003 then 5 when rr<.018 then 4 when rr<.075 then 3 when rr<.23 then 2 when rr<.57 then 1 else 0 end);
 sl:=coalesce(slot_override,slots[1+floor(random()*array_length(slots,1))::int]);
 tier:=least(9,1+floor((lv-1)/7.0)::int);
 base:=greatest(1,round((4+lv*1.9)*(1+r*.20)*(0.88+random()*.24))::int);
 icon:=case sl when 'weapon' then case c when 'warrior' then 'sword' when 'assassin' then 'dagger' else 'bow' end when 'offhand' then case c when 'warrior' then 'shield' when 'assassin' then 'dagger' else 'bow' end when 'helmet' then 'helmet' when 'boots' then 'boots' when 'pouch' then 'pouch' when 'belt' then 'belt' else 'armor' end;
 bname:=case sl when 'weapon' then case c when 'warrior' then 'Saber' when 'assassin' then 'Twin Blades' else 'Longbow' end when 'offhand' then case c when 'warrior' then 'Shield' when 'assassin' then 'Parrying Guard' else 'Quiver' end when 'helmet' then 'Helm' when 'chest' then 'Coat' when 'legs' then 'Greaves' when 'boots' then 'Boots' when 'gloves' then 'Gloves' when 'pouch' then 'Utility Pouch' else 'Field Belt' end;
 count_aff:=least(6,r+1);
 score:=base*2;
 for i in 1..count_aff loop
   select x into attr from unnest(attrs) x where not exists(select 1 from jsonb_array_elements(aff) a where a->>'stat'=x) order by random() limit 1;
   val:=greatest(1,round((1+lv/8.0)*(1+r*.40)*(0.7+random()*.7))::int);
   aff:=aff||jsonb_build_array(jsonb_build_object('stat',attr,'value',val,'roll',round((45+random()*55)::numeric,0)));
   score:=score+val*case when attr in ('Attack','Critical chance','Attack speed','Critical damage') then 4 when attr in ('Armor','Stamina','Block') then 3 else 2 end;
 end loop;
 if r>=4 then setname:=(array['Iron Caravan','Cedar Guard','Sunsteel','Trailwarden'])[1+floor(random()*4)::int]; end if;
 return jsonb_build_object('id',gen_random_uuid(),'slot',sl,'icon',icon,'rarity',r,'level',lv,'tier',tier,'base',base,'score',score,'affixes',aff,'name',names[r+1]||' '||bname,'set',setname,'locked',false,'plus',0,
 'unique',case when r=5 then (array['Executioner: +15% finishing damage','Trailblazer: +12% attack speed','Veteran: +18% armor'])[1+floor(random()*3)::int] else null end);
end $$;
create or replace function frontier_private.manage_bag(s jsonb, equip_all boolean, salvage_all boolean)
returns jsonb language plpgsql set search_path='' as $$
declare gear jsonb:=coalesce(s->'gear','{}'); bag jsonb:=coalesce(s->'bag','[]'); remain jsonb:='[]'; i jsonb; old jsonb; sl text; mats int:=coalesce((s->>'ore')::int,0); salvaged int:=0; log jsonb;
begin
 if equip_all then
  for i in select value from jsonb_array_elements(bag) order by (value->>'score')::int desc loop
   sl:=i->>'slot'; old:=gear->sl;
   if (i->>'level')::int<=(s->>'level')::int and (old is null or (not coalesce((old->>'locked')::boolean,false) and (i->>'score')::int>(old->>'score')::int)) then
      if old is not null then remain:=remain||jsonb_build_array(old);end if;
      gear:=jsonb_set(gear,array[sl],i,true);
   else remain:=remain||jsonb_build_array(i); end if;
  end loop;
  bag:=remain;
 end if;
 if salvage_all then
  remain:='[]';
  for i in select value from jsonb_array_elements(bag) loop
    old:=gear->(i->>'slot');
    if not coalesce((i->>'locked')::boolean,false) and (i->>'rarity')::int<=least(3,coalesce((s->>'salvage_rarity')::int,1)) and old is not null and (old->>'score')::int>=(i->>'score')::int then
      mats:=mats+2+(i->>'rarity')::int*3; salvaged:=salvaged+1;
    else remain:=remain||jsonb_build_array(i);end if;
  end loop;
  bag:=remain;
 end if;
 return s||jsonb_build_object('gear',gear,'bag',bag,'ore',mats,'last_salvaged',salvaged);
end $$;
-- Convert jewelry into practical equipment, preserving all item IDs, rolls, rarity and upgrades.
create or replace function frontier_private.convert_equipment(i jsonb)
returns jsonb language sql immutable set search_path='' as $$
 select case i->>'slot' when 'amulet' then i||jsonb_build_object('slot','belt','icon','belt','name',replace(i->>'name','Pendant','Field Belt'))
 when 'ring' then i||jsonb_build_object('slot','pouch','icon','pouch','name',replace(i->>'name','Band','Utility Pouch'))
 else i end
$$;
create or replace function frontier_private.convert_inventory(s jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare gear jsonb:=s->'gear'; bag jsonb; logs jsonb; i jsonb; legacy text; replacement text;
begin
 if not (gear ?| array['amulet','ring'] or s->'bag' @> '[{"slot":"amulet"}]' or s->'bag' @> '[{"slot":"ring"}]' or s->'logs' @> '[{"slot":"amulet"}]' or s->'logs' @> '[{"slot":"ring"}]') then return s;end if;
 select coalesce(jsonb_agg(frontier_private.convert_equipment(value) order by ord),'[]'::jsonb) into bag from jsonb_array_elements(s->'bag') with ordinality a(value,ord);
 select coalesce(jsonb_agg(frontier_private.convert_equipment(value) order by ord),'[]'::jsonb) into logs from jsonb_array_elements(s->'logs') with ordinality a(value,ord);
 foreach legacy in array array['amulet','ring'] loop
  if gear ? legacy then
    i:=frontier_private.convert_equipment(gear->legacy); replacement:=i->>'slot';gear:=gear-legacy;
    -- Even if a new slot already exists, preserve both items, including when bag is full.
    if gear ? replacement then bag:=bag||jsonb_build_array(i);
    else gear:=jsonb_set(gear,array[replacement],i,true);end if;
  end if;
 end loop;
 return s||jsonb_build_object('gear',gear,'bag',bag,'logs',logs);
end $$;
create or replace function public.frontier_game(action text, payload jsonb, device_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 p frontier_private.players%rowtype; s jsonb; h bytea; c text; nm text; t timestamptz:=clock_timestamp();
 xp int; lv int; sk int; z int; seconds numeric; kills int; rolls int; i int; gearscore int; gear jsonb; bag jsonb; item jsonb; old jsonb; uid text; slot text;
 rate numeric; xp_gain int; loot jsonb:='[]'; peerlist jsonb; boss frontier_private.bosses%rowtype; dungeon int; bossdamage int; n int; bonus int; attack_bonus numeric; guard_bonus numeric; focus_bonus numeric; loot_bonus numeric; set_bonus numeric; unique_bonus numeric; contract_rank int; target_kills int; recipe int; fee int; materials int;
begin
 if device_token is null or device_token !~ '^[a-f0-9]{64}$' then raise exception 'Invalid guest credential';end if;
 h:=sha256(convert_to(device_token,'UTF8'));
 select * into p from frontier_private.players where device_hash=h for update;
 if not found then
   if action<>'create' then return jsonb_build_object('needs_character',true);end if;
   c:=payload->>'class'; nm:=btrim(coalesce(payload->>'name',''));
   if c not in ('warrior','assassin','deadeye') or nm !~ '^[A-Za-z0-9 _-]{3,18}$' then raise exception 'Choose a valid name and class';end if;
   s:=jsonb_build_object('level',1,'xp',0,'silver',120,'ore',8,'kills',0,'zone',0,'gear',jsonb_build_object('weapon',frontier_private.roll_item(c,1,0,'weapon'),'chest',frontier_private.roll_item(c,1,0,'chest')),'bag','[]'::jsonb,'auto_equip',false,'auto_salvage',false,'salvage_rarity',1,'logs','[]'::jsonb,'talents',jsonb_build_object('attack',0,'guard',0,'focus',0),'points',0,'dungeon',0,'dungeon_runs',0,'boss_wins',0);
   insert into frontier_private.players(device_hash,name,class,state) values(h,nm,c,s) returning * into p;
 end if;
 s:=frontier_private.convert_inventory(p.state); if not s ? 'contract_rank' then s:=s||jsonb_build_object('contract_rank',0,'contract_base',0,'crafted',0);end if; c:=p.class; z:=coalesce((s->>'zone')::int,0); lv:=(s->>'level')::int; dungeon:=coalesce((s->>'dungeon')::int,0);
 -- Process only time elapsed on the server and only within the active 24-hour hunt.
 if p.hunt_until is not null and p.last_tick<p.hunt_until then
   seconds:=least(86400,greatest(0,extract(epoch from (least(t,p.hunt_until)-p.last_tick))));
   select coalesce(sum((value->>'score')::int),0) into gearscore from jsonb_each(s->'gear');
   select coalesce(sum(case when a->>'stat' in ('Attack','Attack speed','Critical damage','Armor penetration','Bleed damage') then (a->>'value')::int else 0 end),0),
     coalesce(sum(case when a->>'stat' in ('Armor','Stamina','Block','Recovery') then (a->>'value')::int else 0 end),0),
     coalesce(sum(case when a->>'stat' in ('Critical chance','Accuracy') then (a->>'value')::int else 0 end),0),
     coalesce(sum(case when a->>'stat'='Loot find' then (a->>'value')::int else 0 end),0)
     into attack_bonus,guard_bonus,focus_bonus,loot_bonus from jsonb_each(s->'gear') g cross join lateral jsonb_array_elements(g.value->'affixes') a;
   select coalesce(sum(case when q.n>=4 then .24 when q.n>=2 then .10 else 0 end),0) into set_bonus from (select count(*) n from jsonb_each(s->'gear') where value->>'set' is not null group by value->>'set') q;
   select coalesce(sum(case when value->>'unique' like 'Executioner:%' then .15 when value->>'unique' like 'Trailblazer:%' then .12 when value->>'unique' like 'Veteran:%' then .18 else 0 end),0) into unique_bonus from jsonb_each(s->'gear');
   rate:=greatest(1.8, (6.5+z*2.5+case when dungeon>0 then 1.5 else 0 end)/(1+gearscore/(180.0+z*300)+attack_bonus/(95+z*45)+guard_bonus/(160+z*50)+focus_bonus/(110+z*40)+set_bonus+unique_bonus+coalesce((s->'talents'->>'attack')::int,0)*.06+coalesce((s->'talents'->>'guard')::int,0)*.035+coalesce((s->'talents'->>'focus')::int,0)*.05));
   kills:=least(12000,floor(seconds/rate)::int);
   if dungeon>0 then kills:=least(kills,12-dungeon);end if;
   if kills>0 then
     xp_gain:=kills*(11+z*19); xp:=(s->>'xp')::int+xp_gain; bonus:=0;
     while xp>=case when lv<15 then 32+lv*19 else 200+lv*lv*3 end and lv<100 loop
        xp:=xp-(case when lv<15 then 32+lv*19 else 200+lv*lv*3 end); lv:=lv+1; bonus:=bonus+1;
     end loop;
     s:=s||jsonb_build_object('level',lv,'xp',xp,'silver',(s->>'silver')::int+kills*(7+z*8),'ore',(s->>'ore')::int+floor(kills/2.0)::int,'kills',(s->>'kills')::int+kills,'points',(s->>'points')::int+bonus);
     bag:=s->'bag';
     -- At most 160 discrete drops per catch-up; surplus kills still grant currency and XP.
     rolls:=least(160,kills);
     for i in 1..rolls loop
       if random()<least(.85,.50+loot_bonus/250.0+coalesce((s->'talents'->>'focus')::int,0)*.003) or (s->>'kills')::int=1 then
         item:=frontier_private.roll_item(c,greatest(1,lv-floor(random()*3)::int));
         if jsonb_array_length(bag)<200 then bag:=bag||jsonb_build_array(item);loot:=jsonb_build_array(item)||loot;end if;
       end if;
     end loop;
     s:=s||jsonb_build_object('bag',bag);
     if dungeon>0 then
       dungeon:=dungeon+kills;
       if dungeon>=12 then
         item:=frontier_private.roll_item(c,lv,3);s:=s||jsonb_build_object('dungeon',0,'dungeon_runs',(s->>'dungeon_runs')::int+1,'silver',(s->>'silver')::int+200+z*100,'bag',case when jsonb_array_length(s->'bag')<200 then s->'bag'||jsonb_build_array(item) else s->'bag' end);loot:=jsonb_build_array(item)||loot;
       else s:=jsonb_set(s,'{dungeon}',to_jsonb(dungeon));end if;
     end if;
     p.last_tick:=p.last_tick+make_interval(secs=>kills*rate);
     if jsonb_array_length(loot)>0 then s:=jsonb_set(s,'{logs}',(select jsonb_agg(value) from (select value from jsonb_array_elements(loot||(s->'logs')) limit 12) a));end if;
     s:=frontier_private.manage_bag(s,(s->>'auto_equip')::boolean,(s->>'auto_salvage')::boolean);
   end if;
 end if;
 if action='hunt_on' then p.hunt_until:=t+interval '24 hours';p.last_tick:=t;
 elsif action='hunt_off' then p.hunt_until:=null;p.last_tick:=t;
 elsif action='travel' then
   n:=coalesce((payload->>'zone')::int,-1);
   if n between 0 and 3 and lv>= (array[1,6,14,26])[n+1] then s:=s||jsonb_build_object('zone',n,'dungeon',0);z:=n;p.last_tick:=t;end if;
 elsif action='dungeon' then
   if lv>=5 and dungeon=0 then s:=jsonb_set(s,'{dungeon}','1');p.hunt_until:=t+interval '24 hours';p.last_tick:=t;end if;
 elsif action='settings' then
   s:=s||jsonb_build_object('auto_equip',coalesce((payload->>'auto_equip')::boolean,(s->>'auto_equip')::boolean),'auto_salvage',coalesce((payload->>'auto_salvage')::boolean,(s->>'auto_salvage')::boolean),'salvage_rarity',greatest(0,least(3,coalesce((payload->>'salvage_rarity')::int,(s->>'salvage_rarity')::int))));
   s:=frontier_private.manage_bag(s,(s->>'auto_equip')::boolean,(s->>'auto_salvage')::boolean);
 elsif action='equip_best' then s:=frontier_private.manage_bag(s,true,false);
 elsif action='salvage_all' then s:=frontier_private.manage_bag(s,false,true);
 elsif action in ('equip','lock','salvage','enhance') then
   uid:=payload->>'id';gear:=s->'gear';bag:=s->'bag';
   select value into item from jsonb_array_elements(bag) where value->>'id'=uid limit 1;
   if item is null then select value into item from jsonb_each(gear) where value->>'id'=uid limit 1;end if;
   if item is not null then
    slot:=item->>'slot';old:=gear->slot;
    if action='equip' and (item->>'level')::int<=lv and old->>'id' is distinct from uid and not coalesce((old->>'locked')::boolean,false) then
      select coalesce(jsonb_agg(value),'[]') into bag from jsonb_array_elements(bag) where value->>'id'<>uid;
      if old is not null then bag:=bag||jsonb_build_array(old);end if;gear:=jsonb_set(gear,array[slot],item,true);
    elsif action='salvage' and old->>'id' is distinct from uid and not (item->>'locked')::boolean and (item->>'rarity')::int<5 then
      select coalesce(jsonb_agg(value),'[]') into bag from jsonb_array_elements(bag) where value->>'id'<>uid;
      s:=jsonb_set(s,'{ore}',to_jsonb((s->>'ore')::int+2+(item->>'rarity')::int*3));
    elsif action='lock' or (action='enhance' and (s->>'ore')::int>=5+(item->>'plus')::int*2 and (s->>'silver')::int>=30 and (item->>'plus')::int<15) then
      if action='lock' then item:=jsonb_set(item,'{locked}',to_jsonb(not (item->>'locked')::boolean));
      else s:=s||jsonb_build_object('ore',(s->>'ore')::int-5-(item->>'plus')::int*2,'silver',(s->>'silver')::int-30);item:=item||jsonb_build_object('plus',(item->>'plus')::int+1,'score',(item->>'score')::int+8,'base',(item->>'base')::int+3);end if;
      if old->>'id'=uid then gear:=jsonb_set(gear,array[slot],item,true);else select coalesce(jsonb_agg(case when value->>'id'=uid then item else value end),'[]') into bag from jsonb_array_elements(bag);end if;
    end if;
    s:=s||jsonb_build_object('gear',gear,'bag',bag);
   end if;
 elsif action='contract_claim' then
    contract_rank:=coalesce((s->>'contract_rank')::int,0);
    target_kills:=least(500,25+contract_rank*15);
    if (s->>'kills')::int-coalesce((s->>'contract_base')::int,0)<target_kills then raise exception 'Finish the hunt contract first';end if;
    s:=s||jsonb_build_object('contract_rank',contract_rank+1,'contract_base',coalesce((s->>'contract_base')::int,0)+target_kills,'silver',(s->>'silver')::int+target_kills*8,'ore',(s->>'ore')::int+10+contract_rank);
 elsif action='craft' then
    slot:=payload->>'slot';recipe:=coalesce((payload->>'rarity')::int,-1);
    if slot not in ('weapon','offhand','helmet','chest','legs','boots','gloves','pouch','belt') or recipe not in (2,3,4) then raise exception 'Invalid forge recipe';end if;
    if lv<(case recipe when 2 then 3 when 3 then 8 else 20 end) then raise exception 'Your level is too low for this recipe';end if;
    materials:=case recipe when 2 then 25 when 3 then 80 else 240 end;
    fee:=case recipe when 2 then 150 when 3 then 600 else 2400 end;
    if (s->>'ore')::int<materials or (s->>'silver')::int<fee then raise exception 'Not enough ore or silver';end if;
    if jsonb_array_length(s->'bag')>=200 then raise exception 'Inventory full';end if;
    item:=frontier_private.roll_item(c,lv,recipe,slot);
    s:=s||jsonb_build_object('ore',(s->>'ore')::int-materials,'silver',(s->>'silver')::int-fee,'crafted',coalesce((s->>'crafted')::int,0)+1,'bag',(s->'bag')||jsonb_build_array(item));
    loot:=jsonb_build_array(item);
    s:=jsonb_set(s,'{logs}',(select jsonb_agg(value) from (select value from jsonb_array_elements(loot||(s->'logs')) limit 12) a));
    s:=frontier_private.manage_bag(s,(s->>'auto_equip')::boolean,false);
 elsif action='talent' then
    slot:=payload->>'stat';if slot in ('attack','guard','focus') and (s->>'points')::int>0 then s:=jsonb_set(s,array['talents',slot],to_jsonb((s->'talents'->>slot)::int+1));s:=jsonb_set(s,'{points}',to_jsonb((s->>'points')::int-1));end if;
 elsif action='boss' then
    select * into boss from frontier_private.bosses where frontier_private.bosses.zone=z for update;
    if boss.respawn_at is not null and boss.respawn_at<=t then update frontier_private.bosses set hp=max_hp,cycle=cycle+1,respawn_at=null where frontier_private.bosses.zone=z returning * into boss;end if;
    if boss.hp>0 and coalesce((s->>'boss_last')::timestamptz,'2000-01-01'::timestamptz)<t-interval '5 seconds' then
      select coalesce(sum((value->>'score')::int),0) into gearscore from jsonb_each(s->'gear');
      bossdamage:=greatest(5,round(gearscore/3.0)::int);
      update frontier_private.bosses set hp=greatest(0,hp-bossdamage),respawn_at=case when hp<=bossdamage then t+interval '5 minutes' else null end,updated_at=t where frontier_private.bosses.zone=z returning * into boss;
      s:=s||jsonb_build_object('boss_last',t,'silver',(s->>'silver')::int+5);
      if boss.hp=0 and jsonb_array_length(s->'bag')<200 then item:=frontier_private.roll_item(c,lv,4);s:=s||jsonb_build_object('boss_wins',(s->>'boss_wins')::int+1,'bag',s->'bag'||jsonb_build_array(item));end if;
    end if;
 elsif action not in ('sync','create') then raise exception 'Invalid command';end if;
 update frontier_private.players set state=s,last_tick=p.last_tick,hunt_until=p.hunt_until,last_seen=t,
  x=greatest(.08,least(.92,coalesce((payload->>'x')::numeric,p.x))),y=greatest(.18,least(.85,coalesce((payload->>'y')::numeric,p.y))) where id=p.id;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'class',class,'level',state->'level','x',x,'y',y)),'[]') into peerlist from (select * from frontier_private.players where id<>p.id and (state->>'zone')::int=z and (state->>'dungeon')::int=0 and last_seen>t-interval '45 seconds' order by last_seen desc limit 20) peers;
 update frontier_private.bosses b set hp=max_hp,cycle=cycle+1,respawn_at=null where b.zone=z and b.respawn_at<=t;
 select * into boss from frontier_private.bosses b where b.zone=z;
 return s||jsonb_build_object('name',p.name,'class',p.class,'player_id',p.id,'hunting',coalesce(p.hunt_until>t,false),'hunt_until',p.hunt_until,'server_time',t,'peers',case when (s->>'dungeon')::int>0 then '[]'::jsonb else peerlist end,'boss',jsonb_build_object('hp',boss.hp,'max_hp',boss.max_hp,'respawn_at',boss.respawn_at),'new_loot',loot);
end $$;
revoke all on function public.frontier_game(text,jsonb,text) from public;
grant execute on function public.frontier_game(text,jsonb,text) to anon,authenticated;
