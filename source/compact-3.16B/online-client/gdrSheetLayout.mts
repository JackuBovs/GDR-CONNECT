
import {sanitizeCardHtml} from './cardView.mts';
import {type TokenSheet,type SheetRollRef,textParts,rollableName} from '../packages/atlas-host/src/sheets/sheets';
import type {RollMaker,RollBinder} from './sheetView.mts';
import {sheetContent,mayHaveAdvantage} from './sheetView.mts';
import cardCss from './gdr-card.css?url&no-inline';

type Group='summary'|'combat'|'spells'|'skills'|'inventory'|'detail';
const groups:ReadonlyArray<[Group,string]>= [['summary','Riepilogo'],['combat','Combattimento'],['spells','Incantesimi'],['skills','Abilità'],['inventory','Inventario'],['detail','Scheda completa']];
const sectionGroup=(title:string):Group=>{
 const t=title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 if(/spell|incantesim|magia|spellcast/.test(t))return 'spells';
 if(/action|attac|azion|reazion|combat|iniziativ/.test(t))return 'combat';
 if(/skill|abilit|saving throw|salvezz/.test(t))return 'skills';
 if(/inventor|equipaggi|equipment|oggett|possess/.test(t))return 'inventory';
 return 'summary';
};
/** Browser-only presentation; the wire references and the editor remain owned by SheetView. */
export function organizedSheet(entry:TokenSheet,doc:Document,roll:RollMaker,bind:RollBinder,editor:HTMLElement|null,current:string,change:(group:string)=>void):HTMLElement{
 const el=<K extends keyof HTMLElementTagNameMap>(tag:K,cls:string,text?:string):HTMLElementTagNameMap[K]=>{
  const e=doc.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e;
 };
 const root=el('div','gdr-sheet');
 const header=el('header','gdr-sheet-hero');
 const name=entry.name??entry.sheet?.name??'Personaggio';
 header.append(el('div','gdr-sheet-emblem',Array.from(name.trim()).slice(0,2).join('').toUpperCase()||'PG'));
 const title=el('div','gdr-sheet-title');title.append(el('span','gdr-sheet-kicker','PERSONAGGIO'),el('h3','sheet-name',name));
 if(entry.sheet?.subtitle)title.append(el('p','sheet-subtitle',entry.sheet.subtitle));
 header.append(title);root.append(header);
 const panels=new Map<Group,HTMLElement>();
 for(const [key] of groups){const p=el('section','gdr-sheet-group');p.dataset.sheetGroup=key;panels.set(key,p);}
 const summary=panels.get('summary')!;
 const basics=el('div','gdr-sheet-metrics');
 const metric=(label:string,value:string|null|undefined)=>{if(!value)return;const m=el('div','gdr-sheet-metric');m.append(el('span','gdr-sheet-metric-label',label),el('strong','gdr-sheet-metric-value',value));basics.append(m);};
 const hp=entry.resources.find(r=>/^(hp|hit points|punti ferita|pf)$/i.test(r.name.trim()));
 metric(hp?'PF attuali / max':'PF da scheda',hp?hp.current+' / '+hp.max:entry.sheet?.hp);
 metric('Classe armatura',entry.sheet?.ac);metric('Velocità',entry.sheet?.speed);
 if(basics.childElementCount)summary.append(basics);

 const {card,...structured}=entry;
 const withoutSections:TokenSheet={...structured,sheet:entry.sheet?{...entry.sheet,sections:[]}:null};
 const rendered=sheetContent(withoutSections,doc,roll);
 for(const node of rendered){
  if(node.matches('.sheet-name,.sheet-subtitle,.sheet-empty'))continue;
  if(node.matches('.sheet-line')){
   const label=node.querySelector('.sheet-label')?.textContent?.trim()??'';
   if(['Armor class','Hit points','Speed'].includes(label))continue;
  }
  if(node.matches('.sheet-bonuses')){panels.get('skills')!.append(node);continue;}
  summary.append(node);
 }
 if(editor&&entry.gdrCharacter)summary.prepend(editor);
 else if(editor){const note=el('p','gdr-sheet-readonly','Sola lettura: risorse non abilitate dal Master per questo token.');summary.prepend(note);}
 // The structured model is already access-filtered by the host. Traverse each section in order,
 // including unnamed sections, and preserve the original section/item/roll indexes.
 const normalized=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 const metricLabels=new Map<string,string>([
  ['hp','PF da scheda'],['hit points','PF da scheda'],['punti ferita','PF da scheda'],['pf','PF da scheda'],
  ['ac','Classe armatura'],['armor class','Classe armatura'],['classe armatura','Classe armatura'],['ca','Classe armatura'],
  ['speed','Velocità'],['velocita','Velocità'],['movement','Velocità'],
 ]);
 const metricKeys=new Set(Array.from(basics.querySelectorAll('.gdr-sheet-metric-label'),n=>n.textContent));
 const sections=entry.sheet?.sections??[];
 sections.forEach((source,sectionIndex)=>{
  const bucket=sectionGroup(source.title);
  const blocks=new Map<Group,HTMLElement>();
  const append=(key:Group,node:HTMLElement)=>{
   let block=blocks.get(key);
   if(!block){block=el('section','gdr-sheet-block');if(source.title)block.append(el('h4','sheet-section',source.title));panels.get(key)!.append(block);blocks.set(key,block);}
   block.append(node);
  };
  source.items.forEach((item,itemIndex)=>{
   const article=el('article','gdr-sheet-item');const paragraph=el('p','sheet-item');
   if(item.name)article.append(el('strong','',item.name));
   for(const part of textParts(item.desc,item.rollable)){
    if('roll' in part){
     const ref:SheetRollRef={kind:'text',section:sectionIndex,item:itemIndex,index:part.roll,text:part.text};
     const label=rollableName(item,part.roll)||source.title||item.name||'Tiro';
     const button=roll(ref,part.text,label+': '+part.formula,mayHaveAdvantage(part.formula));
     button.title=label+': '+part.formula;paragraph.append(button);
    }else paragraph.append(doc.createTextNode(part.text));
   }
   article.append(paragraph);
   const name=normalized(item.name);
   const key=metricLabels.get(name);
   // Exact, recognized label only; keep the authorized text/roll nodes intact.
   if(bucket==='summary'&&key&&item.desc.trim()&&item.desc.length<=120&&!metricKeys.has(key)){
    const metric=el('div','gdr-sheet-metric');metric.append(el('span','gdr-sheet-metric-label',key));
    paragraph.classList.add('gdr-sheet-metric-value');metric.append(paragraph);basics.append(metric);metricKeys.add(key);return;
   }
   if(bucket==='summary'&&/^(iniziativa|initiative)$/.test(name)){
    article.classList.add('gdr-sheet-initiative');panels.get('combat')!.prepend(article);return;
   }
   append(bucket,article);
  });
 });
 if(basics.childElementCount)summary.prepend(basics);

 // The safe card is a secondary view (or the sole statblock when structured data is absent).
 // No GM CSS and no inline style tag: strict Pages CSP remains unchanged.
 if(card){
  const host=el('div','gdr-card-fallback');const shadow=host.attachShadow({mode:'open'});
  const css=doc.createElement('link');css.rel='stylesheet';css.href=cardCss;
  const content=el('div','gdr-native-card');content.append(sanitizeCardHtml(card.html,doc,true));
  for(const n of content.querySelectorAll<HTMLElement>('[data-connect-roll]')){
   const index=/^\d+$/.test(n.dataset.connectRoll??'')?Number(n.dataset.connectRoll):NaN;
   const item=Number.isInteger(index)&&index>=0?card.rolls[index]:undefined;
   if(!item){n.removeAttribute('data-connect-roll');continue;}
   n.setAttribute('role','button');n.tabIndex=0;
   const ref:SheetRollRef={kind:'card',index,text:item.text};
   bind(n,ref,item.label+': '+item.formula,mayHaveAdvantage(item.formula));
  }
  shadow.append(css,content);panels.get(entry.sheet?'detail':'summary')!.append(host);
 }
 if(!entry.sheet&&!card&&!entry.resources.length)summary.append(el('p','sheet-empty','Nessuna scheda collegata al token.'));
 const nav=el('nav','gdr-sheet-nav');nav.setAttribute('aria-label','Sezioni della scheda');
 const available=groups.filter(([key])=>key==='summary'||panels.get(key)!.childElementCount>0);
 let selected:Group=available.some(([key])=>key===current)?current as Group:'summary';
 const buttons=new Map<Group,HTMLButtonElement>();
 const select=(key:Group)=>{selected=key;for(const [k,p] of panels){p.hidden=k!==key;}for(const [k,b] of buttons)b.setAttribute('aria-pressed',String(k===key));change(key);};
 for(const [key,label] of available){const b=el('button','gdr-sheet-nav-button',label);b.type='button';b.addEventListener('click',()=>select(key));buttons.set(key,b);nav.append(b);}
 if(available.length>1)root.append(nav);
 for(const [key] of available)root.append(panels.get(key)!);
 select(selected);return root;
}
