const base=process.argv[2]??"http://localhost:8799";
const r=await fetch(base+"/api/draft",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({taps:{parking:"low"},text:process.argv[3]??"夫婦2人で都内住まい。月に2回、高速で長野の実家へ。昔はインプレッサに乗っていて運転が好き。月7万円くらいまでなら。"})});
const t=Date.now();const rd=r.body!.pipeThrough(new TextDecoderStream()).getReader();for(;;){const{done,value}=await rd.read();if(done)break;console.log(Date.now()-t,value)}
export {};
