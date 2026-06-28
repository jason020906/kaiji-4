const $ = (id) => document.getElementById(id);
const IMG = { emperor:'images/emperor.png', citizen:'images/citizen.png', slave:'images/slave.png' };
const LABEL = { emperor:'Empereur', citizen:'Citoyen', slave:'Esclave' };

let pc, channel, isHost=false, myId='guest';
let state = null;
let selected = null;

function setStatus(t){ $('status').textContent = t; }
function showGame(){ $('connect').classList.add('hidden'); $('game').classList.remove('hidden'); }
function send(msg){ if(channel && channel.readyState==='open') channel.send(JSON.stringify(msg)); }
function pack(obj){ return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); }
function unpack(str){ return JSON.parse(decodeURIComponent(escape(atob(str.trim())))); }

function makePC(){
  pc = new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]});
  pc.oniceconnectionstatechange = () => setStatus('Connexion : ' + pc.iceConnectionState);
  return pc;
}
async function waitIce(){
  if(pc.iceGatheringState === 'complete') return;
  await new Promise(resolve => {
    pc.onicegatheringstatechange = () => { if(pc.iceGatheringState === 'complete') resolve(); };
    setTimeout(resolve, 2500);
  });
}
function setupChannel(ch){
  channel = ch;
  channel.onopen = () => {
    setStatus('Connecté. La partie peut commencer.');
    showGame();
    if(isHost){ initGame(); broadcast(); }
  };
  channel.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if(msg.type==='state'){ state = msg.state; selected = null; render(); }
    if(msg.type==='pick' && isHost){ handleGuestPick(msg.cardIndex); }
    if(msg.type==='newRound' && isHost){ newRound(); broadcast(); }
  };
}

$('hostBtn').onclick = async () => {
  isHost = true; myId = 'host';
  makePC();
  setupChannel(pc.createDataChannel('ecard'));
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitIce();
  $('offerBox').value = pack(pc.localDescription);
  setStatus('Code créé. Envoie-le au joueur 2.');
};
$('joinBtn').onclick = async () => {
  isHost = false; myId = 'guest';
  makePC();
  pc.ondatachannel = (e) => setupChannel(e.channel);
  await pc.setRemoteDescription(unpack($('offerInput').value));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitIce();
  $('answerBox').value = pack(pc.localDescription);
  setStatus('Réponse créée. Renvoie-la au joueur 1.');
};
$('acceptAnswerBtn').onclick = async () => {
  await pc.setRemoteDescription(unpack($('answerInput').value));
  setStatus('Réponse validée. Connexion en cours...');
};
$('copyOffer').onclick = () => navigator.clipboard.writeText($('offerBox').value);
$('copyAnswer').onclick = () => navigator.clipboard.writeText($('answerBox').value);
$('newRoundBtn').onclick = () => { if(isHost){ newRound(); broadcast(); } else send({type:'newRound'}); };

function initGame(){
  state = { round:1, score:{host:0, guest:0}, sides:{host:'emperor', guest:'slave'}, hands:{}, picked:{host:null, guest:null}, used:{host:[], guest:[]}, phase:'pick', result:'Choisis une carte', detail:'Joueur 1 est Empereur. Joueur 2 est Esclave.' };
  deal();
}
function deal(){
  state.hands.host = state.sides.host==='emperor' ? ['emperor','citizen','citizen','citizen','citizen'] : ['slave','citizen','citizen','citizen','citizen'];
  state.hands.guest = state.sides.guest==='emperor' ? ['emperor','citizen','citizen','citizen','citizen'] : ['slave','citizen','citizen','citizen','citizen'];
  state.picked={host:null, guest:null}; state.used={host:[], guest:[]}; state.phase='pick';
}
function newRound(){
  if(!state) initGame();
  state.round++;
  const oldHost = state.sides.host;
  state.sides.host = state.sides.guest;
  state.sides.guest = oldHost;
  state.result='Nouvelle manche';
  state.detail='Les rôles sont inversés.';
  deal();
}
function broadcast(){ render(); send({type:'state', state}); }
function pick(index){
  if(!state || state.phase!=='pick') return;
  if(state.used[myId].includes(index) || state.picked[myId]!==null) return;
  selected=index;
  if(isHost){ state.picked.host=index; resolveIfReady(); broadcast(); }
  else { send({type:'pick', cardIndex:index}); state.picked.guest=index; render(); }
}
function handleGuestPick(index){ state.picked.guest=index; resolveIfReady(); broadcast(); }
function resolveIfReady(){
  if(state.picked.host===null || state.picked.guest===null) return;
  const hc=state.hands.host[state.picked.host];
  const gc=state.hands.guest[state.picked.guest];
  state.used.host.push(state.picked.host); state.used.guest.push(state.picked.guest);
  const win = winner(hc,gc);
  if(win==='tie'){
    state.result='Égalité'; state.detail='Citoyen contre Citoyen. On continue.';
    state.picked={host:null, guest:null};
    if(state.used.host.length>=5){ state.result='Manche nulle'; state.detail='Toutes les cartes ont été jouées.'; state.phase='over'; }
  } else {
    state.score[win]++;
    state.phase='over';
    state.result = (win==='host'?'Joueur 1':'Joueur 2') + ' gagne la manche';
    state.detail = LABEL[hc] + ' contre ' + LABEL[gc] + '.';
  }
}
function winner(a,b){
  if(a===b) return 'tie';
  if(a==='emperor' && b==='citizen') return 'host';
  if(a==='citizen' && b==='emperor') return 'guest';
  if(a==='citizen' && b==='slave') return 'host';
  if(a==='slave' && b==='citizen') return 'guest';
  if(a==='slave' && b==='emperor') return 'host';
  if(a==='emperor' && b==='slave') return 'guest';
  return 'tie';
}
function cardEl(type, cls=''){
  const d=document.createElement('div'); d.className='card '+cls;
  const img=document.createElement('img'); img.src=IMG[type]; img.alt=LABEL[type];
  d.appendChild(img); return d;
}
function render(){
  if(!state) return;
  $('roleTitle').textContent = (myId==='host'?'Joueur 1':'Joueur 2') + ' - rôle : ' + (state.sides[myId]==='emperor'?'Empereur':'Esclave');
  $('roundInfo').textContent = 'Manche ' + state.round;
  $('scoreHost').textContent = state.score.host; $('scoreGuest').textContent = state.score.guest;
  $('resultText').textContent = state.result; $('detailText').textContent = state.detail;
  const opp = myId==='host'?'guest':'host';
  $('myPlayed').replaceChildren(); $('oppPlayed').replaceChildren();
  $('myPlayed').className='card back'; $('oppPlayed').className='card back';
  const myPick=state.picked[myId], oppPick=state.picked[opp];
  if(myPick!==null){ const el=cardEl(state.hands[myId][myPick]); $('myPlayed').replaceWith(Object.assign(el,{id:'myPlayed'})); }
  if(state.phase==='over' && oppPick!==null){ const el=cardEl(state.hands[opp][oppPick]); $('oppPlayed').replaceWith(Object.assign(el,{id:'oppPlayed'})); }
  else if(oppPick!==null){ $('oppPlayed').textContent='✓'; }
  else { $('oppPlayed').textContent='?'; }
  const hand=$('hand'); hand.innerHTML='';
  state.hands[myId].forEach((c,i)=>{
    const el=cardEl(c,'selectable');
    if(state.used[myId].includes(i) || state.picked[myId]!==null || state.phase!=='pick') el.classList.add('used');
    el.onclick=()=>pick(i); hand.appendChild(el);
  });
}
