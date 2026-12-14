import type { MediaConnection, Peer } from 'peerjs';

export const TABLE_AUDIO_TAG = 'gdr-table-audio-v1';
/** One outbound audio-only call per currently admitted, consenting browser. No mic or desktop capture. */
export class TableAudioSender {
  private stream: MediaStream|null=null;
  private wanted=new Set<string>();
  private calls=new Map<string,{call:MediaConnection; timeout:number}>();
  private retry=new Map<string,number>();
  constructor(private readonly peer:Pick<Peer,'call'>){}
  sync(stream:MediaStream|null,recipients:readonly string[]):void {
    const valid=stream && stream.getAudioTracks().length===1 && stream.getVideoTracks().length===0 &&
      stream.getAudioTracks()[0]?.readyState==='live' ? stream:null;
    if(valid!==this.stream){this.closeCalls();this.retry.clear();this.stream=valid;}
    this.wanted=new Set(valid?recipients.slice(0,12):[]);
    for(const id of this.calls.keys()) if(!this.wanted.has(id)) this.drop(id);
    for(const id of this.retry.keys()) if(!this.wanted.has(id)) this.retry.delete(id);
    if(!valid) return;
    for(const id of this.wanted){
      if(this.calls.has(id)||(this.retry.get(id)??0)>Date.now())continue;
      try{
        const call=this.peer.call(id,valid,{metadata:{kind:TABLE_AUDIO_TAG}});
        const retry=()=>{if(this.calls.get(id)?.call!==call)return;this.drop(id);this.retry.set(id,Date.now()+4000);};
        const timeout=window.setTimeout(()=>{if(!call.open)retry();},10000);
        this.calls.set(id,{call,timeout});
        call.on('close',retry);call.on('error',retry);
        // Never accept return audio: the browser answers without a stream.
        call.on('stream',s=>{if(s.getTracks().length){s.getTracks().forEach(t=>t.stop());retry();}});
      }catch{this.retry.set(id,Date.now()+4000);}
    }
  }
  private drop(id:string):void {const e=this.calls.get(id);if(!e)return;this.calls.delete(id);window.clearTimeout(e.timeout);e.call.close();}
  private closeCalls():void {for(const id of this.calls.keys())this.drop(id);}
  close():void {this.closeCalls();this.retry.clear();this.wanted.clear();this.stream=null;}
}
export interface TableAudioReceiver { allowed():boolean; receive(stream:MediaStream|null):void }
/** Accept only the peer used by the current table and only after explicit player opt-in. */
export function bindTableAudioReceiver(peer:Peer,hostId:string,receiver:TableAudioReceiver):()=>void {
  let current:MediaConnection|null=null;
  let disposed=false;
  const clear=()=>{const c=current;current=null;c?.close();receiver.receive(null);};
  const incoming=(call:MediaConnection)=>{
    if(disposed||call.peer!==hostId||call.metadata?.kind!==TABLE_AUDIO_TAG||!receiver.allowed()){call.close();return;}
    clear(); current=call;
    call.on('stream',stream=>{
      if(current!==call||!receiver.allowed()||stream.getAudioTracks().length!==1||stream.getVideoTracks().length!==0){
        stream.getTracks().forEach(t=>t.stop());if(current===call)clear();return;
      }
      receiver.receive(stream);
    });
    const ended=()=>{if(current===call){current=null;receiver.receive(null);}};
    call.on('close',ended);call.on('error',ended);
    try{call.answer();}catch{clear();}
  };
  peer.on('call',incoming);
  return ()=>{disposed=true;peer.off('call',incoming);clear();};
}
