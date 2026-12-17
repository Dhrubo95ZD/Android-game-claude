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
 names text[]:=array['Worn','Fine','Veteran','Exquisite','Renowned','Heirloom','Masterwork','Anomaly'];
 attrs text[]:=array['Attack','Armor','Critical chance','Attack speed','Stamina','Armor penetration','Loot find','Critical damage','Block','Accuracy','Recovery','Bleed damage'];
 bname text; setname text; icon text; count_aff int; family text; source_name text;
begin
 r:=coalesce(rarity_override,case when rr<.00001 then 7 when rr<.0002 then 6 when rr<.003 then 5 when rr<.020 then 4 when rr<.080 then 3 when rr<.25 then 2 when rr<.55 then 1 else 0 end);
 sl:=coalesce(slot_override,slots[1+floor(random()*array_length(slots,1))::int]);
 tier:=least(9,1+floor((lv-1)/7.0)::int);
 base:=greatest(1,round((4+lv*1.9)*(1+r*.20)*(0.88+random()*.24))::int);
 icon:=case sl when 'weapon' then case c when 'warrior' then 'sword' when 'assassin' then 'dagger' else 'bow' end when 'offhand' then case c when 'warrior' then 'shield' when 'assassin' then 'dagger' else 'bow' end when 'helmet' then 'helmet' when 'boots' then 'boots' when 'pouch' then 'pouch' when 'belt' then 'belt' else 'armor' end;
 bname:=case sl when 'weapon' then case c when 'warrior' then 'Saber' when 'assassin' then 'Twin Blades' else 'Longbow' end when 'offhand' then case c when 'warrior' then 'Shield' when 'assassin' then 'Parrying Guard' else 'Quiver' end when 'helmet' then 'Helm' when 'chest' then 'Coat' when 'legs' then 'Greaves' when 'boots' then 'Boots' when 'gloves' then 'Gloves' when 'pouch' then 'Utility Pouch' else 'Field Belt' end;
 if sl='weapon' then
   family:=case c when 'warrior' then (array['Saber','Falchion','Broadsword','Scimitar','Bastard Sword'])[1+floor(random()*5)::int]
   when 'assassin' then (array['Twin Blades','Dirks','Curved Daggers','Seaxes','Stilettos'])[1+floor(random()*5)::int]
   else (array['Longbow','Recurve Bow','Composite Bow','Flatbow','Warbow'])[1+floor(random()*5)::int] end;
   bname:=family;
 elsif sl='chest' then bname:=(array['Coat','Lamellar','Leather Brigandine','Chain Vest','Field Jacket'])[1+floor(random()*5)::int];
 elsif sl='helmet' then bname:=(array['Helm','Barbute','Kettle Helm','Hood','Salet'])[1+floor(random()*5)::int];
 elsif sl='legs' then bname:=(array['Greaves','Leg Guards','Riding Chausses','Hunting Trousers'])[1+floor(random()*4)::int];
 elsif sl='boots' then bname:=(array['Trail Boots','Riding Boots','Field Boots','Marching Shoes'])[1+floor(random()*4)::int];
 elsif sl='gloves' then bname:=(array['Gauntlets','Leather Gloves','Bracers','Hand Guards'])[1+floor(random()*4)::int];
 elsif sl='belt' then bname:=(array['Field Belt','Sword Belt','Travel Belt'])[1+floor(random()*3)::int];
 elsif sl='pouch' then bname:=(array['Utility Pouch','Tool Satchel','Supply Pouch'])[1+floor(random()*3)::int];end if;
 count_aff:=least(8,r+1);
 score:=base*2;
 for i in 1..count_aff loop
   select x into attr from unnest(attrs) x where not exists(select 1 from jsonb_array_elements(aff) a where a->>'stat'=x) order by random() limit 1;
   val:=greatest(1,round((1+lv/8.0)*(1+r*.40)*(0.7+random()*.7))::int);
   aff:=aff||jsonb_build_array(jsonb_build_object('stat',attr,'value',val,'roll',round((45+random()*55)::numeric,0),'grade',1+floor(random()*10)::int));
   score:=score+val*case when attr in ('Attack','Critical chance','Attack speed','Critical damage') then 4 when attr in ('Armor','Stamina','Block') then 3 else 2 end;
 end loop;
 if r>=4 then setname:=(array['Iron Caravan','Cedar Guard','Sunsteel','Trailwarden'])[1+floor(random()*4)::int]; end if;
 return jsonb_build_object('id',gen_random_uuid(),'slot',sl,'icon',icon,'rarity',r,'level',lv,'tier',tier,'base',base,'quality',least(100,greatest(1,round((base/((4+lv*1.9)*(1+r*.20))-.88)*416)::int)),'score',score,'affixes',aff,'name',case when r>=5 and sl='weapon' then (array['Ironroad','Cedarstrike','Sunbreaker','Frostmarch','Ridgewarden'])[1+floor(random()*5)::int]||' '||bname else names[r+1]||' '||bname end,'family',family,'set',setname,'locked',false,'plus',0,
 'unique',case when r>=5 then (array['Executioner: +15% finishing damage','Trailblazer: +12% attack speed','Veteran: +18% armor'])[1+floor(random()*3)::int] else null end);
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
-- V4 social realm: private tables accessed only through the token-validated game RPC.
create table if not exists frontier_private.guilds (
 id uuid primary key default gen_random_uuid(), name text not null check(char_length(name) between 3 and 24),
 founder uuid references frontier_private.players(id), xp bigint not null default 0, boss_hp int not null default 3000,
 boss_cycle int not null default 0, boss_respawn timestamptz, created_at timestamptz not null default now()
);
create unique index if not exists frontier_guild_name on frontier_private.guilds(lower(name));
create table if not exists frontier_private.guild_members (
 player_id uuid primary key references frontier_private.players(id), guild_id uuid not null references frontier_private.guilds(id),
 role text not null default 'member' check(role in ('leader','member')), contribution bigint not null default 0, claimed_cycle int not null default 0, joined_at timestamptz not null default now()
);
create index if not exists frontier_guild_roster on frontier_private.guild_members(guild_id);
create table if not exists frontier_private.guild_messages (
 id bigint generated always as identity primary key, guild_id uuid not null references frontier_private.guilds(id),
 sender text not null, is_ai boolean not null default false, body text not null check(char_length(body) between 1 and 240), sent_at timestamptz not null default now()
);
create index if not exists frontier_guild_chat on frontier_private.guild_messages(guild_id,id desc);
create table if not exists frontier_private.guild_npcs (
 guild_id uuid references frontier_private.guilds(id), npc_id text not null,
 recruited_at timestamptz not null default now(), last_contribution timestamptz not null default now(),
 contribution bigint not null default 0, primary key(guild_id,npc_id)
);
alter table frontier_private.guild_npcs enable row level security;
revoke all on frontier_private.guild_npcs from public,anon,authenticated;
alter table frontier_private.guilds enable row level security;
alter table frontier_private.guild_members enable row level security;
alter table frontier_private.guild_messages enable row level security;
revoke all on frontier_private.guilds,frontier_private.guild_members,frontier_private.guild_messages from public,anon,authenticated;
-- Named bots are simulated companions, not human accounts. Stable roster, contextual dialogue, party history.
create or replace function frontier_private.npc_roster()
returns jsonb language sql immutable set search_path='' as $$
 select '[{"id":"hadi","name":"Hadi","class":"warrior","personality":"Steady defender","level":8},{"id":"omar","name":"Omar","class":"deadeye","personality":"Patient tracker","level":12},{"id":"rayyan","name":"Rayyan","class":"assassin","personality":"Quick-footed scout","level":10},{"id":"bilal","name":"Bilal","class":"warrior","personality":"Helpful smith","level":18},{"id":"zayd","name":"Zayd","class":"deadeye","personality":"Veteran hunter","level":24},{"id":"faris","name":"Faris","class":"assassin","personality":"Competitive duelist","level":28}]'::jsonb
$$;
create or replace function frontier_private.npc_answer(npc jsonb, msg text, player_name text, player_level int, zone int, joined boolean)
returns text language plpgsql immutable set search_path='' as $$
declare m text:=lower(msg); area text:=(array['Willowvale Meadows','Copperwood Forest','Frostpeak Mountains','Sunstone Desert'])[zone+1];
begin
 if m ~ '(join|party|team|invite|together|help me)' then return case when joined then 'I am already in your party, '||player_name||'. Let us keep hunting.' else 'I can join your hunt. Use Add to party and I will fight alongside you.' end;
 elsif m ~ '(loot|drop|rare|anomaly|gear|weapon|armor|armour|equip)' then return case npc->>'class' when 'warrior' then 'I prefer sturdy armor and attack bonuses. Lock your most valuable equipment; Anomaly gear is exceptionally rare.' when 'assassin' then 'Fast weapons, critical chance and precision work well. Compare the rolled attributes, not only the rarity.' else 'A good bow and attack speed help. Bosses have exclusive equipment, and the blacksmith can target specific slots.' end;
 elsif m ~ '(where|region|map|travel|hunt|enemy|monster|level)' then return 'We are near '||area||'. At level '||player_level||', check the World map for the strongest region you can enter.';
 elsif m ~ '(guild|clan)' then return 'A guild earns contribution while members hunt. Join one in the Social tab and work together on its captain.';
 elsif m ~ '(boss|dungeon)' then return 'The Ironhold instance awards guaranteed epic equipment. World bosses can drop a named boss-exclusive piece.';
 elsif m ~ '(hello|hi |^hi$|hey|salam|assalamu)' then return 'Peace be with you, '||player_name||'. I am '||(npc->>'name')||', a '||(npc->>'class')||'. What are you working on?';
 elsif m ~ '(thanks|thank you|cheers)' then return 'Glad to help. Good luck with your next hunt!';
 else return case npc->>'id' when 'hadi' then 'I am keeping watch. Ask me about gear, parties, the region or the guild.' when 'faris' then 'Let us improve our builds. Tell me whether you need loot advice or want to hunt together.' else 'I am ready to help with hunting. Ask about loot, dungeons, guilds or joining your party.' end;
 end if;
end $$;
create table if not exists frontier_private.stalls(
 id uuid primary key default gen_random_uuid(),seller uuid references frontier_private.players(id), material int not null, price int not null, sold boolean default false);
alter table frontier_private.stalls enable row level security;
revoke all on frontier_private.stalls from public,anon,authenticated;
create or replace function public.frontier_game(action text, payload jsonb, device_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 p frontier_private.players%rowtype; s jsonb; h bytea; c text; nm text; t timestamptz:=clock_timestamp();
 xp int; lv int; sk int; z int; seconds numeric; kills int; rolls int; i int; gearscore int; gear jsonb; bag jsonb; item jsonb; old jsonb; uid text; slot text;
 rate numeric; xp_gain int; loot jsonb:='[]'; peerlist jsonb; boss frontier_private.bosses%rowtype; dungeon int; bossdamage int; n int; bonus int; attack_bonus numeric; guard_bonus numeric; focus_bonus numeric; loot_bonus numeric; set_bonus numeric; unique_bonus numeric; contract_rank int; target_kills int; recipe int; fee int; materials int; npc jsonb; npc_id text; msg text; reply text; party jsonb; guild_id_v uuid; guild_info jsonb; guild_list jsonb; member_row frontier_private.guild_members%rowtype; guild_row frontier_private.guilds%rowtype; ai_list jsonb; kill_before int; gain int; chat_data jsonb; npc_progress jsonb; npc_gain int; guild_npc_gain bigint; ext jsonb; job int; num int; qty int; spec int; route int; fam text; mastery int; floor_no int; trade frontier_private.stalls%rowtype; offers jsonb; ranks jsonb;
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
 ext:=coalesce(s->'frontier','{"spec":0,"route":0,"floor":0,"job":0,"materials":[0,0,0,0,0,0,0,0],"skills":[0,0,0,0,0,0,0,0],"tools":[0,0,0,0,0,0,0,0],"mastery":{},"friends":[],"journal":{},"prestige":0}'::jsonb);
 job:=(ext->>'job')::int;spec:=(ext->>'spec')::int;route:=(ext->>'route')::int;floor_no:=(ext->>'floor')::int;
 fam:=coalesce(s#>>'{gear,weapon,family}',s#>>'{gear,weapon,name}','Unarmed');
 mastery:=least(50,floor(sqrt(coalesce((ext->'mastery'->>fam)::numeric,0)/10))::int);
 kill_before:=(s->>'kills')::int;party:=coalesce(s->'party','[]'::jsonb);npc_progress:=coalesce(s->'npc_progress','{}'::jsonb);
 select * into member_row from frontier_private.guild_members where player_id=p.id;guild_id_v:=member_row.guild_id;
 
 -- Process only time elapsed on the server and only within the active 24-hour hunt.
 if p.hunt_until is not null and p.last_tick<p.hunt_until then
   seconds:=least(86400,greatest(0,extract(epoch from (least(t,p.hunt_until)-p.last_tick))));
   select coalesce(sum((value->>'score')::int),0) into gearscore from jsonb_each(s->'gear');
   select coalesce(sum(case when a->>'stat' in ('Attack','Attack speed','Critical damage','Armor penetration','Bleed damage') then (a->>'value')::int else 0 end),0),
     coalesce(sum(case when a->>'stat' in ('Armor','Stamina','Block','Recovery') then (a->>'value')::int else 0 end),0),
     coalesce(sum(case when a->>'stat' in ('Critical chance','Accuracy') then (a->>'value')::int else 0 end),0),
     coalesce(sum(case when a->>'stat'='Loot find' then (a->>'value')::int else 0 end),0)
     into attack_bonus,guard_bonus,focus_bonus,loot_bonus from jsonb_each(s->'gear') g cross join lateral jsonb_array_elements(g.value->'affixes') a;
   select coalesce(sum(case when q.n>=6 then .45 when q.n>=4 then .24 when q.n>=2 then .10 else 0 end),0) into set_bonus from (select count(*) n from jsonb_each(s->'gear') where value->>'set' is not null group by value->>'set') q;
   select coalesce(sum(case when value->>'unique' like 'Executioner:%' then .15 when value->>'unique' like 'Trailblazer:%' then .12 when value->>'unique' like 'Veteran:%' then .18 else 0 end),0) into unique_bonus from jsonb_each(s->'gear');
   rate:=greatest(1.2, (6.5+route*1.6+z*2.5+case when dungeon>0 then 1.5 else 0 end)/(1+gearscore/(180.0+z*300)+attack_bonus/(95+z*45)+guard_bonus/(160+z*50)+focus_bonus/(110+z*40)+set_bonus+unique_bonus+coalesce((s->'talents'->>'attack')::int,0)*.06+coalesce((s->'talents'->>'guard')::int,0)*.035+coalesce((s->'talents'->>'focus')::int,0)*.05+jsonb_array_length(party)*.10+mastery*.015+case when spec=1 then .25 else 0 end+(ext->>'prestige')::int*.04));
   kills:=least(12000,floor(seconds/rate)::int);
   if dungeon>0 then kills:=least(kills,12-dungeon);end if;
   if kills>0 then
     xp_gain:=kills*(11+z*19+route*9+case when spec=2 then 7 else 0 end); xp:=(s->>'xp')::int+xp_gain; bonus:=0;
     while xp>=case when lv<15 then 32+lv*19 else 200+lv*lv*3 end and lv<100 loop
        xp:=xp-(case when lv<15 then 32+lv*19 else 200+lv*lv*3 end); lv:=lv+1; bonus:=bonus+1;
     end loop;
     s:=s||jsonb_build_object('level',lv,'xp',xp,'silver',(s->>'silver')::int+kills*(7+z*8),'ore',(s->>'ore')::int+floor(kills/2.0)::int,'kills',(s->>'kills')::int+kills,'points',(s->>'points')::int+bonus);
     bag:=s->'bag';
     -- At most 160 discrete drops per catch-up; surplus kills still grant currency and XP.
     rolls:=least(160,kills);
     for i in 1..rolls loop
       if random()<least(.90,.50+case when spec=3 then .13 else 0 end+loot_bonus/250.0+coalesce((s->'talents'->>'focus')::int,0)*.003) or (s->>'kills')::int=1 then
         item:=frontier_private.roll_item(c,greatest(1,lv-floor(random()*3)::int));
         if jsonb_array_length(bag)<200 then bag:=bag||jsonb_build_array(item);loot:=jsonb_build_array(item)||loot;end if;
       end if;
     end loop;
     s:=s||jsonb_build_object('bag',bag);
     if dungeon>0 then
       dungeon:=dungeon+kills;
       if dungeon>=12 then
         item:=frontier_private.roll_item(c,lv,3);item:=item||jsonb_build_object('name','Ironhold '||(item->>'name'),'source','Ironhold instance');s:=s||jsonb_build_object('dungeon',0,'dungeon_runs',(s->>'dungeon_runs')::int+1,'silver',(s->>'silver')::int+200+z*100,'bag',case when jsonb_array_length(s->'bag')<200 then s->'bag'||jsonb_build_array(item) else s->'bag' end);loot:=jsonb_build_array(item)||loot;
       else s:=jsonb_set(s,'{dungeon}',to_jsonb(dungeon));end if;
     end if;
     p.last_tick:=p.last_tick+make_interval(secs=>kills*rate);
     if jsonb_array_length(loot)>0 then s:=jsonb_set(s,'{logs}',(select jsonb_agg(value) from (select value from jsonb_array_elements(loot||(s->'logs')) limit 12) a));end if;
     s:=frontier_private.manage_bag(s,(s->>'auto_equip')::boolean,(s->>'auto_salvage')::boolean);
   end if;
 end if;
 gain:=(s->>'kills')::int-kill_before;
 if gain>0 then
   ext:=jsonb_set(ext,array['mastery',fam],to_jsonb(coalesce((ext->'mastery'->>fam)::bigint,0)+gain));
   qty:=greatest(0,((s->>'kills')::int/5-kill_before/5))*(1+(ext->'tools'->>job)::int);
   ext:=jsonb_set(ext,array['materials',job::text],to_jsonb((ext->'materials'->>job)::int+qty));
   ext:=jsonb_set(ext,array['skills',job::text],to_jsonb((ext->'skills'->>job)::int+qty));
   ext:=jsonb_set(ext,array['journal',z::text||'-'||route::text],to_jsonb(coalesce((ext->'journal'->>(z::text||'-'||route::text))::bigint,0)+gain));
   for npc_id in select value from jsonb_array_elements_text(party) loop
     npc_progress:=jsonb_set(npc_progress,array[npc_id],to_jsonb(coalesce((npc_progress->>npc_id)::int,0)+gain),true);
   end loop;
   s:=s||jsonb_build_object('npc_progress',npc_progress);
 end if;
 if guild_id_v is not null and gain>0 then
  update frontier_private.guild_members set contribution=contribution+gain where player_id=p.id;
  update frontier_private.guilds g set xp=g.xp+gain where id=guild_id_v;
 end if;
 num:=coalesce((payload->>'choice')::int,-1);
 if action='discipline' and num between 1 and 3 and lv>=5 then ext:=jsonb_set(ext,'{spec}',to_jsonb(num));
 elsif action='expedition' and num between 0 and 5 and lv>=1+num*3 and dungeon=0 then ext:=jsonb_set(ext,'{route}',to_jsonb(num));
 elsif action='profession' and num between 0 and 7 then ext:=jsonb_set(ext,'{job}',to_jsonb(num));
 elsif action='tool_upgrade' then
   n:=(ext->'tools'->>job)::int;fee:=20*(n+1);
   if n>=10 or (ext->'materials'->>job)::int<fee then raise exception 'Insufficient supplies or maximum tool rank';end if;
   ext:=jsonb_set(ext,array['materials',job::text],to_jsonb((ext->'materials'->>job)::int-fee));
   ext:=jsonb_set(ext,array['tools',job::text],to_jsonb(n+1));
 elsif action='supply_sell' or action='market_list' then
   if (ext->'materials'->>job)::int<10 then raise exception 'Need 10 units';end if;
   if action='market_list' then
    if num not between 10 and 500 or (select count(*) from frontier_private.stalls where seller=p.id)>=5 then raise exception 'Check price or collect existing offers';end if;
    insert into frontier_private.stalls(seller,material,price) values(p.id,job,num);
   else s:=jsonb_set(s,'{silver}',to_jsonb((s->>'silver')::int+30+job*2));end if;
   ext:=jsonb_set(ext,array['materials',job::text],to_jsonb((ext->'materials'->>job)::int-10));
 elsif action='market_take' then
   select * into trade from frontier_private.stalls where id::text=payload->>'offer' for update;
   if not found then raise exception 'Offer no longer available';end if;
   if trade.seller=p.id then
    if trade.sold then s:=jsonb_set(s,'{silver}',to_jsonb((s->>'silver')::int+trade.price));end if;
    delete from frontier_private.stalls where id=trade.id;
   else
    if trade.sold or trade.price>(s->>'silver')::int then raise exception 'Unavailable or insufficient silver';end if;
    s:=jsonb_set(s,'{silver}',to_jsonb((s->>'silver')::int-trade.price));update frontier_private.stalls set sold=true where id=trade.id;
   end if;
   if not trade.sold then ext:=jsonb_set(ext,array['materials',trade.material::text],to_jsonb((ext->'materials'->>trade.material)::int+10));end if;
 elsif action='friend' then
   npc_id:=payload->>'npc';if not exists(select 1 from jsonb_array_elements(frontier_private.npc_roster()) where value->>'id'=npc_id) then raise exception 'Unknown adventurer';end if;
   ext:=jsonb_set(ext,'{friends}',case when (ext->'friends') ? npc_id then (ext->'friends')-npc_id else (ext->'friends')||jsonb_build_array(npc_id) end);
 elsif action='fortress' then
   select coalesce(sum((value->>'score')::int),0) into gearscore from jsonb_each(s->'gear');
   if gearscore+mastery*5+jsonb_array_length(party)*25<100+floor_no*45 or lv<5 then raise exception 'Train your party or improve equipment';end if;
   if jsonb_array_length(s->'bag')>=200 then raise exception 'Inventory full';end if;
   floor_no:=floor_no+1;ext:=jsonb_set(ext,'{floor}',to_jsonb(floor_no));
   item:=frontier_private.roll_item(c,lv,case when floor_no%10=0 then 5 when floor_no%5=0 then 4 else 3 end);
   loot:=jsonb_build_array(item);s:=s||jsonb_build_object('bag',(s->'bag')||loot,'silver',(s->>'silver')::int+100);
 elsif action='prestige' and floor_no>=10 and floor_no/10>(ext->>'prestige')::int then ext:=jsonb_set(ext,'{prestige}',to_jsonb(floor_no/10));
 elsif action='hunt_on' then p.hunt_until:=t+interval '24 hours';p.last_tick:=t;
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
 elsif action in ('party_add','party_remove','npc_chat') then
   npc_id:=payload->>'npc';select value into npc from jsonb_array_elements(frontier_private.npc_roster()) where value->>'id'=npc_id;
   if npc is null then raise exception 'Unknown companion';end if;
   if action='party_add' then
     if jsonb_array_length(party)>=3 then raise exception 'Party is full';end if;
     if not party ? npc_id then party:=party||jsonb_build_array(npc_id);end if;
     s:=s||jsonb_build_object('party',party);
   elsif action='party_remove' then s:=s||jsonb_build_object('party',party-npc_id);
   else
     msg:=left(btrim(coalesce(payload->>'message','')),200);if msg='' then raise exception 'Enter a message';end if;
     if coalesce((s->>'npc_chat_at')::timestamptz,'2000-01-01'::timestamptz)>t-interval '2 seconds' then raise exception 'Please wait before sending another message';end if;
     reply:=frontier_private.npc_answer(npc,msg,p.name,lv,z,party ? npc_id);
     chat_data:=coalesce(s->'npc_chat','[]'::jsonb)||jsonb_build_array(jsonb_build_object('npc',npc_id,'message',msg,'reply',reply,'at',t));
     select coalesce(jsonb_agg(value order by ord),'[]') into chat_data from (select value,ord from jsonb_array_elements(chat_data) with ordinality a(value,ord) order by ord desc limit 20) v;
     s:=s||jsonb_build_object('npc_chat',chat_data,'npc_chat_at',t);
   end if;
 elsif action='guild_create' then
   if guild_id_v is not null then raise exception 'Leave your current guild first';end if;
   nm:=btrim(coalesce(payload->>'name',''));if nm !~ '^[A-Za-z0-9 _-]{3,24}$' then raise exception 'Use 3–24 letters or numbers';end if;
   insert into frontier_private.guilds(name,founder) values(nm,p.id) returning id into guild_id_v;
   insert into frontier_private.guild_members(player_id,guild_id,role) values(p.id,guild_id_v,'leader');
 elsif action='guild_join' then
   if guild_id_v is not null then raise exception 'Leave your current guild first';end if;
   select * into guild_row from frontier_private.guilds where id::text=payload->>'guild' for update;
   if not found then raise exception 'Guild not found';end if;guild_id_v:=guild_row.id;
   if (select count(*) from frontier_private.guild_members where guild_id=guild_id_v)>=30 then raise exception 'Guild is full';end if;
   insert into frontier_private.guild_members(player_id,guild_id,claimed_cycle,role)
   values(p.id,guild_id_v,guild_row.boss_cycle,case when exists(select 1 from frontier_private.guild_members where guild_id=guild_id_v) then 'member' else 'leader' end);
 elsif action='guild_leave' then
   if guild_id_v is not null then
     delete from frontier_private.guild_members where player_id=p.id;
     if member_row.role='leader' then update frontier_private.guild_members set role='leader' where player_id=(select player_id from frontier_private.guild_members where guild_id=guild_id_v order by joined_at limit 1);end if;
     guild_id_v:=null;
   end if;
 elsif action='guild_recruit' then
   if guild_id_v is null or member_row.role<>'leader' then raise exception 'Only guild leaders may recruit companions';end if;
   npc_id:=payload->>'npc';if not exists(select 1 from jsonb_array_elements(frontier_private.npc_roster()) where value->>'id'=npc_id) then raise exception 'Unknown companion';end if;
   perform 1 from frontier_private.guilds where id=guild_id_v for update;
   if (select count(*) from frontier_private.guild_npcs n where n.guild_id=guild_id_v)>=3 then raise exception 'Guild companion limit reached';end if;
   insert into frontier_private.guild_npcs(guild_id,npc_id) values(guild_id_v,npc_id) on conflict do nothing;
 elsif action='guild_chat' then
   if guild_id_v is null then raise exception 'Join a guild first';end if;
   msg:=left(btrim(coalesce(payload->>'message','')),200);if msg='' then raise exception 'Enter a message';end if;
   if coalesce((s->>'guild_chat_at')::timestamptz,'2000-01-01'::timestamptz)>t-interval '3 seconds' then raise exception 'Please wait before sending another message';end if;
   insert into frontier_private.guild_messages(guild_id,sender,body) values(guild_id_v,p.name,msg);
   s:=s||jsonb_build_object('guild_chat_at',t);
   -- Mention a clearly labeled AI guild companion to request a contextual answer.
   select value into npc from jsonb_array_elements(frontier_private.npc_roster()) where lower(msg) like '%@'||(value->>'id')||'%' limit 1;
   if npc is not null then reply:=frontier_private.npc_answer(npc,msg,p.name,lv,z,party ? (npc->>'id'));insert into frontier_private.guild_messages(guild_id,sender,is_ai,body) values(guild_id_v,npc->>'name',true,left(reply,240));end if;
 elsif action='guild_strike' then
   if guild_id_v is null then raise exception 'Join a guild first';end if;
   select * into guild_row from frontier_private.guilds where id=guild_id_v for update;
   if guild_row.boss_respawn<=t then update frontier_private.guilds set boss_hp=3000,boss_respawn=null where id=guild_id_v returning * into guild_row;end if;
   if guild_row.boss_hp<=0 then raise exception 'Guild captain defeated; claim your reward';end if;
   if coalesce((s->>'guild_strike_at')::timestamptz,'2000-01-01'::timestamptz)>t-interval '5 seconds' then raise exception 'Captain strike is recovering';end if;
   select coalesce(sum((value->>'score')::int),0) into gearscore from jsonb_each(s->'gear');
   bossdamage:=least(500,greatest(10,gearscore/4+jsonb_array_length(party)*15));
   update frontier_private.guilds set boss_hp=greatest(0,boss_hp-bossdamage),
    boss_cycle=boss_cycle+case when boss_hp<=bossdamage then 1 else 0 end,
    boss_respawn=case when boss_hp<=bossdamage then t+interval '15 minutes' else null end where id=guild_id_v;
   s:=s||jsonb_build_object('guild_strike_at',t);
 elsif action='guild_claim' then
   if guild_id_v is null then raise exception 'Join a guild first';end if;
   select * into guild_row from frontier_private.guilds where id=guild_id_v;
   if guild_row.boss_cycle<=member_row.claimed_cycle or member_row.contribution<10 then raise exception 'No guild captain reward available';end if;
   if jsonb_array_length(s->'bag')>=200 then raise exception 'Inventory full';end if;
   item:=frontier_private.roll_item(c,lv,4);item:=item||jsonb_build_object('name','Guild Captain '||(item->>'name'),'source','Guild captain');
   s:=s||jsonb_build_object('bag',(s->'bag')||jsonb_build_array(item),'silver',(s->>'silver')::int+250);
   update frontier_private.guild_members set claimed_cycle=guild_row.boss_cycle where player_id=p.id;loot:=jsonb_build_array(item);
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
      if boss.hp=0 and jsonb_array_length(s->'bag')<200 then item:=frontier_private.roll_item(c,lv,4);item:=item||jsonb_build_object('name','Ironroad Warden '||(item->>'name'),'source','World boss');s:=s||jsonb_build_object('boss_wins',(s->>'boss_wins')::int+1,'bag',s->'bag'||jsonb_build_array(item));end if;
    end if;
 elsif action not in ('sync','create') then raise exception 'Invalid command';end if;
 s:=jsonb_set(s,'{frontier}',ext);
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'material',o.material,'price',o.price,'mine',o.seller=p.id,'sold',o.sold)),'[]') into offers from (select * from frontier_private.stalls where seller=p.id or not sold order by (seller=p.id) desc,price limit 30) o;
 select coalesce(jsonb_agg(jsonb_build_object('name',a.name,'floor',a.f)),'[]') into ranks from (select pl.name,(pl.state#>>'{frontier,floor}')::int f from frontier_private.players pl where (pl.state#>>'{frontier,floor}')::int>0 order by f desc limit 10) a;
 update frontier_private.players set state=s,last_tick=p.last_tick,hunt_until=p.hunt_until,last_seen=t,
  x=greatest(.08,least(.92,coalesce((payload->>'x')::numeric,p.x))),y=greatest(.18,least(.85,coalesce((payload->>'y')::numeric,p.y))) where id=p.id;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'class',class,'level',state->'level','x',x,'y',y)),'[]') into peerlist from (select * from frontier_private.players where id<>p.id and (state->>'zone')::int=z and (state->>'dungeon')::int=0 and last_seen>t-interval '45 seconds' order by last_seen desc limit 20) peers;
 update frontier_private.bosses b set hp=max_hp,cycle=cycle+1,respawn_at=null where b.zone=z and b.respawn_at<=t;
 select * into boss from frontier_private.bosses b where b.zone=z;
 -- Only disclose public guild names, roster names and messages of the caller's own guild.
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'xp',g.xp,'members',(select count(*) from frontier_private.guild_members m where m.guild_id=g.id)) order by g.xp desc),'[]') into guild_list from (select g0.* from frontier_private.guilds g0 order by g0.xp desc limit 25) g;
 if guild_id_v is not null then
   -- Process time-based guild companion contributions once, when a member next syncs.
   update frontier_private.guild_npcs n set contribution=contribution+least(48,floor(extract(epoch from (t-n.last_contribution))/1800)::int),
       last_contribution=t where n.guild_id=guild_id_v and n.last_contribution<=t-interval '30 minutes';
   update frontier_private.guilds set boss_hp=3000,boss_respawn=null where id=guild_id_v and boss_respawn<=t;
   select * into guild_row from frontier_private.guilds where id=guild_id_v;
   select * into member_row from frontier_private.guild_members where player_id=p.id;
   select jsonb_build_object('id',guild_row.id,'name',guild_row.name,'xp',guild_row.xp,'level',1+floor(guild_row.xp/500.0),'boss_hp',guild_row.boss_hp,'boss_cycle',guild_row.boss_cycle,'boss_respawn',guild_row.boss_respawn,'my_contribution',member_row.contribution,'can_claim',guild_row.boss_cycle>member_row.claimed_cycle and member_row.contribution>=10,'role',member_row.role,
     'members',(select coalesce(jsonb_agg(jsonb_build_object('name',a.name,'class',a.class,'role',m.role,'contribution',m.contribution) order by m.contribution desc),'[]') from frontier_private.guild_members m join frontier_private.players a on a.id=m.player_id where m.guild_id=guild_id_v),
     'ai_members',(select coalesce(jsonb_agg(v.value||jsonb_build_object('contribution',n.contribution)),'[]') from frontier_private.guild_npcs n join lateral jsonb_array_elements(frontier_private.npc_roster()) v(value) on v.value->>'id'=n.npc_id where n.guild_id=guild_id_v),
     'chat',(select coalesce(jsonb_agg(jsonb_build_object('sender',v.sender,'ai',v.is_ai,'body',v.body,'at',v.sent_at) order by v.id),'[]') from (select * from frontier_private.guild_messages where guild_id=guild_id_v order by id desc limit 30) v)) into guild_info;
 end if;
 select coalesce(jsonb_agg(value||jsonb_build_object('level',least(100,(value->>'level')::int+floor(coalesce((npc_progress->>(value->>'id'))::numeric,0)/100)::int+greatest(0,least(24,floor(extract(epoch from (t-'2026-12-17'::timestamptz))/86400)::int))),'power',40+((value->>'level')::int+floor(coalesce((npc_progress->>(value->>'id'))::numeric,0)/100)::int)*12,'in_party',coalesce(s->'party','[]') ? (value->>'id'))),'[]') into ai_list from jsonb_array_elements(frontier_private.npc_roster());
 return s||jsonb_build_object('name',p.name,'class',p.class,'player_id',p.id,'hunting',coalesce(p.hunt_until>t,false),'hunt_until',p.hunt_until,'server_time',t,'peers',case when (s->>'dungeon')::int>0 then '[]'::jsonb else peerlist end,'boss',jsonb_build_object('hp',boss.hp,'max_hp',boss.max_hp,'respawn_at',boss.respawn_at),'new_loot',loot,'guild',guild_info,'guilds',guild_list,'ai_players',ai_list,'offers',offers,'ranks',ranks,'weapon_mastery',mastery);
end $$;
revoke all on function public.frontier_game(text,jsonb,text) from public;
grant execute on function public.frontier_game(text,jsonb,text) to anon,authenticated;
