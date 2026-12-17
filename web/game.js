'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x||0).toLocaleString(), clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const classes={warrior:{name:'Warrior',row:0,role:'Vanguard',description:'Sword & shield • Armor and mighty blows',skills:['Heavy slash','Shield bash','Sweeping cut'],signs:['⚔','▣','⛨']},assassin:{name:'Assassin',row:1,role:'Skirmisher',description:'Twin blades • Critical strikes and speed',skills:['Twin cuts','Flank strike','Cross cut'],signs:['⚔','➶','➳']},deadeye:{name:'Deadeye',row:2,role:'Marksman',description:'Longbow • Precision and ranged pressure',skills:['Aimed shot','Double shot','Quick shot'],signs:['➶','➴','⊙']}};
const regions=[{name:'Willowvale Meadows',desc:'Lv. 1–5 · Boars and grey wolves',need:1,enemy:['Wild Boar','Grey Wolf','Wild Boar','Grey Wolf','Boar Scout']},{name:'Copperwood Trail',desc:'Lv. 6–13 · Wolves and raiders',need:6,enemy:['Grey Wolf','Trail Raider','Grey Wolf','Trail Raider','Grey Wolf']},{name:'Ironridge Pass',desc:'Lv. 14–25 · Iron raiders',need:14,enemy:['Iron Raider','Mountain Wolf','Iron Raider','Mountain Wolf','Iron Raider']},{name:'Sunstone Crossing',desc:'Lv. 26+ · Veteran raiders',need:26,enemy:['Veteran Raider','Sand Wolf','Veteran Raider','Sand Wolf','Veteran Raider']}];
const rarities=['Common','Uncommon','Rare','Epic','Legendary','Unique'],rarityColor=['#dfebd8','#8cdf8a','#73b9ff','#cf8dff','#ffbb58','#ffc77a'];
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
if(state.new_loot?.length){let best=[...state.new_loot].sort((a,b)=>b.rarity-a.rarity)[0];if(best.id!==latestID){latestID=best.id;fieldMessage(best.name,rarityColor[best.rarity]);if(best.rarity>=3)toast(rarities[best.rarity]+' loot: '+best.name)}}
if(old.level<state.level)toast('LEVEL '+state.level+' • '+state.points+' training points');
if(msg)toast(msg);render();if(page!=='hunt'&&action!=='sync')renderPage();else if(action==='sync'&&$('modal').hidden&&((page==='gear'&&old.bag.length!==state.bag.length)||(page==='town'&&old.kills!==state.kills)))renderPage();return state;
}catch(e){online=false;$('connectionStatus').textContent='● Reconnecting';$('connectionStatus').classList.add('connect-bad');if(action!=='sync')toast(e.message)}finally{busy=false}}
function render(){if(!state)return;let c=classes[state.class],z=regions[state.zone];$('name').textContent=state.name;$('classLevel').textContent=c.name+' · Level '+state.level;$('avatar').style.backgroundPosition='0 '+c.row*50+'%';$('silver').textContent=fmt(state.silver);$('ore').textContent=fmt(state.ore);let xpMax=state.level<15?32+state.level*19:200+state.level*state.level*3;$('xpFill').style.width=clamp(state.xp/xpMax*100,0,100)+'%';$('zoneBread').textContent=state.dungeon?'INSTANCED DUNGEON':'REGION 0'+(state.zone+1)+' · OPEN WORLD';$('zoneName').textContent=state.dungeon?'Cedarstock Vault':z.name;$('zoneDesc').textContent=state.dungeon?'Private dungeon • Guaranteed epic completion reward':z.desc;$('huntStatus').textContent=state.hunting?'AUTO HUNT ACTIVE':'HUNT PAUSED';$('peersCount').textContent=state.dungeon?'Private instance':(state.peers?.length||0)+' players nearby';$('dungeonLabel').hidden=!state.dungeon;$('dungeonLabel').textContent='Dungeon progress '+Math.max(0,state.dungeon-1)+'/11';$('kills').textContent=fmt(state.kills);$('power').textContent=fmt(score());$('huntToggle').innerHTML=state.hunting?'Ⅱ Pause hunt<small>24h session running</small>':'▶ Start AFK hunt<small>24 hours</small>';$('connectionStatus').textContent=online?'● Realm connected':'● Reconnecting';$('connectionStatus').classList.toggle('connect-bad',!online);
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
function renderPage(){if(!state)return;let h='';if(page==='gear'){const items=state.bag.filter(i=>filter<0||i.rarity===filter).sort((a,b)=>b.rarity-a.rarity||b.score-a.score);let r=classes[state.class].row;h=pageHead('Equipment & satchel','Nine slots, independently rolled attributes, sets and unique gear.')+'<div class="panel page-panel"><div class="panel-head"><h2>Your equipment</h2><span class="chip">'+fmt(score())+' POWER</span></div><div class="paperdoll"><div class="character-preview"><div class="portrait-sprite '+((state.gear.chest?.rarity||0)>=2||(state.gear.weapon?.rarity||0)>=3?'elite-preview':'')+'" style="background-position:0 '+r*50+'%"></div></div>'+slots.map(sl=>state.gear[sl]?tile(state.gear[sl],true):'<div class="slot"><i class="ico '+slotIcons[sl]+'" style="opacity:.35"></i><small>'+sl+'</small><b>Empty</b></div>').join('')+'</div><div class="gear-actions"><button class="primary" onclick="command(\'equip_best\',{},\'Best eligible gear equipped\')">Equip best</button><button class="secondary" onclick="salvageConfirm()">Salvage all</button></div><div class="automation"><label class="toggle">Auto-equip <input type="checkbox" '+(state.auto_equip?'checked':'')+' onchange="config(\'auto_equip\',this.checked)"></label><label class="toggle">Auto-salvage <input type="checkbox" '+(state.auto_salvage?'checked':'')+' onchange="config(\'auto_salvage\',this.checked)"></label></div><label class="muted">Salvage inferior gear up to <select onchange="config(\'salvage_rarity\',Number(this.value))">'+rarities.slice(0,4).map((n,i)=>'<option value="'+i+'" '+(state.salvage_rarity===i?'selected':'')+'>'+n+'</option>').join('')+'</select></label><p class="note muted">Equipped, locked, legendary and unique gear are protected from bulk salvage.</p><div class="section-label">Equipment sets</div>'+setList()+'</div><div class="panel"><div class="panel-head"><h2>Inventory</h2><span class="chip">'+state.bag.length+'/200</span></div><div class="filter-row"><button class="'+(filter===-1?'active':'')+'" onclick="setFilter(-1)">All</button>'+rarities.map((n,i)=>'<button class="rarity'+i+' '+(filter===i?'active':'')+'" onclick="setFilter('+i+')">'+n+'</button>').join('')+'</div><div class="inv-grid">'+items.map(i=>tile(i)).join('')+'</div>'+(!items.length?'<div class="empty">No gear in this category yet.</div>':'')+'</div>'}
if(page==='talents'){h=pageHead('Combat talents','Permanent class, flexible build investments.')+'<div class="panel page-panel"><div class="panel-head"><h2>'+classes[state.class].name+' training</h2><span class="chip">'+state.points+' POINTS</span></div>'+[['attack','Weapon mastery','Increases hunt speed and damage training.'],['guard','Armor discipline','Defensive training reduces recovery time between encounters.'],['focus','Precision training','Precision improves hunt efficiency and loot chance.']].map(([k,n,d])=>'<div class="rowcard"><div><b>'+n+' · Rank '+state.talents[k]+'</b><p>'+d+'</p></div><button class="primary" '+(state.points<1?'disabled':'')+' onclick="command(\'talent\',{stat:\''+k+'\'},\'Training point invested\')">Train</button></div>').join('')+'</div><div class="panel"><h2>Class techniques</h2>'+classes[state.class].skills.map((n,i)=>'<div class="rowcard"><div><b>'+n+'</b><p>'+['Primary physical attack','Secondary physical technique','Defensive movement'][i]+'</p></div><span class="chip">AUTO</span></div>').join('')+'</div>'}
if(page==='map'){h=pageHead('The frontier','Travel between shared regions or enter a private dungeon.')+'<div class="world-map">'+regions.map((z,i)=>'<div class="zone-card"><div><small>REGION 0'+(i+1)+'</small><h2>'+z.name+'</h2><small>'+z.desc+'</small></div><button class="primary" '+(state.level<z.need?'disabled':'')+' onclick="travel('+i+')">'+(state.level<z.need?'Lv. '+z.need:i===state.zone?'Current':'Travel')+'</button></div>').join('')+'</div><div class="panel page-panel"><div class="panel-head"><h2>Cedarstock Vault</h2><span class="chip">SOLO INSTANCE</span></div><p>Clear 11 foes to earn an epic item and silver. Available at level 5.</p><button class="primary full" style="margin-top:10px" '+(state.level<5||state.dungeon?'disabled':'')+' onclick="enterDungeon()">'+(state.dungeon?'Dungeon in progress':state.level<5?'Unlock at Lv. 5':'Enter dungeon')+'</button></div><div class="panel">'+bossPanel()+'</div>'}
if(page==='town'){h=pageHead('Frontier camp','Complete hunt contracts and craft practical equipment.')+contractPanel()+forgePanel()}
if(page==='settings'){h=pageHead('Realm settings','Account and connection information.')+'<div class="panel page-panel"><div class="panel-head"><h2>Guest account</h2><span class="chip">'+(online?'CONNECTED':'OFFLINE')+'</span></div><p><b>'+esc(state.name)+'</b> · '+classes[state.class].name+' · Lv. '+state.level+'</p><p class="note muted">Class selection is permanent. Your guest character is server-owned and tied to your current installation. Google account linking is planned; uninstalling or clearing storage may remove your access to this character.</p></div><div class="panel"><h2>Game design</h2><p class="note muted">No music, amulets, charms, paid loot boxes or supernatural abilities. Physical combat, stylized modest male characters. AFK hunts last up to 24 hours and continue on the server while closed.</p><p class="note muted">Nearby adventurers and the world boss use the online realm. Other normal enemies are personal encounters in shared regions.</p></div>'}
$('page').innerHTML=h}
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
function setFilter(i){filter=i;renderPage()}
function setList(){const counts={};Object.values(state.gear).forEach(i=>{if(i.set)counts[i.set]=(counts[i.set]||0)+1});return Object.entries(counts).length?Object.entries(counts).map(([n,c])=>'<p class="setline">'+esc(n)+' · '+c+'/4 equipped · '+(c>=4?'+24% efficiency':c>=2?'+10% efficiency':'2-piece bonus at 2')+'</p>').join(''):'<small>No set equipment yet. Legendary drops can belong to equipment sets.</small>'}
function travel(zone){command('travel',{zone}).then(()=>navigate('hunt'))}
function enterDungeon(){command('dungeon',{},'Dungeon entered').then(()=>navigate('hunt'))}
function dialog(h){$('dialog').innerHTML='<button class="close" onclick="closeModal()" aria-label="Close">×</button>'+h;$('modal').hidden=false}
function closeModal(){$('modal').hidden=true}
$('modal').onclick=e=>{if(e.target===$('modal'))closeModal()};
function locate(id){return [...Object.values(state.gear),...state.bag].find(i=>i.id===id)}
function inspect(id){let i=locate(id);if(!i)return;let old=state.gear[i.slot];const equipped=old?.id===id;const delta=i.score-(old?.score||0);
dialog('<h2>Equipment details</h2><div class="detail-hero rarity'+i.rarity+'"><i class="ico '+i.icon+'"></i><div><small>'+rarities[i.rarity].toUpperCase()+' · TIER '+i.tier+'</small><h3 class="item-name">'+esc(i.name)+(i.plus?' +'+i.plus:'')+'</h3><p>'+i.slot+' · Lv. '+i.level+'</p><b>'+i.score+' Power '+(!equipped?'('+ (delta>0?'+':'')+delta+')':'')+'</b></div></div><p>Base rating <b>'+i.base+'</b></p><div class="affixes"><h3>Rolled attributes</h3>'+i.affixes.map(a=>'<div class="affix"><span>'+esc(a.stat)+'</span><strong>+'+a.value+' <small>('+a.roll+'% roll)</small></strong></div>').join('')+'</div>'+(i.set?'<p class="setline">Set: '+esc(i.set)+'</p>':'')+(i.unique?'<p class="unique-notice">'+esc(i.unique)+' • contributes to hunt speed</p>':'')+'<div class="gear-actions"><button class="primary" '+(equipped?'disabled':'')+' onclick="itemAction(\'equip\',\''+id+'\')">'+(equipped?'Equipped':'Equip')+'</button><button class="secondary" onclick="itemAction(\'lock\',\''+id+'\')">'+(i.locked?'Unlock':'Lock')+'</button><button class="primary" '+(state.ore<5+i.plus*2||state.silver<30||i.plus>=15?'disabled':'')+' onclick="itemAction(\'enhance\',\''+id+'\')">Enhance +1</button><button class="secondary" '+(equipped||i.locked||i.rarity>=5?'disabled':'')+' onclick="itemAction(\'salvage\',\''+id+'\')">Salvage</button></div><small>Enhancement is guaranteed. Costs '+(5+i.plus*2)+' ore and 30 silver.</small>')}
async function itemAction(a,id){await command(a,{id});if(a==='salvage'||a==='equip')closeModal();else inspect(id)}
function salvageConfirm(){dialog('<h2>Salvage all unwanted gear?</h2><p class="note">Only inferior, unequipped, unlocked items up to '+rarities[state.salvage_rarity]+' will be salvaged. Valuable legendary and unique items are protected.</p><button class="primary full" style="margin-top:15px" onclick="closeModal();command(\'salvage_all\',{},\'Eligible items salvaged\')">Confirm salvage</button>')}
let fieldTimer;function fieldMessage(msg,color){$('fieldToast').textContent=msg;$('fieldToast').style.color=color;clearTimeout(fieldTimer);fieldTimer=setTimeout(()=>$('fieldToast').textContent='',2300)}
setInterval(()=>{if(state&&!document.hidden){command('sync');updateTime()}},4000);

// Isometric visual simulation: time-based movement, animation keyframes, hit reactions and layered weapon art.
const canvas=$('field'),ctx=canvas.getContext('2d'),art={};const asset=k=>(window.FRONTIER_ASSETS||{})[k]||'assets/'+k;
for(const k of ['meadow.webp','actors.webp','elite.webp','enemies.webp','enemy-run.webp','armed.webp','armed-elite.webp','techniques.webp']){let a=new Image();a.src=asset(k);art[k]=a}
let W=1,H=1,hero={x:.45,y:.65,dir:1,frame:0,phase:0,attackStart:-1000},monsters=[],effects=[],lastFrame=0,lastHit=0,nextTarget=0,frameStarted=false,animClock=0,attackCount=0,lastSkill=-1;
let renderScale=1.25,slowFrames=0,frameWindow=0,bgCanvas=null,bgKey='',peerVisuals=new Map(),labelCache=new Map();
function resetWorld(){
 let z=state?.zone||0;
 const coords=[[.18,.34],[.70,.30],[.48,.43],[.83,.50],[.21,.63],[.58,.66],[.78,.70]];
 monsters=coords.map(([x,y],i)=>{let name=regions[z].enemy[i%regions[z].enemy.length];return {x,y,bx:x,by:y,idx:i,name,type:name.includes('Boar')?0:name.includes('Wolf')?1:2,hp:3,death:0,hit:0,dir:1,phase:i*.87,attack:0,windup:0,nextAttack:0}});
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
 if(key!==bgKey||!bgCanvas){
   bgCanvas=document.createElement?document.createElement('canvas'):null;
   if(bgCanvas){bgCanvas.width=Math.ceil(W*renderScale);bgCanvas.height=Math.ceil(H*renderScale);let b=bgCanvas.getContext('2d');b.scale(renderScale,renderScale);const scale=Math.max(W/img.naturalWidth,H/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;b.drawImage(img,(W-w)/2,(H-h)/2,w,h);if(state.zone>0||state.dungeon){b.fillStyle=state.dungeon?'#24362b42':state.zone===1?'#c6a44717':state.zone===2?'#2e45582b':'#d7ae6133';b.fillRect(0,0,W,H)}bgKey=key}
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
 const armed=art[elite?'armed-elite.webp':'armed.webp'];const image=armed?.complete&&armed.naturalWidth?armed:art[elite?'elite.webp':'actors.webp'];
 const x=a.x*W,y=a.y*H,progress=clamp((animClock-(a.attackStart||-1000))/330,0,1),attack=frame===3?Math.sin(progress*Math.PI):0;
 const stride=frame===1||frame===2?Math.sin(a.phase||0):0, lift=Math.abs(stride)*3,dir=a.dir||1;const lunge=isHero&&cls==='assassin'&&lastSkill===1?16:cls==='deadeye'?2:7;
 shadow(x,y,size);
 // Each class technique uses its own gripped-weapon pose, with a timed wind-up, strike, and recovery.
 const techniques=art['techniques.webp'], skill=isHero&&frame===3&&lastSkill>=0;
 if(skill&&techniques?.complete&&techniques.naturalWidth&&progress>.12&&progress<.92){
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
 if(attack>0||hit>0||dying||!hasRun)sprite(art['enemies.webp'],attack>0||hit>0?2:moving?1:0,m.type,3,3,x-m.dir*recoil+m.dir*Math.sin(attack*Math.PI)*8,y-Math.abs(stride)*2,size,-m.dir,deathAlpha,1-.06*hit,dying?.30*m.dir:0);
 else sprite(running,frame,m.type,6,3,x,y-Math.abs(stride)*2,size,-m.dir,deathAlpha,1+.023*stride);
 if(!dying){label(m.name,x,y-size-4,'#ffebd7');hpBar(x,y+3,size*.74,Math.max(0,m.hp/3),'#d35e50')}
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
 const elapsed=ts-lastFrame,dt=Math.min(.10,elapsed/1000||0);lastFrame=ts;animClock=ts;if(elapsed>0&&elapsed<250){frameWindow++;if(elapsed>28)slowFrames++;if(frameWindow>=90){if(slowFrames>32&&renderScale>1){renderScale=1;resizeCanvas()}frameWindow=0;slowFrames=0}}drawCover(art['meadow.webp']);
 let target=monsters[nextTarget%monsters.length];if(!target||target.death>ts){let next=monsters.findIndex(m=>m.death<=ts);if(next>=0){nextTarget=next;target=monsters[next]}}
 for(const m of monsters){
   if(m.death&&m.death<=ts){m.death=0;m.hp=3;m.x=m.bx;m.y=m.by;m.attack=0;m.windup=0}
   if(m.death>ts)continue;
   const engaged=state.hunting&&m===target,dist=Math.hypot(m.x-hero.x,m.y-hero.y);
   let gx=m.bx+Math.sin(ts/1900+m.idx)*.035,gy=m.by+Math.cos(ts/2300+m.idx)*.025;
   if(engaged&&dist<.24){gx=hero.x+(m.x-hero.x)*.54;gy=hero.y+(m.y-hero.y)*.54;if(dist<.085){gx=m.x;gy=m.y;if(!m.windup&&ts>m.nextAttack){m.windup=ts+380;m.nextAttack=ts+1700}if(m.windup&&ts>=m.windup){m.attack=ts;m.windup=0;impact('bash',m.x,m.y-.06,hero.x,hero.y-.04,ts)}}}
   const dx=gx-m.x,dy=gy-m.y,d=Math.hypot(dx,dy),speed=engaged?.10:.035;m.moving=d>.003;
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
 for(const id of peerVisuals.keys())if(!live.has(id))peerVisuals.delete(id);
 actors.push({y:hero.y,draw:()=>drawActor(hero,state.class,state.gear,frame,true,state.name)});actors.sort((a,b)=>a.y-b.y).forEach(a=>a.draw());
 effects=effects.filter(e=>ts-e.start<1000);for(const e of effects)drawEffect(e,ts);
}
init();
