/** Receive-only table mix; no capture permission. Browser opt-in and independent local volume. */
export class TableAudioView {
  private enabled=false;
  private admitted=false;
  private offered=false;
  private audio=document.createElement('audio');
  private button=document.createElement('button');
  private label=document.createElement('span');
  private slider=document.createElement('input');
  private box=document.createElement('div');
  constructor(parent:HTMLElement,private readonly request:(on:boolean)=>boolean){
    this.box.id='gdr-table-audio';this.box.hidden=true;
    this.button.type='button';this.button.textContent='Attiva musica';
    this.button.setAttribute('aria-pressed','false');
    this.slider.type='range';this.slider.min='0';this.slider.max='100';this.slider.value='35';this.slider.setAttribute('aria-label','Volume musica del tavolo');
    this.audio.volume=.35;this.audio.autoplay=true;this.audio.preload='none';
    this.slider.addEventListener('input',()=>{this.audio.volume=Number(this.slider.value)/100;});
    this.button.addEventListener('click',()=>{
      this.enabled=!this.enabled;this.button.textContent=this.enabled?'Disattiva musica':'Attiva musica';this.button.setAttribute('aria-pressed',String(this.enabled));
      if(this.enabled){this.label.textContent='In attesa della musica del Master';this.request(true);void this.audio.play().catch(()=>{});}
      else{this.offered=false;this.request(false);this.receive(null);}
    });
    this.audio.addEventListener('playing',()=>{this.label.textContent='Musica del tavolo';});
    this.box.append(this.button,this.slider,this.label,this.audio);parent.append(this.box);
  }
  allowed():boolean{return this.admitted&&this.enabled&&this.offered;}
  offer(on:boolean):void{this.offered=on;if(!on)this.receive(null);}
  state(admitted:boolean):void{
    if(admitted===this.admitted)return;
    this.admitted=admitted;this.box.hidden=!admitted;
    if(!admitted){this.offered=false;this.receive(null);}
    else if(this.enabled){this.label.textContent='Ricollegamento musica';this.request(true);}
  }
  receive(stream:MediaStream|null):void{
    this.audio.pause();this.audio.srcObject=null;
    if(!stream||!this.allowed()){this.label.textContent=this.enabled?'In attesa della musica del Master':'';return;}
    this.audio.srcObject=stream;
    void this.audio.play().catch(()=>{this.label.textContent='Audio bloccato: disattiva e riattiva musica';});
  }
}
