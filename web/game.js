'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x||0).toLocaleString(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const classes={warrior:{name:'Warrior',row:0,role:'Vanguard',description:'Sword & shield • Armor and mighty blows',skills:['Heavy slash','Shield bash','Sweeping cut'],signs:['⚔','▣','⛨']},assassin:{name:'Assassin',row:1,role:'Skirmisher',description:'Twin blades • Critical strikes and speed',skills:['Twin cuts','Flank strike','Cross cut'],signs:['⚔','➶','➳']},deadeye:{name:'Deadeye',row:2,role:'Marksman',description:'Longbow • Precision and ranged pressure',skills:['Aimed shot','Double shot','Quick shot'],signs:['➶','➴','⊙']}};
const regions=[
 {name:'Willowvale Meadows',desc:'Lv. 1–5 · Boars and grey wolves',need:1,background:'meadow.webp',enemy:['Wild Boar','Grey Wolf','Wild Boar','Grey Wolf','Boar Scout','Trail Raider'],types:[0,1,0,1,0,2]},
 {name:'Copperwood Forest',desc:'Lv. 6–13 · Wolves, bears and raiders',need:6,background:'copperwood.webp',enemy:['Grey Wolf','Trail Raider','Brown Bear','Grey Wolf','Spear Guard','Wild Boar'],types:[1,2,3,1,5,0]},
 {name:'Frostpeak Mountains',desc:'Lv. 14–25 · Bears and veteran guards',need:14,background:'frostpeak.webp',enemy:['Mountain Wolf','Frostpeak Bear','Iron Guard','Spear Guard','Mountain Wolf','Frostpeak Bear'],types:[1,3,2,5,1,3]},
 {name:'Sunstone Desert',desc:'Lv. 26+ · Scorpions and desert mercenaries',need:26,background:'sunstone.webp',enemy:['Sand Scorpion','Desert Raider','Caravan Guard','Sand Scorpion','Veteran Mercenary','Desert Raider'],types:[4,2,5,4,5,2]}
];
const rarities=['Common','Uncommon','Rare','Epic','Legendary','Unique','Masterwork','Anomaly'],rarityColor=['#dfebd8','#8cdf8a','#73b9ff','#cf8dff','#ffbb58','#ef7952','#ef81c2','#5cf4e7'];
const slots=['weapon','offhand','helmet','chest','legs','boots','gloves','pouch','belt'];
const slotIcons={weapon:'sword',offhand:'shield',helmet:'helmet',chest:'armor',legs:'armor',boots:'boots',gloves:'armor',pouch:'pouch',belt:'belt'};
let state=null,selectedClass='warrior',page='hunt',filter=-1,busy=false,queued=false,online=false,toastTimer,latestID='',requestCounter=0,pending={};
const SERVER='https://uauudiuhhtpaliatvjtw.supabase.co';
const API_KEY='sb_publishable_1rccDXhmSyAwOff0is63EQ_9pUQnF6l';
let localToken='';
function deviceToken(){if(localToken)return localToken;try{localToken=localStorage.getItem('saffron-guest-v2')||''}catch(e){}if(!/^[a-f0-9]{64}$/.test(localToken)){const a=new Uint8Array(32);crypto.getRandomValues(a);localToken=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');try{localStorage.setItem('saffron-guest-v2',localToken)}catch(e){throw Error('Guest storage unavailable')}}return localToken}
window.frontierResponse=(id,response)=>{const p=pending[id];if(!p)return;delete pending[id];clearTimeout(p.timeout);if(response.error)p.reject(Error(response.error));else p.resolve(response.data)};
async function api(action,payload={}){if(window.NativeFrontier?.rpc){return new Promise((resolve,reject)=>{const id=String(++requestCounter),timeout=setTimeout(()=>{delete pending[id];reject(Error('Connection timed out'))},25000);pending[id]={resolve,reject,timeout};window.NativeFrontier.rpc(id,action,JSON.stringify(payload))})}const res=await fetch(SERVER+'/rest/v1/rpc/frontier_game',{method:'POST',headers:{apikey:API_KEY,'Content-Type':'application/json'},body:JSON.stringify({action,payload,device_token:deviceToken()})});const data=await res.json();if(!res.ok)throw Error(data.message||'Could not connect to the realm');return data}
function normalizeEquipment(s){
 if(!s||s.needs_character)return s;
 function normalize(i){if(!i)return i;if(i.slot==='amulet')return {...i,slot:'belt',icon:'belt',name:i.name.replace('Pendant','Field Belt')};if(i.slot==='ring')return {...i,slot:'pouch',icon:'pouch',name:i.name.replace('Band','Utility Pouch')};return i}
 const gear={};const bag=(s.bag||[]).map(normalize);for(const i of Object.values(s.gear||{})){const n=normalize(i);if(gear[n.slot])bag.push(n);else gear[n.slot]=n}
 return {...s,gear,bag,logs:(s.logs||[]).map(normalize),new_loot:(s.new_loot||[]).map(normalize)};
}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2600)}
function score(s=state){return Object.values(s?.gear||{}).reduce((n,i)=>n+i.score,0)}
const classCards=()=>{$('classCards').innerHTML=Object.entries(classes).map(([id,c])=>'<button class="class-choice '+(id===selectedClass?'selected':'')+'" onclick="choose(\''+id+'\')"><div class="class-img" style="background-position:0 '+c.row*50+'%"></div><b>'+c.name+'</b><small>'+c.role+'</small></button>').join('')};
function choose(c){selectedClass=c;classCards()}
async function init(){try{$('retry').hidden=true;$('connection').textContent='Connecting to the realm…';const s=await api('sync');online=true;if(s.needs_character){$('connection').textContent='Realm online · Create your adventurer';$('creation').hidden=false;classCards()}else{state=normalizeEquipment(s);launch()}}catch(e){$('connection').textContent='Connection unavailable: '+e.message;$('retry').hidden=false;online=false}}
$('retry').onclick=init;
let creationInProgress=false,creationSelection=null;
function creationStatus(message){$('connection').textContent=message}
$('createCharacter').onclick=()=>{
  if(creationInProgress)return;
  const name=$('heroName').value.trim();
  if(!/^[A-Za-z0-9 _-]{3,18}$/.test(name)){creationStatus('Enter a valid character name (3–18 letters, numbers, spaces, underscores or hyphens).');return}
  creationSelection={name,class:selectedClass};
  dialog('<h2>Confirm your adventurer</h2><p>Create <b>'+esc(name)+'</b> as a <b>'+classes[selectedClass].name+'</b>?</p><p class="note muted">Your class is permanent for this character.</p><div class="gear-actions"><button class="secondary" onclick="closeModal()">Go back</button><button class="primary" id="confirmCharacter" onclick="submitCharacter()">Create character</button></div>');
};
async function submitCharacter(){
  if(creationInProgress||!creationSelection)return;
  const selection=creationSelection;creationInProgress=true;closeModal();
  $('createCharacter').disabled=true;$('createCharacter').textContent='Creating character…';creationStatus('Creating your adventurer…');
  try{
    const result=await api('create',selection);
    if(!result||result.needs_character||!result.class)throw Error('Character creation did not complete. Please try again.');
    state=normalizeEquipment(result);launch();
  }catch(e){
    const message=String(e.message||e);
    creationStatus(/unique|duplicate/i.test(message)?'That character name is already taken. Choose a different name.':message);
    toast($('connection').textContent);
  }finally{creationInProgress=false;creationSelection=null;$('createCharacter').disabled=false;$('createCharacter').textContent='Enter the frontier'}
}

function launch(){$('onboarding').hidden=true;$('app').hidden=false;online=true;render();initCanvas();navigate('hunt');}
async function command(action,payload={},msg=''){if(!state)return;if(busy){if(action==="sync")return;return new Promise(resolve=>setTimeout(()=>resolve(command(action,payload,msg)),150));}busy=true;try{const old=state;const next=await api(action,{...payload,x:hero.x,y:hero.y});if(next.needs_character)throw Error('Guest account not found');state=normalizeEquipment(next);online=true;
if(old.zone!==state.zone||old.dungeon!==state.dungeon&&(!old.dungeon||!state.dungeon))resetWorld();
if(state.new_loot?.length){let best=[...state.new_loot].sort((a,b)=>b.rarity-a.rarity)[0];if(best.id!==latestID){latestID=best.id;fieldMessage(best.name,rarityColor[best.rarity]);if(best.rarity>=3)toast(rarities[best.rarity]+' loot: '+best.name);if(best.rarity>=5)effect(rarities[best.rarity].toUpperCase()+' DROP',rarityColor[best.rarity],hero.x,hero.y-.18)}}
if(old.level<state.level)toast('LEVEL '+state.level+' • '+state.points+' training points');
if(msg)toast(msg);render();if(page==='social'&&socialTab==='world'&&action==='sync'){const feed=$('feed');if(feed&&JSON.stringify(old.world)!==JSON.stringify(state.world)){let bottom=feed.scrollHeight-feed.scrollTop-feed.clientHeight<30;feed.innerHTML=worldLines();if(bottom)feed.scrollTop=feed.scrollHeight}return state;}if(page!=='hunt'&&action!=='sync')renderPage();else if(action==='sync'&&$('modal').hidden&&((page==='gear'&&old.bag.length!==state.bag.length)||(page==='town'&&campView!==2&&old.kills!==state.kills)||(page==='social'&&typeof document.activeElement!=='undefined'&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)&&JSON.stringify(old.guild)!==JSON.stringify(state.guild))))renderPage();return state;
}catch(e){online=false;$('connectionStatus').textContent='● Reconnecting';$('connectionStatus').classList.add('connect-bad');if(action!=='sync')toast(e.message)}finally{busy=false}}
function render(){if(!state)return;let c=classes[state.class],z=regions[state.zone];$('name').textContent=state.name;$('classLevel').textContent=c.name+' · Level '+state.level;$('avatar').style.backgroundPosition='0 '+c.row*50+'%';$('silver').textContent=fmt(state.silver);$('ore').textContent=fmt(state.ore);let xpMax=state.level<15?32+state.level*19:200+state.level*state.level*3;$('xpFill').style.width=clamp(state.xp/xpMax*100,0,100)+'%';$('zoneBread').textContent=state.dungeon?'INSTANCED DUNGEON':'REGION 0'+(state.zone+1)+' · OPEN WORLD';$('zoneName').textContent=state.dungeon?'Ironhold Depths':z.name+(state.frontier?.route?' · '+trails[state.frontier.route]:'');$('zoneDesc').textContent=state.dungeon?'Private dungeon • Guaranteed epic completion reward':z.desc;$('huntStatus').textContent=state.hunting?'AUTO HUNT ACTIVE':'HUNT PAUSED';$('peersCount').textContent=state.dungeon?'Private instance':(state.peers?.length||0)+' players · '+(state.ai_players?.length||0)+' AI';$('dungeonLabel').hidden=!state.dungeon;$('dungeonLabel').textContent='Dungeon progress '+Math.max(0,state.dungeon-1)+'/11';$('kills').textContent=fmt(state.kills);$('power').textContent=fmt(score());$('huntToggle').innerHTML=state.hunting?'Ⅱ Pause hunt<small>24h session running</small>':'▶ Start AFK hunt<small>24 hours</small>';$('connectionStatus').textContent=online?'● Realm connected':'● Reconnecting';$('connectionStatus').classList.toggle('connect-bad',!online);
$('summary').innerHTML='<div class="panel-head"><h2>Adventurer</h2><span class="chip">'+c.role+'</span></div><div class="statgrid"><div>Item power<b>'+fmt(score())+'</b></div><div>Level<b>'+state.level+'</b></div><div>Equipment<b>'+Object.keys(state.gear).length+'/9</b></div><div>Talent pts<b>'+state.points+'</b></div></div>';
$('realmPanel').innerHTML='<div class="panel-head"><h2>Nearby players</h2><span class="chip">'+(state.peers?.length||0)+'</span></div>'+((state.peers||[]).length?state.peers.map(p=>'<div class="rowcard"><div><b>'+esc(p.name)+'</b><p>'+classes[p.class].name+' · Lv. '+p.level+'</p></div></div>').join(''):'<div class="empty">No other connected adventurers in this region.</div>');
let logs=(state.logs||[]).slice(0,7);$('lootDesktop').innerHTML=logs.length?logs.map(lootRow).join(''):'<div class="empty">Loot appears as you defeat enemies.</div>';$('lootMobile').innerHTML='<div class="panel-head"><h2>Recent loot</h2><button class="small-btn" onclick="navigate(\'gear\')">Inventory</button></div>'+(logs.length?logs.slice(0,2).map(lootRow).join(''):'<div class="empty">Your hunt rewards will appear here.</div>');$('worldBoss').innerHTML=bossPanel();renderSkills();updateTime()}
function updateTime(){if(!state)return;const s=state.hunting?Math.max(0,(Date.parse(state.hunt_until)-Date.now())/1000):0;$('huntTime').textContent=state.hunting?Math.floor(s/3600)+'h '+Math.floor(s%3600/60)+'m':'--'}
function lootRow(i){return '<div class="loot-row rarity'+i.rarity+'"><i class="ico '+i.icon+'"></i><div><b class="item-name">'+esc(i.name)+'</b><small>'+rarities[i.rarity]+' · Lv. '+i.level+' · '+i.score+' power</small></div></div>'}
function bossPanel(){let b=state.boss||{hp:0,max_hp:1};return '<div class="panel-head"><h2>World boss</h2><span class="chip">SHARED</span></div><b>Ironroad Warden</b><p class="muted">All players in this region damage the same boss.</p><div class="progress boss"><i style="width:'+100*b.hp/Math.max(1,b.max_hp)+'%"></i></div><small>'+fmt(b.hp)+' / '+fmt(b.max_hp)+' HP</small><button class="primary full" style="margin-top:10px" onclick="attackBoss()" '+(b.hp<=0?'disabled':'')+'>Strike boss</button>'}
async function attackBoss(){await command('boss',{},'Boss strike sent');if(page==='map')renderPage();effect('BOSS STRIKE','#ffe6a1',hero.x,hero.y-.12)}
function renderSkills(){const c=classes[state.class];$('skillControls').innerHTML=c.skills.map((n,i)=>'<div class="skill"><span>'+c.signs[i]+'</span><b>'+n+'</b><small>Automatic</small></div>').join('')}
$('huntToggle').onclick=()=>command(state.hunting?'hunt_off':'hunt_on',{},state.hunting?'Hunt paused':'24-hour hunt started');
function navigate(p){page=p;$('huntView').hidden=p!=='hunt';$('page').hidden=p==='hunt';document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));if(p!=='hunt')renderPage();else resizeCanvas();window.scrollTo(0,0)}
document.querySelectorAll('.nav button').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
function pageHead(title,desc){return '<div class="page-title"><h1>'+title+'</h1><p>'+desc+'</p></div>'}
function tile(i,equip=false){if(!i)return '';return '<button class="'+(equip?'slot':'item-tile')+' rarity'+i.rarity+'" onclick="inspect(\''+i.id+'\')"><i class="ico '+i.icon+'"></i><b class="item-name">'+(equip?i.slot:esc(i.name))+'</b><small>'+i.score+' power'+(i.plus?' · +'+i.plus:'')+'</small>'+(i.locked?'<span class="up">🔒</span>':'')+'</button>'}
const trades=['Mining','Smithing','Fishing','Woodcutting','Leatherwork','Cooking','Weaving','Farming'], supplies=['Iron','Rivets','Trout','Cedar','Hide','Rations','Linen','Wheat'];
const paths={warrior:['Blademaster','Vanguard','Iron Guard'],assassin:['Duelist','Blade Dancer','Ambusher'],deadeye:['Sharpshooter','Pathfinder','Marksman']};
const trails=['Foothills','Old road','Riverbank','Watchtower','High pass','Citadel'];
let campView=0;
function featureUI(){
 const f=state.frontier;if(!f)return '';
 const button=(label,action,n=-1,blocked=false)=>`<button class="secondary" ${blocked?'disabled':''} onclick="command('${action}',{choice:${n}})">${label}</button>`;
 const row=(title,sub,control)=>`<div class="rowcard"><div><b>${title}</b><p>${sub}</p></div>${control}</div>`;
 const panel=(title,body)=>'<section class="panel page-panel"><h2>'+title+'</h2>'+body+'</section>';
 const w=state.gear.weapon, family=w?.family||w?.name||'Unarmed';
 if(page==='talents')return panel('Weapon mastery',row(esc(family),fmt(f.mastery[family])+' defeats · +1.5% efficiency per rank','Rank '+state.weapon_mastery+'/50'))+panel('Choose a discipline',paths[state.class].map((x,i)=>row(x,['+25% hunt efficiency','+7 XP per defeat','+13 percentage points to loot chance before cap'][i],button(state.level<5?'Lv. 5':f.spec===i+1?'Active':'Select','discipline',i+1,state.level<5||f.spec===i+1))).join(''));
 if(page==='map')return panel('Expeditions · '+regions[state.zone].name,trails.map((x,i)=>row(x,fmt(f.journal[state.zone+'-'+i])+' defeats · +'+i*9+' XP · +'+(i*1.6).toFixed(1)+'s base time',button(f.route===i?'Active':state.level<1+i*3?'Lv. '+(1+i*3):'Travel','expedition',i,!!state.dungeon||f.route===i||state.level<1+i*3))).join(''));
 if(page==='social')return panel('Companion friends',state.ai_players.map(n=>row(esc(n.name)+' · AI',esc(n.personality),`<button class="secondary" onclick="command('friend',{npc:'${n.id}'})">${f.friends.includes(n.id)?'Unfriend':'Befriend'}</button>`)).join(''));
 if(page!=='town')return '';
 let j=f.job,k=f.floor,power=score()+state.weapon_mastery*5+(state.party||[]).length*25;
 let tabs='<div class="filter-row">'+['Forge','Trades','Market','Fortress','Campaign'].map((n,i)=>`<button class="${campView===i?'active':''}" onclick="campView=${i};renderPage()">${n}</button>`).join('')+'</div>';
 if(campView===4)return tabs+board();
 if(!campView)return tabs+contractPanel()+forgePanel();
 if(campView===1)return tabs+panel('Active trade · '+trades[j],'<p>Every five defeats produce '+(1+f.tools[j])+' '+supplies[j]+'. Training continues during AFK hunts.</p>'+row('Tool rank '+f.tools[j]+'/10','Upgrade costs '+20*(f.tools[j]+1)+' '+supplies[j],button('Upgrade','tool_upgrade',-1,f.tools[j]>=10||f.materials[j]<20*(f.tools[j]+1))))+panel('Professions',trades.map((x,i)=>row(x+' · Lv. '+(1+Math.floor(Math.sqrt(f.skills[i]/10))),fmt(f.materials[i])+' '+supplies[i],button(j===i?'Active':'Train','profession',i,j===i))).join(''));
 if(campView===2)return tabs+panel('Supply exchange',row(supplies[j]+' × '+fmt(f.materials[j]),'Change goods under Trades',button('Sell 10 · '+(30+j*2)+' silver','supply_sell',-1,f.materials[j]<10))+'<p>List ten units for other players. The market holds them until sold or cancelled.</p><div class="chat-compose"><input id="askPrice" type="number" min="10" max="500" value="50"><button class="primary" onclick="listGoods()">List for silver</button></div>')+panel('Open offers',state.offers.map(o=>row('10 '+supplies[o.material],o.price+' silver',`<button class="secondary" onclick="command('market_take',{offer:'${o.id}'})">${o.mine?(o.sold?'Collect':'Cancel'):'Buy'}</button>`)).join('')||'<p>No offers yet.</p>');
 return tabs+panel('Ironroad Fortress · Floor '+(k+1),'<p>Party strength includes gear, mastery and 25 per companion. Clearing a floor grants 100 silver and Epic equipment. Every fifth floor awards Legendary, every tenth Unique.</p>'+row(power+' / '+(100+k*45)+' strength','Minimum level 5',button('Clear floor','fortress',-1,state.level<5||power<100+k*45))+row('Prestige '+f.prestige,'+4% efficiency per ten floors',button('Claim','prestige',-1,k<10*(1+f.prestige))))+panel('Highest floors',state.ranks.map((v,i)=>row((i+1)+'. '+esc(v.name),'Floor '+v.floor,'')).join('')||'<p>No clears yet.</p>');
}
function listGoods(){const choice=Number($('askPrice').value);if(!Number.isInteger(choice)||choice<10||choice>500)return toast('Choose 10–500 silver');command('market_list',{choice})}

function renderPage(){if(!state)return;let h='';if(page==='gear'){const items=state.bag.filter(i=>filter<0||i.rarity===filter).sort((a,b)=>b.rarity-a.rarity||b.score-a.score);let r=classes[state.class].row;h=pageHead('Equipment & satchel','Nine practical slots, eight rarity tiers, rolled attributes and equipment sets.')+'<div class="panel page-panel"><div class="panel-head"><h2>Your equipment</h2><span class="chip">'+fmt(score())+' POWER</span></div><div class="paperdoll"><div class="character-preview"><div class="portrait-sprite '+((state.gear.chest?.rarity||0)>=6||(state.gear.weapon?.rarity||0)>=6?'master-preview':(state.gear.chest?.rarity||0)>=2||(state.gear.weapon?.rarity||0)>=3?'elite-preview':'')+'" style="background-position:0 '+r*50+'%"></div></div>'+slots.map(sl=>state.gear[sl]?tile(state.gear[sl],true):'<div class="slot"><i class="ico '+slotIcons[sl]+'" style="opacity:.35"></i><small>'+sl+'</small><b>Empty</b></div>').join('')+'</div><div class="gear-actions"><button class="primary" onclick="command(\'equip_best\',{},\'Best eligible gear equipped\')">Equip best</button><button class="secondary" onclick="salvageConfirm()">Salvage all</button></div><div class="automation"><label class="toggle">Auto-equip <input type="checkbox" '+(state.auto_equip?'checked':'')+' onchange="config(\'auto_equip\',this.checked)"></label><label class="toggle">Auto-salvage <input type="checkbox" '+(state.auto_salvage?'checked':'')+' onchange="config(\'auto_salvage\',this.checked)"></label></div><label class="muted">Salvage inferior gear up to <select onchange="config(\'salvage_rarity\',Number(this.value))">'+rarities.slice(0,4).map((n,i)=>'<option value="'+i+'" '+(state.salvage_rarity===i?'selected':'')+'>'+n+'</option>').join('')+'</select></label><p class="note muted">Equipped, locked, legendary and unique gear are protected from bulk salvage.</p><button class="secondary full" style="margin-top:12px" onclick="showDropRates()">Rarity drop rates</button><div class="section-label">Equipment sets</div>'+setList()+'</div><div class="panel"><div class="panel-head"><h2>Inventory</h2><span class="chip">'+state.bag.length+'/200</span></div><div class="filter-row"><button class="'+(filter===-1?'active':'')+'" onclick="setFilter(-1)">All</button>'+rarities.map((n,i)=>'<button class="rarity'+i+' '+(filter===i?'active':'')+'" onclick="setFilter('+i+')">'+n+'</button>').join('')+'</div><div class="inv-grid">'+items.map(i=>tile(i)).join('')+'</div>'+(!items.length?'<div class="empty">No gear in this category yet.</div>':'')+'</div>'}
if(page==='talents'){h=pageHead('Combat talents','Permanent class, flexible build investments.')+'<div class="panel page-panel"><div class="panel-head"><h2>'+classes[state.class].name+' training</h2><span class="chip">'+state.points+' POINTS</span></div>'+[['attack','Weapon mastery','Increases hunt speed and damage training.'],['guard','Armor discipline','Defensive training reduces recovery time between encounters.'],['focus','Precision training','Precision improves hunt efficiency and loot chance.']].map(([k,n,d])=>'<div class="rowcard"><div><b>'+n+' · Rank '+state.talents[k]+'</b><p>'+d+'</p></div><button class="primary" '+(state.points<1?'disabled':'')+' onclick="command(\'talent\',{stat:\''+k+'\'},\'Training point invested\')">Train</button></div>').join('')+'</div><div class="panel"><h2>Class techniques</h2>'+classes[state.class].skills.map((n,i)=>'<div class="rowcard"><div><b>'+n+'</b><p>'+['Primary physical attack','Secondary physical technique','Defensive movement'][i]+'</p></div><span class="chip">AUTO</span></div>').join('')+'</div>'}
if(page==='map'){h=pageHead('The frontier','Travel between shared regions or enter a private dungeon.')+'<div class="world-map">'+regions.map((z,i)=>'<div class="zone-card"><div><small>REGION 0'+(i+1)+'</small><h2>'+z.name+'</h2><small>'+z.desc+'</small></div><button class="primary" '+(state.level<z.need?'disabled':'')+' onclick="travel('+i+')">'+(state.level<z.need?'Lv. '+z.need:i===state.zone?'Current':'Travel')+'</button></div>').join('')+'</div><div class="panel page-panel"><div class="panel-head"><h2>Ironhold Depths</h2><span class="chip">SOLO INSTANCE</span></div><p>Clear 11 foes to earn an epic item and silver. Available at level 5.</p><button class="primary full" style="margin-top:10px" '+(state.level<5||state.dungeon?'disabled':'')+' onclick="enterDungeon()">'+(state.dungeon?'Dungeon in progress':state.level<5?'Unlock at Lv. 5':'Enter dungeon')+'</button></div><div class="panel">'+bossPanel()+'</div>'}
if(page==='social'){h=pageHead('Living Frontier','Adventurers, parties and guilds.')+socialPanel()}
if(page==='town'){h=pageHead('Frontier camp','Complete hunt contracts and craft practical equipment.')+(state.frontier?'':contractPanel()+forgePanel())}
if(page==='settings'){h=pageHead('Realm settings','Account and connection information.')+'<div class="panel page-panel"><div class="panel-head"><h2>Guest account</h2><span class="chip">'+(online?'CONNECTED':'OFFLINE')+'</span></div><p><b>'+esc(state.name)+'</b> · '+classes[state.class].name+' · Lv. '+state.level+'</p><p class="note muted">Class selection is permanent. Your guest character is server-owned and tied to your current installation. Google account linking is planned; uninstalling or clearing storage may remove your access to this character.</p></div><div class="panel"><h2>Game design</h2><p class="note muted">No music, amulets, charms, paid loot boxes or supernatural abilities. Physical combat, stylized modest male characters. AFK hunts last up to 24 hours and continue on the server while closed.</p><p class="note muted">Nearby adventurers and the world boss use the online realm. Other normal enemies are personal encounters in shared regions. AI adventurers are clearly labeled simulated companions with contextual scripted replies.</p></div>'}
$('page').innerHTML=page==='social'?h+featureUI():featureUI()+h;if(page==='social'&&socialTab==='world')$('feed').scrollTop=$('feed').scrollHeight}
let socialTab='adventurers',selectedNpc='hadi';
function switchSocial(tab){socialTab=tab;renderPage()}
function chooseNpc(id){selectedNpc=id;renderPage()}
function dispatchPanel(n){
 const f=state.frontier,o=f.orders[n.id],b=f.bonds[n.id]||0;
 return `<section class="panel page-panel"><h2>${esc(n.name)} · Bond ${Math.min(50,Math.floor(b/100))}</h2><p>${b} supplies delivered · +1 per trip for every 100, up to 50</p>`+(o?`<p>${o.amount} ${supplies[o.job]} · ${new Date(o.until).toLocaleString()}</p><button class="primary full" onclick="command('dispatch_claim',{npc:'${n.id}'})">Collect supplies</button>`:`<div class="chat-compose"><select id="cargo" class="performance-select">${supplies.map(x=>'<option>'+x+'</option>').join('')}</select><select id="duration" class="performance-select"><option>10m</option><option>1h</option><option>8h</option></select></div><button class="primary full" onclick="giveOrder('gather '+$('cargo').value+' '+$('duration').value)" ${n.in_party?'disabled':''}>Send on assignment</button>`)+`<div class="filter-row">${[n.in_party?'Stand down':'Join me','Status','Next goal'].map(x=>`<button onclick="giveOrder('${x}')">${x}</button>`).join('')}</div></section>`
}
function giveOrder(message){command('npc_chat',{npc:selectedNpc,message})}
function worldLines(){return (state.world||[]).map(m=>`<div class="chat-line ${m.mine?'mine':''}"><b>${esc(m.name)} · ${m.ai?'AI':m.mine?'You':'Player'}</b> <small>${new Date(m.at).toLocaleTimeString()}</small><p>${esc(m.body)}</p>${m.ai||m.mine?'':`<button class="small-btn" onclick="command('world_mute',{post:${m.id}})">Mute</button> <button class="small-btn" onclick="command('world_report',{post:${m.id}})">Report & mute</button>`}</div>`).join('')||'<p>Start the first conversation.</p>'}
function worldPanel(){return `<section class="panel page-panel"><h2>World chat</h2><p>Public across all regions. Mention @omar or @hadi for an AI reply. Keep personal details private.</p><div id="feed" class="chat-history">${worldLines()}</div><form class="chat-compose" onsubmit="event.preventDefault();postWorld()"><input id="worldText" maxlength="200" placeholder="Message the realm"><button class="primary">Send</button></form><button class="small-btn" onclick="command('world_reset')">Unmute everyone</button></section>`}
async function postWorld(){const message=$('worldText').value.trim();if(message)await command('world_send',{message})}
function board(){
 const f=state.frontier,k=f.stage,day=[10,50,250,1000,5000][f.daily],key=state.zone+'-'+f.route,rank=(f.medals[key]||0)+1,goal=25*rank*rank,area=k%4,path=Math.floor(k/4)%6,need=50*(1+Math.floor(k/24))**2,count=f.journal[area+'-'+path]||0;
 const btn=(a,l,off=false,i=0)=>`<button class="secondary" ${off?'disabled':''} onclick="command('${a}',{choice:${i}})">${l}</button>`;
 return `<section class="panel page-panel"><div class="panel-head"><h2>Frontier campaign</h2><span class="chip">${f.marks} marks</span></div>${k>=120?'Campaign complete':`<b>Stage ${k+1} / 120 · ${regions[area].name}</b><p>${trails[path]} · ${count} / ${need} defeats · Fortress floor ${Math.floor(k/6)}</p>${btn('campaign','Claim '+(k%24===23?'Masterwork':k%6===5?'Unique':'Legendary')+' + 10 marks',count<need||f.floor<Math.floor(k/6))}`}<div class="rowcard"><div><b>Daily hunt · UTC</b><p>${day?f.today+' / '+day:'Complete'}</p></div>${day?btn('daily_reward','+'+5*(1+f.daily)+' marks',f.today<day):''}</div><div class="rowcard"><div><b>${trails[f.route]} · ${rank-1}/10</b><p>${rank<=10?(f.journal[key]||0)+' / '+goal:'Complete'}</p></div>${rank<=10?btn('route_reward','+'+rank*3+' marks',(f.journal[key]||0)<goal):''}</div></section><section class="panel page-panel"><h2>Permanent workshops</h2>${f.works.map((n,i)=>`<div class="rowcard"><div><b>${trades[i]} · ${n}/25</b><p>${['+3% efficiency','+1 XP per defeat','+1 silver per defeat','+1 yield per 5 combined ranks'][Math.floor(i/2)]}</p><small>${20*(n+1)} ${supplies[i]} · ${2+n} marks</small></div>${btn('workshop','Upgrade',n>=25||f.marks<2+n||f.materials[i]<20*(1+n),i)}</div>`).join('')}</section>`
}
function socialPanel(){
 let h='<div class="social-tabs"><button class="secondary '+(socialTab==='adventurers'?'active':'')+'" onclick="switchSocial(\'adventurers\')">Adventurers</button><button class="secondary '+(socialTab==='guild'?'active':'')+'" onclick="switchSocial(\'guild\')">Guild</button></div>';
 h+='<button class="secondary full" onclick="switchSocial(\'world\')">World chat</button>';
 if(socialTab==='world')return h+worldPanel();
 if(socialTab==='adventurers'){
  const npcs=state.ai_players||[],person=npcs.find(p=>p.id===selectedNpc)||npcs[0],party=npcs.filter(p=>p.in_party);
  h+='<div class="panel page-panel"><div class="panel-head"><h2>Your party</h2><span class="chip">'+party.length+'/3 companions</span></div><p class="muted">Companions fight alongside you. Each adds 10% to the hunt efficiency factor, including AFK progression.</p>'+party.map(n=>'<div class="rowcard"><div><b>'+esc(n.name)+' <span class="ai-tag">AI</span></b><p>'+classes[n.class].name+' · Lv. '+n.level+'</p></div><button class="secondary" onclick="command(\'party_remove\',{npc:\''+n.id+'\'},\'Companion left the party\')">Remove</button></div>').join('')+(party.length?'':'<p class="note">Choose an adventurer below to team up.</p>')+'</div>';
  h+='<div class="panel page-panel"><div class="panel-head"><h2>Adventurers</h2><span class="chip">'+npcs.length+' AI</span></div><p class="note muted">Simulated companions with contextual dialogue, stable identities and progression. They are not human players.</p><div class="npc-grid">'+npcs.map(n=>'<button class="npc-card '+(n.id===person?.id?'active':'')+'" onclick="chooseNpc(\''+n.id+'\')"><div class="npc-portrait" style="background-position:0 '+classes[n.class].row*50+'%"></div><b>'+esc(n.name)+' <span class="ai-tag">AI</span></b><small>'+classes[n.class].name+' · Lv. '+n.level+' · '+fmt(n.power||0)+' power</small><small>'+esc(n.personality)+(n.in_party?' · In party':'')+'</small></button>').join('')+'</div></div>';
  if(person){h+=dispatchPanel(person);let history=(state.npc_chat||[]).filter(x=>x.npc===person.id).slice(-8);h+='<div class="panel page-panel"><div class="panel-head"><h2>Talk to '+esc(person.name)+'</h2><span class="ai-tag">AI</span></div><div class="chat-history">'+(history.length?history.map(x=>'<div class="chat-line mine"><b>You</b><p>'+esc(x.message)+'</p></div><div class="chat-line"><b>'+esc(person.name)+' · AI</b><p>'+esc(x.reply)+'</p></div>').join(''):'<div class="chat-line"><b>'+esc(person.name)+' · AI</b><p>Peace be with you. Need help with hunting, equipment or a party?</p></div>')+'</div><div class="chat-compose"><input id="npcMessage" maxlength="200" placeholder="Ask a question"><button class="primary" onclick="sendNpc()">Send</button></div><button class="secondary full" style="margin-top:10px" '+(person.in_party||party.length>=3?'disabled':'')+' onclick="command(\'party_add\',{npc:\''+person.id+'\'},\'Companion joined\')">'+(person.in_party?'Already in party':'Add to party')+'</button></div>'}
  h+='<div class="panel page-panel"><h2>Real players nearby</h2>'+((state.peers||[]).length?state.peers.map(n=>'<div class="rowcard"><b>'+esc(n.name)+'</b><small>'+classes[n.class].name+' · Lv. '+n.level+'</small></div>').join(''):'<p class="muted">No other human players in this region right now.</p>')+'</div>';
 }else{
  let g=state.guild;
  if(!g){h+='<div class="panel page-panel"><h2>Found a guild</h2><p class="muted">Create a shared guild for real players. Earn contribution when hunting.</p><div class="chat-compose"><input id="guildName" maxlength="24" placeholder="Guild name"><button class="primary" onclick="createGuild()">Create</button></div></div><div class="panel page-panel"><h2>Guild directory</h2>'+((state.guilds||[]).length?(state.guilds||[]).map(g=>'<div class="rowcard"><div><b>'+esc(g.name)+'</b><p>'+g.members+'/30 · '+fmt(g.xp)+' contribution</p></div><button class="primary" onclick="command(\'guild_join\',{guild:\''+g.id+'\'},\'Guild joined\')">Join</button></div>').join(''):'<p class="muted">No guilds have been founded yet.</p>')+'</div>'}
  else{h+='<div class="panel page-panel"><div class="panel-head"><h2>'+esc(g.name)+'</h2><span class="chip">Lv. '+g.level+'</span></div><p>'+fmt(g.xp)+' total contribution · Your contribution '+fmt(g.my_contribution)+'</p><div class="contract-progress"><i style="width:'+(g.xp%500/5)+'%"></i></div><div class="rowcard"><div><b>Guild captain</b><p>'+fmt(g.boss_hp)+' / 3,000 HP</p></div><button class="primary" '+(g.boss_hp<=0?'disabled':'')+' onclick="command(\'guild_strike\',{},\'Captain attacked\')">Strike</button></div><div class="contract-progress"><i style="width:'+(g.boss_hp/30)+'%"></i></div><button class="primary full" '+(g.can_claim?'':'disabled')+' onclick="command(\'guild_claim\',{},\'Guild reward claimed\')">Claim captain reward</button></div><div class="panel page-panel"><h2>Guild roster</h2>'+(g.members||[]).map(m=>'<div class="rowcard"><div><b>'+esc(m.name)+'</b><p>'+esc(m.role)+' · '+classes[m.class].name+'</p></div><b>'+fmt(m.contribution)+'</b></div>').join('')+guildCompanions(g)+'<button class="secondary full" onclick="leaveGuild()">Leave guild</button></div><div class="panel page-panel"><h2>Guild chat</h2><p class="note muted">Mention @hadi, @omar or another companion for an AI reply.</p><div class="chat-history">'+(g.chat.length?g.chat.map(m=>'<div class="chat-line"><b>'+esc(m.sender)+(m.ai?' · AI':'')+'</b><p>'+esc(m.body)+'</p></div>').join(''):'<p class="muted">Start the conversation.</p>')+'</div><div class="chat-compose"><input id="guildMessage" maxlength="200" placeholder="Guild message"><button class="primary" onclick="sendGuild()">Send</button></div></div>'}
 }
 return h;
}
function guildCompanions(g){
 const members=g.ai_members||[],available=(state.ai_players||[]).filter(n=>!members.some(m=>m.id===n.id));
 return '<h3 style="margin-top:12px">Guild companions · '+members.length+'/3</h3>'+members.map(n=>'<div class="rowcard"><div><b>'+esc(n.name)+' <span class="ai-tag">AI</span></b><p>'+classes[n.class].name+' · '+fmt(n.contribution)+' AI contribution</p></div></div>').join('')+(g.role==='leader'&&members.length<3?'<div class="forge-grid">'+available.map(n=>'<button class="secondary" onclick="command(\'guild_recruit\',{npc:\''+n.id+'\'},\'Guild companion recruited\')">Invite '+esc(n.name)+'</button>').join('')+'</div>':'');
}
async function sendNpc(){const input=$('npcMessage'),message=input.value.trim();if(!message)return;await command('npc_chat',{npc:selectedNpc,message})}
function sendGuild(){const message=$('guildMessage').value.trim();if(message)command('guild_chat',{message})}
function createGuild(){const name=$('guildName').value.trim();if(name)command('guild_create',{name},'Guild created')}
function leaveGuild(){dialog('<h2>Leave guild?</h2><p>Your contribution will no longer appear in this guild roster.</p><button class="primary full" onclick="closeModal();command(\'guild_leave\',{},\'Guild left\')">Leave guild</button>')}
let forgeSlot='weapon',forgeRarity=2;
function contractPanel(){
  const rank=state.contract_rank||0,target=Math.min(500,25+rank*15),done=Math.max(0,state.kills-(state.contract_base||0));
  return '<div class="panel contract-panel"><div class="panel-head"><h2>Hunt contract</h2><span class="chip">Rank '+(rank+1)+'</span></div><b>Clear the frontier</b><p class="muted">Defeat '+target+' enemies in any region.</p><div class="contract-progress"><i style="width:'+Math.min(100,done/target*100)+'%"></i></div><small>'+Math.min(done,target)+' / '+target+' enemies · '+target*8+' silver · '+(10+rank)+' ore</small><button class="primary full" style="margin-top:12px" '+(done<target?'disabled':'')+' onclick="command(\'contract_claim\',{},\'Contract rewards claimed\')">Claim rewards</button></div>';
}
function forgePanel(){
  const recipe={2:[3,25,150],3:[8,80,600],4:[20,240,2400]}[forgeRarity],available=state.level>=recipe[0]&&state.ore>=recipe[1]&&state.silver>=recipe[2]&&state.bag.length<200;
  return '<div class="panel page-panel"><div class="panel-head"><h2>Blacksmith</h2><span class="chip">'+(state.crafted||0)+' forged</span></div><p class="muted">Select a slot and guaranteed rarity. Each item receives independent physical attributes.</p><div class="forge-grid">'+slots.map(k=>'<button class="secondary '+(k===forgeSlot?'active':'')+'" onclick="selectForgeSlot(\''+k+'\')"><i class="ico '+slotIcons[k]+'"></i> '+k+'</button>').join('')+'</div><div class="filter-row" style="margin:14px 0">'+[2,3,4].map(r=>'<button class="rarity'+r+' '+(r===forgeRarity?'active':'')+'" onclick="selectForgeRarity('+r+')">'+rarities[r]+'</button>').join('')+'</div><p>Requires level '+recipe[0]+' · '+recipe[1]+' ore · '+recipe[2]+' silver</p><button class="primary full" '+(available?'':'disabled')+' style="margin-top:12px" onclick="craftConfirm()">Forge '+rarities[forgeRarity]+' '+forgeSlot+'</button></div>';
}
function selectForgeSlot(k){forgeSlot=k;renderPage()}
function selectForgeRarity(r){forgeRarity=r;renderPage()}
function craftConfirm(){const r={2:[3,25,150],3:[8,80,600],4:[20,240,2400]}[forgeRarity];dialog('<h2>Forge equipment?</h2><p>Craft a '+rarities[forgeRarity]+' '+forgeSlot+' for '+r[1]+' ore and '+r[2]+' silver. Rarity is guaranteed.</p><button class="primary full" onclick="closeModal();command(\'craft\',{slot:forgeSlot,rarity:forgeRarity},\'Equipment crafted\')">Forge item</button>')}
function config(k,v){command('settings',{[k]:v},'Automation updated')}
function showDropRates(){const rates=[45,30,17,6,1.7,.28,.019,.001];dialog('<h2>Normal equipment drop rates</h2><p class="note muted">Chance per eligible equipment drop. Boss and forge rewards use separate guaranteed rarities.</p>'+rarities.map((n,i)=>'<div class="rowcard rarity'+i+'"><b>'+n+'</b><strong>'+rates[i]+'%</strong></div>').join('')+'<small>Anomaly: about 1 in 100,000 normal equipment drops.</small>')}
function setFilter(i){filter=i;renderPage()}
function setList(){const counts={};Object.values(state.gear).forEach(i=>{if(i.set)counts[i.set]=(counts[i.set]||0)+1});return Object.entries(counts).length?Object.entries(counts).map(([n,c])=>'<p class="setline">'+esc(n)+' · '+c+'/6 equipped · '+(c>=6?'+45% efficiency':c>=4?'+24% efficiency':c>=2?'+10% efficiency':'2-piece bonus at 2')+'</p>').join(''):'<small>No set equipment yet. Legendary drops can belong to equipment sets.</small>'}
function travel(zone){command('travel',{zone}).then(()=>navigate('hunt'))}
function enterDungeon(){command('dungeon',{},'Dungeon entered').then(()=>navigate('hunt'))}
function dialog(h){$('dialog').innerHTML='<button class="close" onclick="closeModal()" aria-label="Close">×</button>'+h;$('modal').hidden=false}
function closeModal(){$('modal').hidden=true}
$('modal').onclick=e=>{if(e.target===$('modal'))closeModal()};
function locate(id){return [...Object.values(state.gear),...state.bag].find(i=>i.id===id)}
function inspect(id){let i=locate(id);if(!i)return;let old=state.gear[i.slot];const equipped=old?.id===id;const delta=i.score-(old?.score||0);
dialog('<h2>Equipment details</h2><div class="detail-hero rarity'+i.rarity+'"><i class="ico '+i.icon+'"></i><div><small>'+rarities[i.rarity].toUpperCase()+' · TIER '+i.tier+'</small><h3 class="item-name">'+esc(i.name)+(i.plus?' +'+i.plus:'')+'</h3><p>'+i.slot+' · Lv. '+i.level+'</p><b>'+i.score+' Power '+(!equipped?'('+ (delta>0?'+':'')+delta+')':'')+'</b></div></div><p>'+(i.quality?'Quality '+i.quality+'% · ':'')+'Base rating <b>'+i.base+'</b></p>'+(i.family?'<p>Weapon family: '+esc(i.family)+'</p>':'')+(i.source?'<p>Source: '+esc(i.source)+'</p>':'')+'<div class="affixes"><h3>Rolled attributes</h3>'+i.affixes.map(a=>'<div class="affix"><span>'+esc(a.stat)+(a.grade?' · T'+a.grade:'')+'</span><strong>+'+a.value+' <small>('+a.roll+'% roll)</small></strong></div>').join('')+'</div>'+(i.set?'<p class="setline">Set: '+esc(i.set)+'</p>':'')+(i.unique?'<p class="unique-notice">'+esc(i.unique)+' • contributes to hunt speed</p>':'')+'<div class="gear-actions"><button class="primary" '+(equipped?'disabled':'')+' onclick="itemAction(\'equip\',\''+id+'\')">'+(equipped?'Equipped':'Equip')+'</button><button class="secondary" onclick="itemAction(\'lock\',\''+id+'\')">'+(i.locked?'Unlock':'Lock')+'</button><button class="primary" '+(state.ore<5+i.plus*2||state.silver<30||i.plus>=15?'disabled':'')+' onclick="itemAction(\'enhance\',\''+id+'\')">Enhance +1</button><button class="secondary" '+(equipped||i.locked||i.rarity>=5?'disabled':'')+' onclick="itemAction(\'salvage\',\''+id+'\')">Salvage</button></div><small>Enhancement is guaranteed. Costs '+(5+i.plus*2)+' ore and 30 silver.</small>')}
async function itemAction(a,id){await command(a,{id});if(a==='salvage'||a==='equip')closeModal();else inspect(id)}
function salvageConfirm(){dialog('<h2>Salvage all unwanted gear?</h2><p class="note">Only inferior, unequipped, unlocked items up to '+rarities[state.salvage_rarity]+' will be salvaged. Valuable legendary and unique items are protected.</p><button class="primary full" style="margin-top:15px" onclick="closeModal();command(\'salvage_all\',{},\'Eligible items salvaged\')">Confirm salvage</button>')}
let fieldTimer;function fieldMessage(msg,color){$('fieldToast').textContent=msg;$('fieldToast').style.color=color;clearTimeout(fieldTimer);fieldTimer=setTimeout(()=>$('fieldToast').textContent='',2300)}
setInterval(()=>{if(state&&!document.hidden){command('sync');updateTime()}},4000);

// Isometric visual simulation: time-based movement, animation keyframes, hit reactions and layered weapon art.
const canvas=$('field'),ctx=canvas.getContext('2d'),art={};const asset=k=>(window.FRONTIER_ASSETS||{})[k]||'assets/'+k;
for(const k of ['meadow.webp','actors.webp','elite.webp','enemies.webp','enemy-run.webp','armed.webp','armed-elite.webp','techniques.webp','enemy-new.webp','copperwood.webp','frostpeak.webp','sunstone.webp','ironhold.webp','masterwork.webp']){let a=new Image();a.src=asset(k);art[k]=a}
let W=1,H=1,hero={x:.45,y:.65,dir:1,frame:0,phase:0,attackStart:-1000},monsters=[],effects=[],lastFrame=0,lastHit=0,nextTarget=0,frameStarted=false,animClock=0,attackCount=0,lastSkill=-1;
let renderScale=1.25,slowFrames=0,frameWindow=0,bgCanvas=null,bgImage=null,bgKey='',peerVisuals=new Map(),labelCache=new Map();
function resetWorld(){
 let z=state?.zone||0;
 const coords=[[.18,.34],[.70,.30],[.48,.43],[.83,.50],[.21,.63],[.58,.66],[.78,.70]];
 monsters=coords.map(([x,y],i)=>{let region=regions[z],name=state.dungeon?['Ironhold Guard','Spear Guard','Veteran Raider'][i%3]:region.enemy[i%region.enemy.length],type=state.dungeon?[2,5,2][i%3]:region.types[i%region.types.length];return {x,y,bx:x,by:y,idx:i,name,type,maxHp:[3,3,4,5,3,4][type],hp:[3,3,4,5,3,4][type],death:0,hit:0,dir:1,phase:i*.87,attack:0,windup:0,nextAttack:0}});
 nextTarget=0;hero.x=.44;hero.y=.66;hero.attackStart=-1000;lastHit=0;bgKey='';peerVisuals.clear();effects=[];
}
function resizeCanvas(){
 if(!canvas.clientWidth||!canvas.clientHeight)return;
 // Limit physical pixel fill on very high-DPI phones; the static background is cached separately.
 const d=Math.min(devicePixelRatio||1,renderScale);W=canvas.clientWidth;H=canvas.clientHeight;canvas.width=Math.round(W*d);canvas.height=Math.round(H*d);ctx.setTransform(d,0,0,d,0,0);bgKey='';labelCache.clear();
}
function initCanvas(){resetWorld();resizeCanvas();window.addEventListener('resize',resizeCanvas);if(!frameStarted){frameStarted=true;requestAnimationFrame(loop)}}
function drawCover(img){
 if(!img?.complete||!img.naturalWidth){ctx.fillStyle='#a8c982';ctx.fillRect(0,0,W,H);return}
 const key=[W,H,state.zone,state.dungeon>0].join(':');
 if(key!==bgKey||!bgCanvas||bgImage!==img){
   bgCanvas=document.createElement?document.createElement('canvas'):null;
   if(bgCanvas){bgCanvas.width=Math.ceil(W*renderScale);bgCanvas.height=Math.ceil(H*renderScale);let b=bgCanvas.getContext('2d');b.scale(renderScale,renderScale);const scale=Math.max(W/img.naturalWidth,H/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;b.drawImage(img,(W-w)/2,(H-h)/2,w,h);bgKey=key;bgImage=img}
 }
 if(bgCanvas)ctx.drawImage(bgCanvas,0,0,W,H);else{const scale=Math.max(W/img.naturalWidth,H/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;ctx.drawImage(img,(W-w)/2,(H-h)/2,w,h)}
}
function sprite(img,col,row,columns,rows,x,y,size,flip=1,alpha=1,stretch=1,lean=0){
 if(!img?.complete||!img.naturalWidth)return;
 const sw=img.naturalWidth/columns,sh=img.naturalHeight/rows;ctx.save();ctx.globalAlpha=alpha;ctx.translate(x,y);ctx.rotate(lean);ctx.scale(flip/stretch,stretch);ctx.drawImage(img,col*sw,row*sh,sw,sh,-size/2,-size,size,size);ctx.restore()
}
function shadow(x,y,r){ctx.fillStyle='#203c2c45';ctx.beginPath();ctx.ellipse(x,y,r*.39,r*.105,0,0,Math.PI*2);ctx.fill()}
function label(text,x,y,color='#fffbe7'){
 const font='700 '+Math.max(10,W*.025)+'px system-ui';const key=font+'|'+text+'|'+color;
 let cached=labelCache.get(key);
 if(!cached&&document.createElement){let c=document.createElement('canvas'),g=c.getContext('2d');g.font=font;c.width=Math.ceil(g.measureText(text).width)+10;c.height=24;g.font=font;g.textAlign='center';g.strokeStyle='#20372a';g.lineWidth=3;g.strokeText(text,c.width/2,17);g.fillStyle=color;g.fillText(text,c.width/2,17);cached=c;if(labelCache.size>160)labelCache.clear();labelCache.set(key,c)}
 if(cached)ctx.drawImage(cached,x-cached.width/2,y-17);else{ctx.font=font;ctx.textAlign='center';ctx.strokeStyle='#20372a';ctx.lineWidth=3;ctx.strokeText(text,x,y);ctx.fillStyle=color;ctx.fillText(text,x,y)}
}
function hpBar(x,y,w,frac,color){ctx.fillStyle='#263b2b';ctx.fillRect(x-w/2,y,w,5);ctx.fillStyle=color;ctx.fillRect(x-w/2+1,y+1,Math.max(1,(w-2)*frac),3)}
function drawActor(a,cls,gear,frame,isHero=false,name=''){
 const row=classes[cls]?.row||0;let size=Math.min(115,W*.22);if(!isHero)size*=.85;
 const armor=gear?.chest,helm=gear?.helmet,weapon=gear?.weapon;const elite=(armor?.rarity||0)>=2||(helm?.rarity||0)>=3||(weapon?.rarity||0)>=3||(weapon?.tier||1)>=3;
 const master=(armor?.rarity||0)>=6||(weapon?.rarity||0)>=6;const armed=art[master?'masterwork.webp':elite?'armed-elite.webp':'armed.webp'];const image=armed?.complete&&armed.naturalWidth?armed:art[elite?'elite.webp':'actors.webp'];
 const x=a.x*W,y=a.y*H,progress=clamp((animClock-(a.attackStart||-1000))/330,0,1),attack=frame===3?Math.sin(progress*Math.PI):0;
 const stride=frame===1||frame===2?Math.sin(a.phase||0):0, lift=Math.abs(stride)*3,dir=a.dir||1;const lunge=isHero&&cls==='assassin'&&lastSkill===1?16:cls==='deadeye'?2:7;
 shadow(x,y,size);
 // Each class technique uses its own gripped-weapon pose, with a timed wind-up, strike, and recovery.
 const techniques=art['techniques.webp'], skill=isHero&&frame===3&&lastSkill>=0;
 if(skill&&!master&&techniques?.complete&&techniques.naturalWidth&&progress>.12&&progress<.92){
   const poseRow=row+(elite?3:0),motion=lastSkill===1?1.2:.75;
   sprite(techniques,lastSkill,poseRow,3,6,x+dir*attack*lunge*motion,y-lift-(lastSkill===2?attack*3:0),size,dir,1,1+.018*attack,dir*attack*(cls==='deadeye'?.025:.075));
 }else sprite(image,skill&&progress<=.12?0:frame,row,4,3,x+dir*attack*lunge,y-lift,size,dir,1,1+.025*stride,dir*(stride*.025+attack*.06));
 label((isHero?'◆ ':'')+name,x,y-size-7,isHero?'#fff2a6':'#b9f5ed');if(isHero)hpBar(x,y+4,size*.65,1,'#80d08c')
}
function drawMonster(m,t){
 const dying=m.death>t;if(dying&&t-m.deadAt>500)return;
 const x=m.x*W,y=m.y*H,size=Math.min(91,W*.175),moving=m.moving,attack=Math.max(0,1-(t-m.attack)/420),hit=Math.max(0,(m.hit-t)/260);
 const deathAlpha=dying?Math.max(0,1-(t-m.deadAt)/500):1, stride=moving?Math.sin(m.phase):0;
 shadow(x,y,size);if(m.windup>t){ctx.strokeStyle='#c8823d';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(x,y,size*.39,size*.12,0,0,Math.PI*2);ctx.stroke()}
 const running=art['enemy-run.webp'],hasRun=running?.complete&&running.naturalWidth;
 const frame=moving?Math.floor(m.phase*1.05)%6:0;const recoil=hit*Math.sin(hit*Math.PI)*7;
 if(m.type>=3&&art['enemy-new.webp']?.complete&&art['enemy-new.webp'].naturalWidth){sprite(art['enemy-new.webp'],attack>0?2:frame,m.type-3,6,3,x-m.dir*recoil+m.dir*Math.sin(attack*Math.PI)*8,y-Math.abs(stride)*2,size,-m.dir,deathAlpha,1-.06*hit,dying?.30*m.dir:0)}else if(attack>0||hit>0||dying||!hasRun)sprite(art['enemies.webp'],attack>0||hit>0?2:moving?1:0,Math.min(2,m.type),3,3,x-m.dir*recoil+m.dir*Math.sin(attack*Math.PI)*8,y-Math.abs(stride)*2,size,-m.dir,deathAlpha,1-.06*hit,dying?.30*m.dir:0);
 else sprite(running,frame,m.type,6,3,x,y-Math.abs(stride)*2,size,-m.dir,deathAlpha,1+.023*stride);
 if(!dying){label(m.name,x,y-size-4,'#ffebd7');hpBar(x,y+3,size*.74,Math.max(0,m.hp/m.maxHp),'#d35e50')}
}
function effect(text,color,x,y){effects.push({text,color,x,y,start:performance.now()})}
function impact(kind,x,y,tx,ty,t){effects.push({kind,x,y,tx,ty,start:t});for(let i=0;i<5;i++)effects.push({kind:'dust',x:tx,y:ty,angle:i*1.3,dist:3+i*2,start:t})}
function drawEffect(e,t){
 const age=t-e.start,f=age/1000;if(age<0)return;ctx.save();ctx.globalAlpha=Math.max(0,1-f);
 const x=e.x*W,y=e.y*H,tx=(e.tx||e.x)*W,ty=(e.ty||e.y)*H;
 if(e.kind==='dust'){if(age<400){ctx.fillStyle='#d7bd8c';ctx.beginPath();ctx.arc(x+Math.cos(e.angle)*e.dist*f*3,y+Math.sin(e.angle)*e.dist*f*3,2*(1-f),0,Math.PI*2);ctx.fill()}}
 else if(e.kind==='arrow'||e.kind==='double'||e.kind==='quick'){if(age<440){const p=clamp(age/(e.kind==='quick'?200:330),0,1),dx=tx-x,dy=ty-y;ctx.strokeStyle='#d7c7a2';ctx.lineWidth=2.5;for(let i=0;i<(e.kind==='double'?2:1);i++){let pp=clamp(p-i*.24,0,1);ctx.beginPath();ctx.moveTo(x+dx*Math.max(0,pp-.18),y+dy*Math.max(0,pp-.18)+i*5);ctx.lineTo(x+dx*pp,y+dy*pp+i*5);ctx.stroke()}}}
 else if(e.kind){if(age<370){ctx.lineWidth=e.kind==='bash'?4:3;ctx.strokeStyle=e.kind==='bash'?'#dabe81':'#fff5df';const q=clamp(age/280,0,1);ctx.beginPath();if(e.kind==='bash'){ctx.ellipse(tx,ty,9+25*q,5+9*q,-.2,0,Math.PI*2)}else if(e.kind==='twin'||e.kind==='cross'){ctx.moveTo(tx-18*q,ty-14*q);ctx.lineTo(tx+15*q,ty+12*q);ctx.moveTo(tx-15*q,ty+12*q);ctx.lineTo(tx+18*q,ty-14*q);if(e.kind==='twin'){ctx.moveTo(tx-13*q,ty-5*q);ctx.lineTo(tx+15*q,ty+19*q)}}else if(e.kind==='lunge'){ctx.moveTo(x,y);ctx.lineTo(tx,ty);ctx.lineTo(tx-10,ty+3)}else ctx.ellipse(tx,ty,(e.kind==='sweep'?24:15)+11*q,8+5*q,-.5,Math.PI*.1,Math.PI*(.5+q));ctx.stroke()}}
 else{ctx.font='900 '+Math.max(15,W*.039)+'px system-ui';ctx.textAlign='center';ctx.lineWidth=2.5;ctx.strokeStyle='#3d402d';const yy=y-age*.035;ctx.strokeText(e.text,x,yy);ctx.fillStyle=e.color;ctx.fillText(e.text,x,yy)}
 ctx.restore()
}
function loop(ts){
 requestAnimationFrame(loop);if(!state||page!=='hunt'||!W||!H||document.hidden){lastFrame=ts;return}
 const elapsed=ts-lastFrame,dt=Math.min(.10,elapsed/1000||0);lastFrame=ts;animClock=ts;if(elapsed>0&&elapsed<250){frameWindow++;if(elapsed>28)slowFrames++;if(frameWindow>=90){if(slowFrames>32&&renderScale>1){renderScale=1;resizeCanvas()}frameWindow=0;slowFrames=0}}const backdrop=art[state.dungeon?'ironhold.webp':regions[state.zone].background];drawCover(backdrop?.complete&&backdrop.naturalWidth?backdrop:art['meadow.webp']);
 let target=monsters[nextTarget%monsters.length];if(!target||target.death>ts){let next=monsters.findIndex(m=>m.death<=ts);if(next>=0){nextTarget=next;target=monsters[next]}}
 for(const m of monsters){
   if(m.death&&m.death<=ts){m.death=0;m.hp=m.maxHp;m.x=m.bx;m.y=m.by;m.attack=0;m.windup=0}
   if(m.death>ts)continue;
   const engaged=state.hunting&&m===target,dist=Math.hypot(m.x-hero.x,m.y-hero.y);
   let gx=m.bx+Math.sin(ts/1900+m.idx)*.035,gy=m.by+Math.cos(ts/2300+m.idx)*.025;
   if(engaged&&dist<.24){gx=hero.x+(m.x-hero.x)*.54;gy=hero.y+(m.y-hero.y)*.54;if(dist<.085){gx=m.x;gy=m.y;if(!m.windup&&ts>m.nextAttack){m.windup=ts+(m.type===3?650:m.type===4?240:380);m.nextAttack=ts+(m.type===3?2300:m.type===4?1050:1700)}if(m.windup&&ts>=m.windup){m.attack=ts;m.windup=0;impact('bash',m.x,m.y-.06,hero.x,hero.y-.04,ts)}}}
   const dx=gx-m.x,dy=gy-m.y,d=Math.hypot(dx,dy),speed=engaged?(m.type===3?.07:m.type===4?.14:.10):.035;m.moving=d>.003;
   if(m.moving){let v=Math.min(d,speed*dt);m.x+=dx/d*v;m.y+=dy/d*v;if(Math.abs(dx)>.002)m.dir=dx>=0?1:-1;m.phase+=dt*(engaged?14:9)}
   if(engaged&&dist<.12)m.dir=hero.x>=m.x?1:-1;
 }
 let frame=0;
 if(state.hunting&&target&&target.death<=ts){
  const ranged=state.class==='deadeye',offset=ranged?.15:.069,dx=target.x-hero.x,dy=target.y-hero.y,dist=Math.hypot(dx,dy);hero.dir=dx>=0?1:-1;
  if(dist>offset){const speed=state.class==='assassin'?.29:.23;let v=Math.min(dist-offset,speed*dt);hero.x+=dx/dist*v;hero.y+=dy/dist*v;hero.phase+=dt*17;frame=1+Math.floor(hero.phase/Math.PI)%2}
  const interval=state.class==='assassin'?700:state.class==='deadeye'?970:880;
  if(dist<=offset+.006&&ts-lastHit>interval){
    lastHit=ts;hero.attackStart=ts;target.hit=ts+260;target.hp--;const technique=attackCount++%3;lastSkill=technique;document.querySelectorAll('.skill').forEach((el,i)=>el.classList.toggle('firing',i===technique));
    const kind=state.class==='warrior'?['slash','bash','sweep'][technique]:state.class==='assassin'?['twin','lunge','cross'][technique]:['arrow','double','quick'][technique];
    const critical=technique===1||Math.random()<.18;
    impact(kind,hero.x,hero.y-.09,target.x,target.y-.07,ts);effect((critical?'CRIT ':'')+'−'+Math.max(5,Math.round(score()*(critical?.57:.38))),critical?'#ffcb75':'#fff3d8',target.x,target.y-.13);
    if(target.hp<=0){target.deadAt=ts;target.death=ts+2600;nextTarget=(nextTarget+1)%monsters.length;effect('DEFEATED','#f9e9ae',target.x,target.y-.15)}
  }
  if(ts-hero.attackStart<330)frame=3;
 }
 const actors=monsters.map(m=>({y:m.y,draw:()=>drawMonster(m,ts)}));
 const live=new Set();
 for(const p of state.peers||[]){live.add(p.id);let v=peerVisuals.get(p.id);if(!v){v={x:Number(p.x),y:Number(p.y),phase:0,dir:1};peerVisuals.set(p.id,v)}let dx=Number(p.x)-v.x,dy=Number(p.y)-v.y;v.x+=dx*Math.min(1,dt*5);v.y+=dy*Math.min(1,dt*5);v.dir=dx>=0?1:-1;let moving=Math.hypot(dx,dy)>.006;if(moving)v.phase+=dt*12;actors.push({y:v.y,draw:()=>drawActor(v,p.class,{},moving?1+Math.floor(v.phase/Math.PI)%2:0,false,p.name+' · '+p.level)})}
 for(const [i,npc] of (state.ai_players||[]).entries()){
   if(state.frontier?.orders?.[npc.id]||state.dungeon&&!npc.in_party)continue;
   const id='ai:'+npc.id;live.add(id);let v=peerVisuals.get(id);if(!v){v={x:.2+(i%3)*.27,y:.42+Math.floor(i/3)*.22,phase:0,dir:1,last:0,attackStart:-1000};peerVisuals.set(id,v)}
   let roaming=monsters[(Math.floor(ts/6500+i*1.7)+i)%monsters.length];let gx=npc.in_party?hero.x+Math.cos(i*2.4+ts/1800)*.083:roaming.x+Math.cos(i*1.8)*.10;
   let gy=npc.in_party?hero.y+.07+Math.sin(i*2.4)*.04:roaming.y+.065+Math.sin(i)*.04;
   let dx=gx-v.x,dy=gy-v.y,dist=Math.hypot(dx,dy),moving=dist>.008;
   if(moving){const d=Math.min(dist,dt*(npc.in_party?.19:.065));v.x+=dx/dist*d;v.y+=dy/dist*d;v.dir=dx>=0?1:-1;v.phase+=dt*14}
   if(npc.in_party?state.hunting&&target&&target.death<=ts&&ts-v.last>1600+i*120:roaming&&roaming.death<=ts&&dist<.025&&ts-v.last>2100+i*150){let foe=npc.in_party?target:roaming;v.last=ts;v.attackStart=ts;v.dir=foe.x>v.x?1:-1;impact(npc.class==='deadeye'?'arrow':npc.class==='assassin'?'twin':'slash',v.x,v.y-.09,foe.x,foe.y-.07,ts);}
   const attacking=ts-v.attackStart<330;actors.push({y:v.y,draw:()=>drawActor(v,npc.class,{weapon:{rarity:Math.min(5,Math.floor(npc.level/10)),tier:Math.max(1,Math.floor(npc.level/7))}},attacking?3:moving?1+Math.floor(v.phase/Math.PI)%2:0,false,npc.name+' · AI'+(npc.in_party?' ◆':''))});
 }
 for(const id of peerVisuals.keys())if(!live.has(id))peerVisuals.delete(id);
 actors.push({y:hero.y,draw:()=>drawActor(hero,state.class,state.gear,frame,true,state.name)});actors.sort((a,b)=>a.y-b.y).forEach(a=>a.draw());
 effects=effects.filter(e=>ts-e.start<1000);for(const e of effects)drawEffect(e,ts);
}
init();
