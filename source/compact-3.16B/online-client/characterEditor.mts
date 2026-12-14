import type {CharacterAnswer,CharacterEditRequest,CharacterRequest,CharacterSheetView} from '../src/app/online/characters/characterWire';
import {randomId} from '../src/app/online/ids';
type Scope={tokenId:string;sceneId:string};
export type EditorSend=(request:CharacterRequest|CharacterEditRequest)=>boolean;
const labels:Record<string,string>={hp:'Punti ferita',temp:'PF temporanei',tempHp:'PF temporanei',secondWind:'Recuperare Energie',actionSurge:'Azione Impetuosa',frostHowl:'Urlo del gelo',frostStrike:'Colpo del gelo',giantsMight:'Potere del gigante'};
function label(key:string):string{return labels[key]??(/^slot[1-9]$/.test(key)?'Slot livello '+key.slice(4):key);}
const statuses:Record<string,string>={ready:'Valori della scheda',synced:'Salvataggio confermato da Atlas',pending:'Salvataggio in attesa. Contattare il Master.',conflict:'Conflitto. Ricaricare e verificare con il Master.',denied:'Accesso revocato o non consentito.',invalid:'Valore non valido.',unavailable:'Scheda non disponibile.'};
/** No optimistic updates, no automatic retries. Requests are scoped to one scene, token, connection and request ID. */
export class CharacterEditor{
 readonly root:HTMLElement;
 private scope:Scope|null=null;
 private view:CharacterSheetView|null=null;
 private pending:string|null=null;
 private timer:number|null=null;
 private refreshTimer:number|null=null;
 private autoPending=false;
 private status='';
 private blocked=false;
 constructor(private readonly doc:Document,private readonly send:EditorSend,private readonly compact=false){
  this.root=doc.createElement('section');this.root.className='gdr-character-editor';this.root.hidden=true;
 }
 context(scope:Scope|null):void{
  if(this.scope?.sceneId===scope?.sceneId&&this.scope?.tokenId===scope?.tokenId)return;
  this.cancel();this.stopRefresh();this.scope=scope;this.view=null;this.status='';this.blocked=false;this.render();if(scope&&this.compact)this.request();if(scope)this.refreshTimer=this.doc.defaultView?.setInterval(()=>{if(this.scope&&!this.pending&&!this.blocked)this.request(undefined,true);},2500)??null;
 }
 dispose():void{this.context(null);this.cancel();this.stopRefresh();}
 private stopRefresh():void{if(this.refreshTimer!==null)this.doc.defaultView?.clearInterval(this.refreshTimer);this.refreshTimer=null;}
 private cancel():void{if(this.timer!==null)this.doc.defaultView?.clearTimeout(this.timer);this.timer=null;this.pending=null;this.autoPending=false;}
 receive(answer:CharacterAnswer):void{
  if(!this.scope||answer.sceneId!==this.scope.sceneId||answer.tokenId!==this.scope.tokenId||answer.requestId!==this.pending)return;
  const automatic=this.autoPending;this.cancel();
  if(automatic&&answer.status==='ready'&&answer.view&&this.view){
   const old=this.view,next=answer.view;
   if(next.revision<old.revision){this.view=null;this.blocked=true;this.status='Revisione non coerente. Verificare con il Master.';this.render();return;}
   if(JSON.stringify(old)===JSON.stringify(next))return;
   const policy=(v:CharacterSheetView)=>JSON.stringify(v.counters.map(c=>[c.key,c.max,c.editable]));
   const dirty=[...this.root.querySelectorAll<HTMLInputElement>('input[data-counter]')].some(i=>!i.disabled&&i.value!==String(old.counters.find(c=>c.key===i.dataset.counter)?.current));
   if(dirty&&policy(old)===policy(next)){
    // Keep an unsaved draft visible, but do not allow it to overwrite a new revision.
    this.blocked=true;this.status='Risorse aggiornate dal Master. Bozza conservata: aggiorna le risorse prima di salvare.';
    const status=this.root.querySelector('[role=status]');if(status)status.textContent=this.status;
    for(const input of this.root.querySelectorAll<HTMLInputElement>('input'))input.readOnly=true;
    for(const button of this.root.querySelectorAll<HTMLButtonElement>('.gdr-character-row button'))button.disabled=true;
    return;
   }
  }
  this.status=statuses[answer.status]??'Risposta non valida';
  this.view=answer.view;this.blocked=answer.status==='pending'||answer.status==='conflict'||answer.status==='denied'||(!automatic&&answer.status==='unavailable');
  this.render();
 }
 private request(edit?:{revision:number;key:string;current:number},automatic=false):void{
  if(!this.scope)return;
  if(this.pending){if(!automatic&&this.autoPending){const status=this.root.querySelector('[role=status]');if(status)status.textContent='Aggiornamento in corso; riprova tra poco.';}return;}
  const requestId='r'+randomId();
  this.pending=requestId;this.autoPending=automatic;if(!automatic){this.status=edit?'Salvataggio in corso...':'Lettura in corso...';this.render();}
  let sent=false;try{sent=this.send({...this.scope,requestId,...edit});}catch{/* disconnected */}
  if(!sent){this.cancel();this.view=null;this.status='Non connesso';this.render();return;}
  if(this.pending!==requestId)return;
  this.timer=this.doc.defaultView?.setTimeout(()=>{
   if(this.pending!==requestId)return;this.cancel();this.view=null;this.blocked=true;this.status='Risposta non ricevuta. Ricaricare; non ripetere automaticamente una modifica.';this.render();
  },8000)??null;
 }
 private element<K extends keyof HTMLElementTagNameMap>(tag:K,text?:string):HTMLElementTagNameMap[K]{
  const e=this.doc.createElement(tag);if(text!==undefined)e.textContent=text;return e;
 }
 private render():void{
  this.root.replaceChildren();this.root.hidden=!this.scope;if(!this.scope)return;
  const title=this.element('h3','Risorse personaggio');title.className='sheet-name';
  const refresh=this.element('button','Aggiorna risorse');refresh.type='button';refresh.disabled=this.pending!==null;refresh.onclick=()=>this.request();
  const status=this.element('p',this.status||'Carica i valori della scheda condivisa dal Master.');status.setAttribute('role','status');
  this.root.append(title,refresh,status);
  if(!this.view)return;
  const revision=this.view.revision;
  for(const counter of this.view.counters){
   const row=this.element('div');row.className='gdr-character-row';
   const name=this.element('label',label(counter.key));const input=this.element('input');
   input.type='number';input.inputMode='numeric';input.min='0';input.max=String(counter.max);input.step='1';input.value=String(counter.current);
   input.dataset.counter=counter.key;input.setAttribute('aria-label',label(counter.key));input.disabled=this.pending!==null||!counter.editable||this.blocked;
      if(this.compact){
    const value=this.element('span');value.className='gdr-counter-value';
    value.append(input,this.doc.createTextNode(' / '+counter.max));
    name.append(value);row.append(name);
    if(!counter.editable){const badge=this.element('span','Sola lettura');badge.className='gdr-readonly-badge';row.append(badge);}
   }else{name.append(input,this.doc.createTextNode(' / '+counter.max));row.append(name);}
   if(counter.editable){
    const save=this.element('button','Salva');save.type='button';save.disabled=input.disabled;
    save.onclick=()=>{
     const current=input.valueAsNumber;
     if(!Number.isSafeInteger(current)||current<0||current>counter.max){status.textContent='Valore non valido';return;}
     this.request({revision,key:counter.key,current});
    };
    if(this.compact){
     const step=(delta:number)=>{
      const b=this.element('button',delta<0?'−':'+');b.type='button';b.className='gdr-counter-step';
      b.setAttribute('aria-label',(delta<0?'Riduci ':'Aumenta ')+label(counter.key));b.disabled=input.disabled;
      b.onclick=()=>{if(input.disabled||input.readOnly)return;const value=input.valueAsNumber;if(Number.isSafeInteger(value))input.value=String(Math.max(0,Math.min(counter.max,value+delta)));};
      return b;
     };
     row.append(step(-1),step(1));save.className='gdr-counter-save';
    }
    row.append(save);
   }
   this.root.append(row);
  }
 }
}
