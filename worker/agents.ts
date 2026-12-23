import { McpServer, createMcpHandler, fromJsonSchema } from '@modelcontextprotocol/server';
import { toolsFor } from '../public/js/agent-tools.js';

const name='carrie-gabaree';
const catalogPath='/agent-catalog.json';
const discovery='/.well-known/api-catalog';
const offer={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};

export async function agents(request:Request, assets:Fetcher, local:boolean):Promise<Response|undefined>{
  const {origin,pathname}=new URL(request.url);
  const catalogUrl=origin+catalogPath;
  const load=async()=>{
    const response=await assets.fetch(new Request(catalogUrl));
    if(!response.ok) throw Error('Catalog unavailable');
    return response.json<{name:string,items:unknown[]}>();
  };
  if(pathname===discovery){
    if(!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    const body={linkset:[{anchor:origin+'/mcp',
      'service-desc':[{href:origin+'/agent-tools.json',type:'application/json'}],
      'service-doc':[{href:origin+'/assistant-tools',type:'text/html'}],
      describedby:[{href:catalogUrl,type:'application/json'}]}]};
    return new Response(request.method==='HEAD'?null:JSON.stringify(body),{headers:{'Content-Type':'application/linkset+json','Cache-Control':'public, max-age=300'}});
  }
  if(pathname==='/agent-tools.json'){
    if(!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    const tools=toolsFor(await load()).map(({name,description,inputSchema})=>({name,description,inputSchema,annotations:offer}));
    return new Response(request.method==='HEAD'?null:JSON.stringify({name,transport:'streamable-http',endpoint:origin+'/mcp',catalog:catalogUrl,tools}),{headers:{'Content-Type':'application/json'}});
  }

  if(pathname!=='/mcp') return;
  if(request.method!=='POST') return new Response(null,{status:405,headers:{Allow:'POST'}});
  const source=request.headers.get('Origin');
  if(source!==null && source!==origin) return new Response('Invalid origin',{status:403});
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json') return new Response(null,{status:415});
  if(Number(request.headers.get('Content-Length'))>16384) return new Response(null,{status:413});
  const handler=createMcpHandler(async()=>{
    const catalog=await load();
    const server=new McpServer({name,version:'1.0.0',title:catalog.name},{maxToolInputElements:32});
    server.registerResource('catalog',catalogUrl,{mimeType:'application/json',description:'Public catalog for '+catalog.name},
      async()=>({contents:[{uri:catalogUrl,mimeType:'application/json',text:JSON.stringify(catalog)}]}));
    for(const tool of toolsFor(catalog)){
      server.registerTool(tool.name,{
        description:tool.description, annotations:offer,
        inputSchema:fromJsonSchema<Record<string,unknown>>(tool.inputSchema)
      }, async args=>{
        try{
          const result=tool.execute(args);
          return {content:[{type:'text' as const,text:JSON.stringify(result)}],structuredContent:result};
        }catch{
          return {isError:true,content:[{type:'text' as const,text:'Check the input against the published catalog and tool schema.'}]};
        }
      });
    }
    return server;
  },{legacy:'stateless',maxRequestBodySize:16384});
  const response=await handler.fetch(request);
  const out=new Response(response.body,response);
  out.headers.set('Cache-Control','no-store');
  return out;
}
