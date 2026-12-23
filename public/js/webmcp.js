import {toolsFor} from './agent-tools.js';

const context=document.modelContext ?? navigator.modelContext;
export const catalog=async()=>{
  const response=await fetch('/agent-catalog.json',{credentials:'same-origin'});
  if(!response.ok) throw Error('Catalog unavailable');
  return response.json();
};
export async function register(context, data, signal){
  const tools=toolsFor(data);
  await Promise.all(tools.map(({name,description,inputSchema,execute})=>context.registerTool({
    name,description,inputSchema,annotations:{readOnlyHint:true},
    async execute(args){
      try {return execute(args);}
      catch(error){return {error:error.message};}
    }
  },{signal})));
  return tools.length;
}
function start(){
  if(!context?.registerTool) return;
  const controller=new AbortController();
  window.addEventListener('pagehide',()=>controller.abort(),{once:true});
  const ready=catalog().then(data=>register(context,data,controller.signal)).then(count=>{
    document.documentElement.dataset.webmcp=String(count);
  }).catch(()=>{controller.abort();document.documentElement.dataset.webmcp='unavailable';});
  context.waitForToolsUntil?.(ready);
}
start();
window.addEventListener('pageshow',event=>{if(event.persisted)start();});
