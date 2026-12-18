/* Time stretch: Rubber Band in a worker, stretch cache.
   Plain script sharing the page's global scope with the other files in js/ (load order: index.html). */
/* ---------- time stretch (Rubber Band Library, GPL) ---------- */
const RB = { ready: null, w: null, cache: new Map(), queue: [], busy: null, failed: false, cb: new Map() };
const WSRC = `let api=null;
onmessage=async e=>{const d=e.data;
 if(d.init){try{api=await rubberband.RubberBandInterface.initialize(await WebAssembly.compile(d.init));postMessage({ready:1})}catch(err){postMessage({fail:String(err)})}return}
 const {id,chans,sr,ratio}=d,n=chans.length,len=chans[0].length,outLen=Math.ceil(len*ratio)+16,out=chans.map(()=>new Float32Array(outLen));
 const st=api.rubberband_new(sr,n,536870912|268435456|65536,ratio,1);
 api.rubberband_set_time_ratio(st,ratio);api.rubberband_set_expected_input_duration(st,len);
 const blk=api.rubberband_get_samples_required(st)||1024,cap=Math.max(blk,4096),arr=api.malloc(n*4),ptr=[];
 for(let c=0;c<n;c++){const q=api.malloc(cap*4);ptr.push(q);api.memWritePtr(arr+c*4,q)}
 const feed=(fn)=>{let rd=0;while(rd<len){const m=Math.min(cap,len-rd);chans.forEach((b,c)=>api.memWrite(ptr[c],b.subarray(rd,rd+m)));rd+=m;fn(m,rd>=len?1:0)}};
 feed((m,f)=>api.rubberband_study(st,arr,m,f));
 let wr=0;const pull=()=>{let a;while((a=api.rubberband_available(st))>0){const g=api.rubberband_retrieve(st,arr,Math.min(cap,a));for(let c=0;c<n;c++){const v=api.memReadF32(ptr[c],g);out[c].set(v.subarray(0,Math.max(0,Math.min(g,outLen-wr))),wr)}wr+=g}};
 feed((m,f)=>{api.rubberband_process(st,arr,m,f);pull()});pull();
 ptr.forEach(q=>api.free(q));api.free(arr);api.rubberband_delete(st);
 const res=out.map(b=>b.slice(0,Math.min(wr,outLen)));postMessage({id,chans:res},res.map(b=>b.buffer))};`;
function rbInit() {
  if (RB.ready) return RB.ready;
  RB.ready = Promise.all([vendor('rubberband'), vendor('rubberband-wasm')])
    .then(
      ([rbjs, rbwasm]) =>
        new Promise(ok => {
          try {
            const w = new Worker(
              URL.createObjectURL(new Blob([rbjs + '\n' + WSRC], { type: 'text/javascript' }))
            );
            const bin = Uint8Array.from(atob(rbwasm.trim()), c => c.charCodeAt(0));
            w.onmessage = e => {
              const d = e.data;
              if (d.ready) {
                RB.w = w;
                ok(true);
              } else if (d.fail) {
                RB.failed = true;
                ok(false);
              } else if (d.id != null) {
                const f = RB.cb.get(d.id);
                RB.cb.delete(d.id);
                f && f(d.chans);
              }
            };
            w.onerror = () => {
              RB.failed = true;
              ok(false);
            };
            w.postMessage({ init: bin.buffer }, [bin.buffer]);
          } catch (e) {
            RB.failed = true;
            ok(false);
          }
        })
    )
    .catch(() => {
      RB.failed = true;
      return false;
    });
  return RB.ready;
}
const skey = (r, bpm, src) => r.key + '@' + bpm + (src && src !== r.bpm ? '/' + src : '');
const stretchReady = (r, bpm, src) => RB.cache.has(skey(r, bpm, src));
function stretched(r, bpm, src) {
  if (!r.buf) return null;
  const k = skey(r, bpm, src);
  if (RB.cache.has(k)) return RB.cache.get(k);
  if (!RB.queue.some(j => j.k === k) && RB.busy !== k && !RB.failed) {
    RB.queue.push({ k, r, bpm, src });
    pumpRB();
  }
  return null;
}
let rbIds = 0;
async function pumpRB() {
  if (RB.busy || !RB.queue.length) return;
  const j = RB.queue.shift();
  RB.busy = j.k;
  if (!(await rbInit())) {
    RB.busy = null;
    RB.queue = [];
    toast('Time stretch is not available in this browser');
    all();
    return;
  }
  const b = j.r.buf,
    chans = [];
  for (let c = 0; c < b.numberOfChannels; c++) chans.push(b.getChannelData(c).slice());
  const id = ++rbIds;
  RB.cb.set(id, out => {
    if (j.r.buf === b && out[0].length) {
      const ab = ac().createBuffer(out.length, out[0].length, b.sampleRate);
      out.forEach((d, c) => ab.copyToChannel(d, c));
      RB.cache.set(j.k, ab);
    }
    RB.busy = null;
    all();
    pumpRB();
  });
  RB.w.postMessage(
    { id, chans, sr: b.sampleRate, ratio: (j.src || j.r.bpm) / j.bpm },
    chans.map(x => x.buffer)
  );
}
