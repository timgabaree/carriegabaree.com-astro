import {catalog} from './webmcp.js';
import {toolsFor} from './agent-tools.js';

const byId=id=>document.getElementById(id);
const area=byId('agent-result');
const proof=byId('agent-proof');
const input=byId('agent-query');
const presets=[...document.querySelectorAll('#explore [data-query]')];
const theme=byId('explore').dataset.theme;
function write(parent,tag,text,cls){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text)el.textContent=text;
  parent.append(el);
  return el;
}
function link(parent,label,url){
  const dest=new URL(url);
  const a=write(parent,'a',label);
  a.href=dest.pathname+dest.search+dest.hash;
}
function point(parent,label,text){
  const block=write(parent,'div','','line');
  write(block,'strong',label);
  write(block,'p',text);
}
function render(data){
  const tools=toolsFor(data);
  const call=(name,args)=>tools.find(t=>t.name===name).execute(args);
  function show(query,action=false){
    area.replaceChildren();
    presets.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.query===query)));
    const heading=byId('agent-source');
    if(theme==='d'&&query==='@costs'){
      heading.textContent='Illustrative costs · USD';
      write(area,'h3','A three-year comparison');
      write(area,'p','Compare annual support costs and one-time setup costs. These figures are examples, not a quote.');
      const {totals,url}=call('calculate_msp_costs',{renewalAnnual:350000,sharedAnnual:250000,inHouseAnnual:300000,sharedSetup:80000});
      totals.forEach(({cost},i)=>point(area,['Renewal · $350,000 a year','Shared · $250,000 a year + $80,000 setup','In-house · $300,000 a year'][i],'$'+cost.toLocaleString('en-US')+' over three years'));
      link(area,'Compare your own figures →',url);
    }else if(theme==='c'){
      heading.textContent='Public archive records';
      const {records}=call('search_archive',{query});
      if(!records.length){
        write(area,'h3','Try a different subject');
        write(area,'p','No matching title, identifier or subject. Search the full collection for words within a transcript.');
        link(area,'Search the collection →',data.origin+'/search');
      }
      for(const r of records){
        const article=write(area,'article');
        write(article,'h3',r.title);
        write(article,'p',[r.identifier,r.kind,...r.subjects].filter(Boolean).join(' · '));
        const links=write(article,'div','','links');
        link(links,'Archive record →',r.url);
        if(r.interviewUrl) link(links,'Interview →',r.interviewUrl);
        if(r.sourceUrl) link(links,r.transcriptUrl?'Transcript →':'Original source →',r.sourceUrl);
        if(r.citationUrl) link(links,'Citation guide →',r.citationUrl);
      }
    }else{
      const tim=theme==='tim';
      const {matches}=call(tim?'match_engagements':'recommend_services',{query});
      const item=data.items.find(i=>i.id===matches[0]?.id);
      heading.textContent=tim?'Leadership example':'Suggested starting point';
      if(!item){
        write(area,'h3','No clear match yet');
        write(area,'p','Try a shorter phrase or explore the full directory.');
        link(area,'Browse all options →',data.origin+(tim?'/executive-engagements':'/services'));
      }else{
        write(area,'h3',item.name);
        write(area,'p',item.summary);
        if(tim){
          for(const m of item.milestones.slice(0,3)) point(area,m.when,m.title);
        }else{
          if(item.milestones?.length) point(area,'An example of the first 30 days',item.milestones[0][1]);
          if(item.deliverables.length) point(area,'What you could take away',item.deliverables[0]);
        }
        point(area,'A question to consider',item.question);
        const links=write(area,'div','','links');
        link(links,tim?'Read the full example →':'Explore this service →',item.url);
        link(links,'Contact Tim',item.contact);
        if(matches[1])link(links,'Also consider '+matches[1].name,matches[1].url);
      }
    }
    if(action&&matchMedia('(max-width:760px)').matches)heading.parentElement.scrollIntoView({block:'start'});
  }
  presets.forEach(button=>button.onclick=()=>{input.value='';show(button.dataset.query,true);});
  const search=()=>{if(input.value.trim())show(input.value.trim(),true);else input.focus();};
  byId('agent-find').onclick=search;
  input.onkeydown=event=>{if(event.key==='Enter')search();};
  show(presets[0].dataset.query);
}
catalog().then(render).catch(()=>{area.textContent='The example is unavailable. Please use the main navigation to browse the site.';});
byId('agent-endpoint').textContent=location.origin+'/mcp';
if(['127.0.0.1','localhost','[::1]'].includes(location.hostname)){
  byId('agent-availability').textContent='Local preview. This address works only on this computer. Hosted assistants will need the published HTTPS address. The steps below apply after publication.';
}
function enableCopy(button, source, status, label) {
  const trigger = byId(button);
  if (!trigger) return;
  trigger.hidden = false;
  trigger.onclick = async () => {
    const content = byId(source);
    let text = content.textContent;
    if (source === 'sample-question') {
      const links = [...document.querySelectorAll('.question-sources a')];
      text += '\n\n' + links.map(a => a.textContent + ' — ' + a.href).join('\n');
    }
    try {
      await navigator.clipboard.writeText(text);
      document.getElementById(status + '-manual')?.remove();
      byId(status).textContent = label + ' copied.';
    } catch {
      let manual = document.getElementById(status + '-manual');
      if (!manual) {
        manual = document.createElement('textarea');
        manual.id = status + '-manual';
        manual.readOnly = true;
        manual.rows = source === 'sample-question' ? 6 : 2;
        manual.style.width = '100%';
        manual.setAttribute('aria-label', label + ' to copy');
        trigger.after(manual);
      }
      manual.value = text;
      manual.focus();
      manual.select();
      byId(status).textContent = 'Please copy the selected text manually.';
    }
  };
}
enableCopy('copy-question', 'sample-question', 'question-status', 'Question');
enableCopy('copy-endpoint', 'agent-endpoint', 'copy-status', 'Address');
function status(){
  const n=Number(document.documentElement.dataset.webmcp);
  byId('web-status').textContent=n ? n+' WebMCP tools registered in this browser.' : 'WebMCP is unavailable in this browser. The examples still work here.';
}
status();
new MutationObserver(status).observe(document.documentElement,{attributes:true,attributeFilter:['data-webmcp']});
async function rpc(method,params,id){
  const response=await fetch('/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',...(id===1?{}:{'MCP-Protocol-Version':'2025-11-25'})},
    body:JSON.stringify({jsonrpc:'2.0',method,params,id}),signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error('MCP unavailable');
  if(id===undefined)return;
  const text=await response.text();
  const data=JSON.parse(text.startsWith('{')?text:text.split('\n').find(l=>l.startsWith('data:')).slice(5));
  if(data.error||!data.result)throw Error('Unexpected result');
  return data.result;
}
byId('agent-check').onclick=async()=>{
  proof.textContent='Checking the public tool list…';
  try{
    const info=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'catalog-preview',version:'1.0.0'}},1);
    await rpc('notifications/initialized',{});
    const {tools}=await rpc('tools/list',{},2);
    proof.textContent='Connected to '+info.serverInfo.name+' · '+tools.length+' tools\n'+tools.map(t=>t.name).join('  ·  ');
  }catch{proof.textContent='Connection check failed. Try again later.';}
};
