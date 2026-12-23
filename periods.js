// Reserved non-calendar month: one authenticated snapshot for all date ranges.
window.Periods = (()=>{
  const file='data/schedule_0000-01.json';
  const api='https://api.github.com/repos/Crank-Schedule/Calendar/contents/'+file;
  const admin=!!document.getElementById('periodBtn');
  const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  let rows=[], loaded=false;
  async function read(url){
    const res=await fetch(url,{cache:'no-store',headers:{Accept:'application/vnd.github.raw+json'},signal:AbortSignal.timeout(9000)});
    if(!res.ok) throw Error('기간 일정 연결 실패');
    const data=await res.json();
    if(!Array.isArray(data.periods)) throw Error('기간 일정 파일 오류');
    return data.periods;
  }
  const ready=read(admin?api:file).catch(()=>read(file+'?t='+Date.now())).then(data=>{
    rows=data; loaded=true;
  }).catch(()=>{});
  const at=d=>rows.find(r=>r.start<=iso(d)&&iso(d)<=r.end);
  const describe=r=>r.title+' · '+r.start+' ~ '+r.end;
  function note(el,date,full=false){
    const r=at(date);
    if(!r)return;
    const label=document.createElement('div');
    label.className='period-note'; label.textContent=full?describe(r):r.title;
    el.append(label);
  }
  function paint(grid,date){
    const cells=[...grid.children], first=new Date(date.getFullYear(),date.getMonth(),1);
    const gap=parseFloat(getComputedStyle(grid).columnGap)||0;
    const count=Math.ceil((first.getDay()+new Date(date.getFullYear(),date.getMonth()+1,0).getDate())/7)*7;
    for(let i=0;i<count;i++){
      const dt=new Date(first.getFullYear(),first.getMonth(),i-first.getDay()+1);
      const r=at(dt);
      let c=cells[i];
      if(!c && !r)continue;
      while(!c){
        const extra=document.createElement('div');extra.className='cell empty adjacent-month';
        cells.push(extra);grid.append(extra);c=cells[i];
      }
      c.querySelector('.period-label')?.remove();
      if(c.classList.contains('period-day')) c.querySelector('.cell-date-header').removeAttribute('title');
      c.classList.remove('period-day','period-left','period-right');
      if(!r)continue;
      let head=c.querySelector('.cell-date-header');
      if(!head){
        head=document.createElement('div');head.className='cell-date-header';
        const num=c.querySelector('.date-num')||document.createElement('div');
        num.className='date-num';num.textContent=dt.getDate();head.append(num);c.append(head);
      }
      c.classList.add('period-day');
      const left=r.start===iso(dt),right=r.end===iso(dt);
      c.classList.toggle('period-left',left);
      c.classList.toggle('period-right',right);
      head.title=describe(r);
      const box=c.getBoundingClientRect(), h=head.getBoundingClientRect();
      head.style.setProperty('--left',box.left-h.left-(left||!dt.getDay()?0:gap/2+.5)+'px');
      head.style.setProperty('--right',h.right-box.right-(right||dt.getDay()===6?0:gap/2+.5)+'px');
      head.style.setProperty('--top',box.top-h.top+'px');
      if(left||!dt.getDay()||right||dt.getDay()===6){
        const label=document.createElement('span');label.className='period-label';
        label.textContent=left?r.title:!dt.getDay()?'‹ '+r.title:right?'종료':'계속 ›';
        if(!left&&dt.getDay()===6&&!right)label.classList.add('continues');
        if(!left&&!dt.getDay()&&box.width<80)label.textContent=r.title;
        head.querySelector('.date-num').after(label);
      }
    }
  }
  let painted;
  function draw(grid,date){painted={grid,date};paint(grid,date);}
  new ResizeObserver(()=>{if(painted&&painted.grid.offsetWidth)paint(painted.grid,painted.date);}).observe(document.getElementById('grid'));
  function setup(){
    const dialog=document.getElementById('periodDialog'),form=dialog.querySelector('form');
    const {titleField,start,end}=form.elements;
    const error=dialog.querySelector('output'),del=document.getElementById('periodDelete');
    let original,busy=false;
    const btn=document.getElementById('periodBtn');
    function refresh(date){
      const r=at(date);
      btn.textContent=r?'기간 수정 · '+r.title:'＋ 기간 일정';
      btn.title=r?describe(r):'방송과 독립된 기간 일정 추가';
    }
    btn.onclick=async()=>{
      await ready;
      if(!loaded){showAdminToast('기간 일정을 불러오지 못했어요. 새로고침해주세요.',true);return;}
      original=at(activeDate);
      titleField.value=original?.title||'';
      start.value=original?.start||iso(activeDate);end.value=original?.end||start.value;
      del.hidden=!original;error.textContent='';
      dialog.querySelector('h3').textContent=original?'기간 일정 수정':'기간 일정 추가';
      dialog.showModal();
    };
    start.onchange=()=>{if(start.value>end.value)end.value=start.value;};
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    document.getElementById('periodCancel').onclick=()=>dialog.close();
    async function save(remove){
      if(busy)return;
      const next=rows.filter(r=>r!==original);
      if(remove){
        if(!original||!confirm(describe(original)+' 기간만 삭제할까요? 방송 일정은 유지됩니다.'))return;
      }else{
        const r={title:titleField.value.trim(),start:start.value,end:end.value};
        if(!r.title||r.end<r.start){error.textContent='제목과 시작일, 종료일을 확인해주세요.';return;}
        const overlap=next.find(p=>p.start<=r.end&&r.start<=p.end);
        if(overlap){error.textContent='겹치는 기간: '+describe(overlap);return;}
        next.push(r);
      }
      busy=true;form.querySelector('fieldset').disabled=true;error.textContent='저장 중…';
      try{
        const latest=await read(api);
        if(JSON.stringify(latest)!==JSON.stringify(rows)){
          rows=latest;refresh(activeDate);void render({preserveScroll:true});dialog.close();
          showAdminToast('다른 기기에서 변경됐어요. 다시 열어 확인해주세요.',true);return;
        }
        await sendMonthSnapshot('schedule:0000-01',JSON.stringify({periods:next.sort((a,b)=>a.start.localeCompare(b.start))}));
        rows=next;dialog.close();refresh(activeDate);void render({preserveScroll:true});
        showAdminToast(remove?'기간 일정을 삭제했어요.':'기간 일정을 저장했어요.');
      }catch(e){error.textContent=e.message+' 저장하지 못했어요.';}
      finally{busy=false;form.querySelector('fieldset').disabled=false;}
    }
    form.onsubmit=e=>{e.preventDefault();save(false);};
    del.onclick=()=>save(true);
    return refresh;
  }
  return {ready,paint:draw,note,at,refresh:admin?setup():null};
})();
