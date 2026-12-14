import type { App } from 'obsidian';

/** Atlas 0.23 TEST adapter. Only the table mix graph, never a microphone, OS output or preview graph. */
type Director={output:{context:AudioContext|null;player:{graph:{output:AudioNode}}|null}};
type Fiber={memoizedProps?:{director?:Director};return?:Fiber};
export function findTableDirector(app:App):Director|null {
  // The documented public Atlas API in this candidate has no sound output port.
  // Limit this internal adapter to the exact TEST vault and verified Atlas build.
  const a=app as App & {plugins?:{getPlugin(id:string):{manifest?:{version?:string}}|null}};
  if(!app.vault.getName().startsWith('TEST')||a.plugins?.getPlugin('atlas-vtt')?.manifest?.version!=='0.23.0')return null;
  const doc=app.workspace.containerEl.ownerDocument;
  const docs=new Set([doc,...app.workspace.getLeavesOfType('atlas-vtt').map(l=>l.view.containerEl.ownerDocument)]);
  for(const d of docs) for(const node of d.querySelectorAll('.atlas-sound-mood__press')){
    const key=Object.keys(node).find(k=>k.startsWith('__reactFiber$')); if(!key)continue;
    let f=(node as unknown as Record<string,Fiber>)[key];
    while(f){const director=f.memoizedProps?.director;if(director?.output && 'player' in director.output && 'context' in director.output)return director;f=f.return;}
  }
  return null;
}
export class TableAudioTap {
  private source:AudioNode|null=null;
  private dest:MediaStreamAudioDestinationNode|null=null;
  private timer:number|null=null;
  constructor(private readonly director:Director,private readonly publish:(stream:MediaStream|null)=>void){}
  start():void{if(this.timer!==null)return;this.refresh();this.timer=window.setInterval(()=>this.refresh(),750);}
  refresh():void {
    const output=this.director.output;const ctx=output.context;
    const source=output.player?.graph?.output;
    if(!ctx||ctx.state==='closed'||!source||source.context!==ctx){this.detach();this.publish(null);return;}
    if(source!==this.source||!this.dest||this.dest.stream.getAudioTracks()[0]?.readyState!=='live'){
      this.detach();
      try{const dest=ctx.createMediaStreamDestination();source.connect(dest);this.source=source;this.dest=dest;}catch{this.publish(null);return;}
    }
    this.publish(this.dest.stream);
  }
  private detach():void {if(this.source&&this.dest){try{this.source.disconnect(this.dest);}catch{}}
    this.dest?.stream.getTracks().forEach(t=>t.stop());this.source=null;this.dest=null;
  }
  stop():void{if(this.timer!==null)window.clearInterval(this.timer);this.timer=null;this.detach();this.publish(null);}
}
