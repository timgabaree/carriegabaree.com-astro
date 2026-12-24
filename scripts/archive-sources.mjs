import { parse } from 'node-html-parser';
import assert from 'node:assert/strict';

// Derive facts from the public citation guide, including undated interviews.
export function archive(html, data, read, save, origin) {
  const { record, url } = data;
  const transcript = record?.transcriptUrl || url.replace(/\/citations\/(.+)-citation$/, '/oralhistories/$1')
    .replace(/(\/oralhistories\/[^/]+?)(-transcript)?$/, '$1-transcript');
  if (!transcript.includes('/portfolio/oralhistories/') || url.endsWith('-preservation')) return html;
  const base = new URL(transcript).pathname.replace(/-transcript$/, '');
  const guide = base.replace('/oralhistories/', '/citations/') + '-citation';
  const citation = parse(read(guide+'.html'));
  const summary = citation.querySelector('.citation-summary');
  const interview = parse(read(base+'.html'));
  const program = interview.querySelector('.eyebrow')?.text.trim();
  const fields = Object.fromEntries(summary.querySelectorAll('strong').map(n =>
    [n.text.trim().replace(/:$/, ''), n.nextSibling.text.trim()]));
  const formats = Object.fromEntries(citation.querySelectorAll('.citation-card').map(n =>
    [n.querySelector('h2').text.trim(), n.querySelector('.citation-text').text.trim()]));
  assert(fields.Repository && fields.Interviewer && (fields.Interviewee || fields.Interviewees)
    && formats.Chicago && formats.MLA && formats.APA, guide);
  data.archive = {
    identifier: record?.identifier || summary.querySelector('.publication-meta').text.split('·')[1].trim(),
    date: record?.interviewDate || null, description: summary.querySelector('.publication-meta').text.trim(),
    collection: program?.includes('Program') ? program : null,
    participantsAndRepository: fields, citations: formats,
    rights: null, interview: origin+base, transcript, citation: origin+guide,
    transcriptData: origin+'/sources'+base+'-transcript.json'
  };
  if (url !== transcript) return html;
  const dom = parse(html);
  const groups = new Map();
  const ids = new Map();
  let speaker = '', entry;
  const lines = [];
  for (const n of dom.querySelectorAll('.speaker,.timestamp,.transcript-line')) {
    if (n.classList.contains('speaker')) speaker = n.text.trim();
    else if (n.classList.contains('timestamp')) {
      const time = n.text.trim();
      assert(/^\d+(:\d\d){1,2}$/.test(time),time);
      const seconds = time.split(':').reduce((s,v)=>60*s+Number(v),0);
      const count = (ids.get(seconds)||0)+1;
      ids.set(seconds,count);
      const id = 't-'+seconds+(count>1 ? '-'+count : '');
      entry = { time, id, speaker, link:url+'#'+id };
      lines.push(entry);
      const start = 300*Math.floor(seconds/300);
      if (!groups.has(start)) groups.set(start,[]);
      groups.get(start).push(entry);
    } else {
      assert(entry && entry.text === undefined, url);
      entry.text = n.text.trim();
    }
  }
  assert(lines.length && lines.every(x=>x.text !== undefined),url);
  let i=0;
  html = html.replace(/<div class="timestamp">([^<]+)<\/div>/g, (_, time) => {
    const {id,time:expected} = lines[i++];
    assert.equal(time.trim(),expected);
    return '<div class="timestamp" id="'+id+'"><a href="#'+id+'">'+time+'</a></div>';
  });
  assert.equal(i,lines.length);
  const menu = [];
  data.passages = [];
  for (const [start, entries] of groups) {
    const first = entries[0];
    const path = '/text'+base+'-transcript/part-'+start+'.txt';
    save(path,[data.title,first.link,origin+guide,'',...entries.map(x =>
      x.time+' '+x.speaker+'\n'+x.text+'\n'+x.link+'\n')].join('\n'));
    data.passages.push({from:first.time, lastTimestamp:entries.at(-1).time, url:first.link, text:origin+path});
    menu.push('<li><a href="#'+first.id+'">'+first.time+'</a> · <a href="'+path+'">Text from '+first.time+'</a></li>');
  }
  const marker = '<div class="transcript-content">';
  assert(html.includes(marker),url);
  return html.replace(marker,()=>'<details class="passage-list"><summary>Jump to a passage or read it as plain text</summary><ul>'+menu.join('')+'</ul></details>'+marker);
}
