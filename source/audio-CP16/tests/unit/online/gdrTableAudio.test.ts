import { describe,it,expect,vi,afterEach } from 'vitest';
import { GmSession, type SessionPlayer } from '../../../src/app/online/GmSession';
import { MemoryNetwork } from '../../fake/MemoryTransport';
import { decodeControl,encodeControl } from '../../../src/app/online/protocol';
import { TableAudioSender, bindTableAudioReceiver, TABLE_AUDIO_TAG } from '../../../src/app/online/transport/tableAudio';
import { TableAudioTap } from '../../../src/app/online/atlas/tableAudioTap';
import type { Peer,MediaConnection } from 'peerjs';

const join=(name:string,key:string)=>encodeControl({v:1,type:'join',fusion:4,name,playerKey:key,client:{kind:'web',version:'0.1.0'}});
const ready=(on:boolean)=>encodeControl({v:1,type:'gdr-audio-ready',on});
function mockStream(video=false){
  const track={readyState:'live',stop:vi.fn()};
  const stream={getAudioTracks:()=>[track],getVideoTracks:()=>video?[{}]:[],getTracks:()=>[track]} as unknown as MediaStream;
  return {stream,track};
}
class FakeCall{
  open=true;
  events=new Map<string,(...a:any[])=>void>();
  close=vi.fn();
  answer=vi.fn();
  constructor(readonly peer='gm',readonly metadata={kind:TABLE_AUDIO_TAG}){}
  on(name:string,cb:(...a:any[])=>void){this.events.set(name,cb);return this;}
  emit(name:string,...a:any[]){this.events.get(name)?.(...a);}
}
afterEach(()=>vi.useRealTimers());
describe('TEST table audio authorization',()=>{
  it('rejects invalid and extra fields in the request',()=>{
    expect(decodeControl(ready(true)).kind).toBe('message');
    expect(decodeControl(JSON.stringify({v:1,type:'gdr-audio-ready',on:'yes'})).kind).toBe('invalid');
    expect(decodeControl(JSON.stringify({v:1,type:'gdr-audio-ready',on:true,path:'secret'})).kind).toBe('invalid');
  });
  it('does not send to waiting, unrequested, kicked or disconnected players; new link opts in again',async()=>{
    vi.useFakeTimers();
    const network=new MemoryNetwork(),host=network.host('gm'),setTableAudio=vi.fn();
    const requests:SessionPlayer[]=[];
    const gm=new GmSession(Object.assign(host,{setTableAudio}),{title:'TEST',onJoinRequest:p=>requests.push(p),onRequestClosed:()=>{},onPlayersChanged:()=>{}});
    gm.start();
    const {stream}=mockStream();gm.setTableAudio(stream);
    const a=await network.client().connect('gm'),b=await network.client().connect('gm');
    a.send('control',join('A','ka'));b.send('control',join('B','kb'));
    a.send('control',ready(true));expect(setTableAudio.mock.lastCall?.[1]).toEqual([]);
    gm.allow(requests[0]!.playerId);expect(setTableAudio.mock.lastCall?.[1]).toEqual([]);
    a.send('control',ready(true));expect(setTableAudio.mock.lastCall?.[1]).toHaveLength(1);
    b.send('control',ready(true));expect(setTableAudio.mock.lastCall?.[1]).toHaveLength(1);
    a.send('control',ready(false));expect(setTableAudio.mock.lastCall?.[1]).toEqual([]);
    a.send('control',ready(true));a.close();expect(setTableAudio.mock.lastCall?.[1]).toEqual([]);
    const c=await network.client().connect('gm');c.send('control',join('A','ka'));
    expect(setTableAudio.mock.lastCall?.[1]).toEqual([]);
    c.send('control',ready(true));expect(setTableAudio.mock.lastCall?.[1]).toHaveLength(1);
    gm.kick(requests[0]!.playerId);expect(setTableAudio.mock.lastCall?.[1]).toEqual([]);
    gm.stop();expect(setTableAudio.mock.lastCall).toEqual([null,[]]);
  });
  it('sends one stream per consenting peer, closes on revocation and rejects video',()=>{
    vi.useFakeTimers();
    const calls:FakeCall[]=[];const call=vi.fn((id:string)=>{const c=new FakeCall(id);calls.push(c);return c as unknown as MediaConnection;});
    const sender=new TableAudioSender({call} as unknown as Pick<Peer,'call'>);
    const {stream}=mockStream();sender.sync(stream,['a','b']);sender.sync(stream,['a','b']);
    expect(call).toHaveBeenCalledTimes(2);expect(call.mock.calls.map(c=>c[0])).toEqual(['a','b']);
    sender.sync(stream,['b']);expect(calls[0]!.close).toHaveBeenCalledOnce();expect(calls[1]!.close).not.toHaveBeenCalled();
    sender.sync(mockStream(true).stream,['b']);expect(calls[1]!.close).toHaveBeenCalledOnce();expect(call).toHaveBeenCalledTimes(2);
    sender.close();
  });
  it('refuses other peers and non-consenting calls, answers without microphone and rejects video',()=>{
    let allowed=false;let handler:(c:MediaConnection)=>void=()=>{};
    const peer={on:vi.fn((_n:string,cb:(c:MediaConnection)=>void)=>{handler=cb;}),off:vi.fn()} as unknown as Peer;
    const receive=vi.fn();const stop=bindTableAudioReceiver(peer,'gm',{allowed:()=>allowed,receive});
    const pending=new FakeCall();handler(pending as unknown as MediaConnection);expect(pending.close).toHaveBeenCalledOnce();expect(pending.answer).not.toHaveBeenCalled();
    allowed=true;const wrong=new FakeCall('other');handler(wrong as unknown as MediaConnection);expect(wrong.answer).not.toHaveBeenCalled();
    const right=new FakeCall();handler(right as unknown as MediaConnection);expect(right.answer.mock.calls).toEqual([[]]);
    const {stream}=mockStream();right.emit('stream',stream);expect(receive.mock.lastCall).toEqual([stream]);
    right.emit('stream',mockStream(true).stream);expect(right.close).toHaveBeenCalledOnce();
    stop();
  });
  it('taps only the native output node and replaces a rebuilt context, then releases tracks',()=>{
    vi.useFakeTimers();
    const a=mockStream(),b=mockStream();
    const ctx1={state:'running',createMediaStreamDestination:vi.fn(()=>({stream:a.stream}))};
    const ctx2={state:'running',createMediaStreamDestination:vi.fn(()=>({stream:b.stream}))};
    const graph1={context:ctx1,connect:vi.fn(),disconnect:vi.fn()},graph2={context:ctx2,connect:vi.fn(),disconnect:vi.fn()};
    const dir={output:{context:ctx1,player:{graph:{output:graph1}}}};
    const publish=vi.fn(),tap=new TableAudioTap(dir as unknown as ConstructorParameters<typeof TableAudioTap>[0],publish);
    tap.start();expect(graph1.connect).toHaveBeenCalledOnce();expect(publish.mock.lastCall).toEqual([a.stream]);
    vi.advanceTimersByTime(750);expect(graph1.connect).toHaveBeenCalledOnce();
    dir.output.context=ctx2;dir.output.player.graph.output=graph2;vi.advanceTimersByTime(750);
    expect(a.track.stop).toHaveBeenCalledOnce();expect(graph1.disconnect).toHaveBeenCalledOnce();expect(publish.mock.lastCall).toEqual([b.stream]);
    tap.stop();expect(b.track.stop).toHaveBeenCalledOnce();expect(publish.mock.lastCall).toEqual([null]);
  });
});
