import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';

import { SCENE_LABEL as labels, SCENE_ROLE, ROLE_BADGE, DIALOGUE_HINT, remoteRef, imageKey, lineKey, conflictingScenes } from '../content/timingScenes';
import type { Scene } from '../content/timingScenes';

const article = 'https://pone.tistory.com/232';
const secondArticle = 'https://sma11story.tistory.com/entry/1-%EB%AA%A8%ED%97%98%EC%9D%98-%EC%8B%9C%EC%9E%91';
function readSaved(key:string) { try { return localStorage.getItem(key) || ''; } catch { return ''; } }
function SceneDiagram({scene, starter}:{scene:Scene; starter:string}) {
  return <svg viewBox="0 0 640 360" role="img" aria-label={labels[scene]+' 장면 모식도'} style={{display:'block',width:'100%',height:'auto',borderRadius:8}}>
    <rect width="640" height="360" fill="#214d43"/><path d="M0 0H640V110Q400 65 0 140Z" fill="#508cac"/>
    {scene==='a2' ? <g fill="#d8e0e5" stroke="#344050" strokeWidth="5">{[190,450].map(x=><g key={x}><ellipse cx={x} cy="151" rx="51" ry="42"/><circle cx={x+18} cy="115" r="30"/><path d={'M'+(x+42)+' 117l27 10-27 10Z'} fill="#efad54"/><circle cx={x+27} cy="111" r="5" fill="#222"/></g>)}</g> : scene==='final' ? <g><rect x="175" y="68" width="290" height="130" rx="12" fill="#956447"/><rect x="183" y="76" width="274" height="114" rx="10" fill="#453633"/>{[237,320,403].map(x=><g key={x}><circle cx={x} cy="135" r="30" fill="#eee"/><path d={'M'+(x-30)+' 135a30 30 0 0 1 60 0Z'} fill="#d34c43"/><circle cx={x} cy="135" r="7" fill="#eee" stroke="#333" strokeWidth="3"/></g>)}</g> : <g>{[225,425].map(x=><g key={x}><circle cx={x} cy="105" r="38" fill="#e5b98a"/><path d={'M'+(x-38)+' 100q38-75 76 0'} fill={x===425?'#e9cc73':'#b7504d'}/><rect x={x-23} y="140" width="46" height="58" rx="12" fill={x===425?'#e28a47':'#597b95'}/>{scene==='measure'&&x===425&&<rect x={x+3} y="102" width="19" height="24" fill="none" stroke="#7cff90" strokeWidth="3"/>}</g>)}</g>}
    <rect x="20" y="225" width="600" height="104" rx="10" fill="#f8fafc" stroke="#68798a" strokeWidth="3"/>
    <text x="40" y="260" fill="#17232e" fontSize="22" fontWeight="bold">{scene==='a2'?'찌르꼬 두 마리가 등장한 대사 창':scene==='final'?starter+' 선택 확인':scene==='measure'?'라이벌의 눈이 보이는 대화 장면':'1차 입력 전 대사 창'}</text>
    <text x="40" y="294" fill="#334155" fontSize="18">{scene==='a2'?'정확한 한국어 캡처는 직접 등록':scene==='final'?'예 / 아니요':scene==='measure'?'눈 측정용 · 정확한 대사 위치는 미검증':'원본 앱의 정확한 대사 위치는 미검증'}</text>
    <text x="620" y="349" textAnchor="end" fill="#fff" fontSize="15">설명용 모식도 · 실제 게임 캡처 아님</text>
  </svg>;
}
export function TimingScene({scene, starter='모부기', editable=false}:{scene:Scene;starter?:string;editable?:boolean}) {
  const key=imageKey(scene,starter);
  const lkey=lineKey(scene,starter);
  const [line,setLine]=useState(()=>readSaved(lkey));
  const [saved,setSaved]=useState(()=>readSaved(key));
  const [broken,setBroken]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{setSaved(readSaved(key));setLine(readSaved(lkey));setBroken(false);setMessage('');},[key,lkey]);
  const remote=remoteRef(scene,starter);
  const badge=ROLE_BADGE[SCENE_ROLE[scene]];
  const src=saved||remote;
  const upload=async(e:ChangeEvent<HTMLInputElement>)=>{
    const file=e.target.files?.[0]; if(!file)return;
    try {
      const url=URL.createObjectURL(file);
      try {
        const img=new Image();img.src=url;await img.decode();
        const canvas=document.createElement('canvas');const scale=Math.min(1,960/img.width,960/img.height);canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
        const ctx=canvas.getContext('2d');if(!ctx)throw new Error('canvas');ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL('image/jpeg',0.8);
        const clash=conflictingScenes(data,scene,starter,readSaved);
        if(clash.length&&!window.confirm('같은 사진이 이미 「'+clash.map(c=>labels[c]).join(', ')+'」 칸에 있습니다. 눈 측정 장면과 A 입력 장면은 서로 다른 장면입니다. 그래도 「'+labels[scene]+'」에 저장할까요?')){setMessage('저장하지 않았습니다. 이 장면에 맞는 사진을 고르세요.');return;}
        localStorage.setItem(key,data);setSaved(data);setBroken(false);setMessage('내 게임 캡처를 기기에 저장했습니다.');
      } finally {URL.revokeObjectURL(url);}
    } catch {setMessage('사진을 저장할 수 없습니다. JPG 또는 PNG를 선택하거나 저장 공간을 확인하세요.');}
    e.target.value='';
  };
  return <figure className="card scene-card" style={{margin:'12px 0',padding:12}}>
    <b>{labels[scene]}</b>
    <div className={'scene-role tone-'+badge.tone} role="note">{badge.text}</div>
    {src&&!broken ? <img src={src} onError={()=>setBroken(true)} alt={labels[scene]+' 비교용 화면'} referrerPolicy="no-referrer" style={{width:'100%',height:'auto',display:'block',borderRadius:8,marginTop:8}}/> : <SceneDiagram scene={scene} starter={starter}/>}
    <figcaption className="muted small" style={{marginTop:8}}>{saved&&!broken?'내가 등록한 게임 캡처 (직접 확인 필요)':src&&!broken?'한국어판 실제 참고 캡처 · 출처: 포포로그 (외부 링크, 만료 가능)':'실제 캡처 미등록 또는 외부 이미지 사용 불가 · 위 그림은 모식도입니다.'}</figcaption>
    {scene==='measure'&&<p>눈이 선명하게 보이는 대사 창에서만 측정하세요. 참고 사진은 눈이 보이는 장면의 예이며, 정확한 재식별 대사인지 확인되지 않았습니다.</p>}
    {scene==='a1'&&<><p><b>기존 앱 기준: 박사 언급 대사 바로 전 창에서 대기.</b> 위 기본 사진은 박사 언급 장면의 참고 캡처이며, 정확한 1차 입력 화면이라는 검증은 없습니다. 이미 그 대사까지 진행했다면 임의로 타이밍을 맞추지 마세요.</p><p>긴 알림음에 A 1회. 측정 장면과 혼동하지 마세요.</p></>}
    {scene==='a2'&&<p>찌르꼬 두 마리가 등장한 뒤 대사 창에서 대기. 두 번째 긴 알림음에 A 1회. 한국어 실제 대사 캡처는 아직 확인되지 않았습니다.</p>}
    {scene==='final'&&<p><b>{starter} 선택 → ‘예’</b>. 사진에 ‘아니요’가 선택되어 있으면 ‘예’로 이동하세요. 기존 앱 계산 기준으로 별도 카운트다운은 없습니다(실기 미검증).</p>}
    <div className="scene-line">
      <span className="small muted">한국어 대사</span>
      <p>{line ? '“'+line+'”' : <span className="muted">(아직 확인된 한국어 대사가 없습니다{editable ? ' — 내 화면을 보고 아래에 적어 두세요' : ' — A 버튼 타이밍 페이지에서 적어 둘 수 있습니다'})</span>}</p>
      <p className="small muted">{DIALOGUE_HINT[scene]}</p>
    </div>
    <a href={scene==='a2'?secondArticle:article} target="_blank" rel="noreferrer">실제 한국어판 공략 참고</a>
    {editable&&<div style={{marginTop:10}}><label className="line-edit">내 화면의 한국어 대사 <input type="text" value={line} maxLength={80} placeholder="대사 창에 보이는 문장을 그대로" onChange={e=>{const v=e.target.value;setLine(v);try{v?localStorage.setItem(lkey,v):localStorage.removeItem(lkey);}catch{/* storage full */}}}/></label><label>내 게임 캡처 등록 <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload}/></label>{saved&&<button type="button" onClick={()=>{try{localStorage.removeItem(key);setSaved('');setBroken(false);setMessage('등록한 사진을 제거했습니다.');}catch{setMessage('사진 삭제 실패');}}}>등록 사진 제거</button>}<p className="muted small" role="status">{message||'측정이나 카운트다운을 시작하기 전에 등록하세요. 사진은 이 기기에만 저장됩니다.'}</p></div>}
  </figure>;
}
