import services from '../data/services.json' with {type:'json'};
import {readArchive} from '../../scripts/archive-data.mjs';
const origin='https://carriegabaree.com';
export function GET(){
  const items=services.map(s=>({
    id:s.slug,name:s.title,category:s.category,summary:s.summary,deliverables:s.deliverables,
    url:origin+'/services/'+s.slug,contact:origin+'/contact?topic='+s.topic+'#contact-inquiry'
  }));
  // Never include preview records, transcript text, recordings or internal rights fields.
  const records=process.env.ARCHIVE_PREVIEW==='1'?[]:readArchive().map(({id,title,kind,subjects,identifier,sourceUrl})=>({
    id,title,kind,subjects,identifier,sourceUrl,url:origin+'/search/'+id
  }));
  return Response.json({version:1,name:'Carrie Gabaree',origin,items,records});
}
