import services from '../data/services.json' with {type:'json'};
import {readArchive} from '../../scripts/archive-data.mjs';
const origin='https://carriegabaree.com';
export function GET(){
  const items=services.map(s=>({
    id:s.slug,name:s.title,category:s.category,summary:s.summary,deliverables:s.deliverables,
    url:origin+'/services/'+s.slug,contact:origin+'/contact?topic='+s.topic+'#contact-inquiry'
  }));
  // Never include preview records, transcript text, recordings or internal rights fields.
  const records=process.env.ARCHIVE_PREVIEW==='1'?[]:readArchive().map(({id,title,kind,subjects,identifier,sourceUrl,interviewDate})=>{
    const entry={id,title,kind,subjects,identifier,sourceUrl,url:origin+'/search/'+id};
    if(kind==='Oral history' && sourceUrl.endsWith('-transcript')){
      const interviewUrl=sourceUrl.slice(0,-'-transcript'.length);
      const citationUrl=interviewUrl.replace('/oralhistories/','/citations/')+'-citation';
      return {...entry,interviewDate,interviewUrl,transcriptUrl:sourceUrl,citationUrl};
    }
    const citation={ 'PUB-WEB-body-armor':'ah106wpp30-31','PUB-WEB-helmet':'ah104wpp30-31','PUB-WEB-great-war':'cmhpub70-128' }[id];
    return citation ? {...entry,citationUrl:origin+'/portfolio/citations/'+citation} : entry;
  });
  return Response.json({version:1,name:'Carrie Gabaree',origin,items,records});
}
