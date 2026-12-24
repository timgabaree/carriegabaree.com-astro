import {GET as catalogResponse} from './agent-catalog.json.js';

// Both formats use the same public catalog. Do not include transcript bodies or private data.
export async function GET(){
  const {origin,items,engagements,records}=await catalogResponse().json();
  const lines=['# Carrie Gabaree — Museum curator and public historian. Check the original sources and usage rights before quoting.',origin+'/', 'All pages — '+origin+'/sitemap','Contact — '+origin+'/contact'];
  for(const item of items){
    lines.push('', '## '+item.name, item.url, item.summary);
    if(item.example)lines.push(item.example);
    for(const point of item.milestones||[]){
      lines.push(Array.isArray(point)?point.join(' — '):[point.when,point.title,point.detail].join(' — '));
    }
    for(const detail of [item.leadership,item.development,...(item.deliverables||[])])if(detail)lines.push(detail);
    lines.push('Contact — '+item.contact);
  }
  for(const option of engagements||[])lines.push('', '## '+option.name,option.url,option.description);
  for(const record of records||[]){
    lines.push('', '## '+record.title,record.identifier,record.url);
    if(record.interviewUrl)lines.push('Interview — '+record.interviewUrl,'Transcript — '+record.transcriptUrl);
    else if(record.sourceUrl)lines.push('Original source — '+record.sourceUrl);
    if(record.citationUrl)lines.push('Citation guide — '+record.citationUrl);
  }
  return new Response(lines.join('\n')+'\n',{headers:{'Content-Type':'text/plain; charset=utf-8'}});
}
