// CAGED MASTER · 같은 지판과 반주 엔진을 쓰는 선택형 훈련
window.CMTrainer = (() => {
    'use strict';
    const E = TrainerEngine;
    const ui = id => el('tr-'+id);
    const val = key => ui(key).value;
    const set = (key,str) => ui(key).textContent=str;
    const panel = el('trainer'), toggle = el('train-toggle');
    const mode = () => val('mode');
    const quiz = () => ['notes','octave','interval'].includes(mode());
    const movement = () => mode()==='target' ? 'whole' : val('move');
    const diagonal = () => !quiz() && E.isDiagonal(movement());
    const on = () => !panel.hidden;
    const byMic = () => val('source')==='guitar';
    const manual = () => val('source')==='self';
    const goalPitch = g => g.zone.whole ? musicSpelling(g.chord.tones[g.k]) : noteWithOctave(g.chord.tones[g.k],g.point.midi);
    const goalName = g => g.zone.whole ? goalPitch(g) : pointName(g.point)+' · '+goalPitch(g);
    const pointName = p => (p.s+1)+'번줄 '+p.f+'프렛';
    const pitch = p => noteWithOctave(chromaticScale[p.pc],p.midi);
    const pcName = p => musicSpelling(chromaticScale[p.pc]);
    const fullName = p => pointName(p)+' · '+pitch(p);
    const cellAt = p => fretboardEl.rows[p.s+1].cells[p.f+1];
    const seconds = ms => (ms/1000).toFixed(1)+'초';
    const percent = rows => rows.length ? Math.round(100*rows.filter(x=>x.ok).length/rows.length)+'%' : '—';
    const average = ns => ns.reduce((sum,x)=>sum+x,0)/Math.max(1,ns.length);
    const node = (tag,text,cls) => {
        const n = document.createElement(tag);
        if (text!=null) n.textContent=text;
        if (cls) n.className=cls;
        return n;
    };
    const modes = Object.fromEntries([...ui('mode').options].map(o=>[o.value,o.text.slice(3)]));
    const labels = {
        notes:['6번줄 자연음','5·6번줄 자연음','5·6번줄 전체 음','모든 줄 자연음','모든 줄 전체 음','전체 음 · 시간제한'],
        interval:['1·3·5','메이저 펜타토닉','메이저 7음','♭3·♭6·♭7 포함','12음정']
    };
    const levelMemory = {notes:'2',interval:'2'};
    let active = null, card = null, pack = [], recent = [], answered=false, askedAt=0;
    let frame, autoNext, sessionStart, timed, snapshot, cache, lastMode;
    const storeKey = 'cm-trainer-v1';
    const fresh = () => ({version:1,sessions:[]});
    let db=fresh(), reviews={}, writable=true;

    // 가져오기는 원시 채점 데이터만 허용. 화면은 이 데이터에서 다시 계산한다.
    function valid(data) {
        const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
        return data?.version===1 && Array.isArray(data.sessions) && data.sessions.length<=500 &&
            data.sessions.every(s=>s && Object.hasOwn(modes,s.mode) &&
                integer(s.date,1,9e12) && integer(s.duration,0,9e12) &&
                Array.isArray(s.rows) && s.rows.length<=2000 && s.rows.every(r=>r &&
                    typeof r.ok==='boolean' && (
                        (integer(r.s,0,5) && integer(r.f,0,24) && integer(r.midi,0,160)) ||
                        (s.mode==='target' && r.s===null && r.f===null && r.id==='' && integer(r.pc,0,11) &&
                            (r.ok ? integer(r.midi,0,160) && E.mod(r.midi)===r.pc : r.midi===null))) &&
                    typeof r.id==='string' && r.id.length<=100 && /^[a-z0-9/♯♭-]*$/.test(r.id) &&
                    typeof r.degree==='string' && r.degree.length<10 && /^[0-9♯♭]*$/.test(r.degree) &&
                    integer(r.ms,0,9e12) && (r.offset===null || integer(r.offset,-1000,1000))));
    }
    function indexResults() {
        reviews={};
        for (const session of db.sessions) for (const r of session.rows) {
            if (r.id) reviews[r.id] = E.review(Object.hasOwn(reviews,r.id)?reviews[r.id]:null,r.ok,r.ms,session.date);
        }
    }
    function persist() {
        if (!writable) return;
        try {localStorage.setItem(storeKey,JSON.stringify(db));}
        catch {writable=false; notice('브라우저에 기록을 저장할 수 없습니다. 기록에서 파일로 내보내 주세요.');}
    }
    try {
        const saved = localStorage.getItem(storeKey);
        if (saved) {
            const data=JSON.parse(saved);
            if (!valid(data)) throw Error('기록 형식');
            db=data;
            indexResults();
        }
    } catch {writable=false;}
    function notice(msg='') {
        set('notice',msg);
        ui('notice').hidden=!msg;
    }
    function metrics(rows) {
        const scored=rows.filter(r=>r.id);
        const play=rows.filter(r=>!r.id);
        const timings=play.filter(r=>r.offset!==null).map(r=>Math.abs(r.offset));
        return [['문제 정답률',percent(scored)],['평균 응답',scored.length?seconds(average(scored.map(r=>r.ms))):'—'],
            ['목표 적중률',percent(play)],['평균 절대 오차',timings.length?Math.round(average(timings))+' ms':'—']];
    }
    function report() {
        const out = ui('report');
        out.replaceChildren();
        const sessions = db.sessions, today = sessions.filter(s=>new Date(s.date).toDateString()===new Date().toDateString());
        const rows=sessions.flatMap(s=>s.rows);
        const info=(title,group)=>{
            const sec=Math.round(group.reduce((a,s)=>a+s.duration,0)/1000);
            out.append(node('h3',title+'  ·  '+group.length+'회  ·  '+Math.floor(sec/60)+'분 '+sec%60+'초'));
            const grid=node('div',null,'tr-metrics');
            for(const [name,value] of metrics(group.flatMap(s=>s.rows))) {
                const stat=node('div',name);
                stat.append(node('b',value));
                grid.append(stat);
            }
            out.append(grid);
        };
        info('오늘',today);
        info('누적',sessions);
        const areas = new Map(), roles = new Map();
        for (const row of rows) {
            for (const [groups,key] of [[areas,row.s===null?null:E.loc(row)],[roles,row.degree]]) {
                if (!key) continue;
                if (!groups.has(key)) groups.set(key,[]);
                groups.get(key).push(row);
            }
        }
        const weak = map => [...map].sort((a,b)=>risk(b[1])-risk(a[1]));
        function risk(group) {
            return average(group.map(r=> r.ok ? Math.min(r.ms/6000,.9) : 1));
        }
        out.append(node('h3','목표 위치별 기록'));
        const wrap=node('div',null,'tr-scroll'),map=node('table',null,'tr-map');
        for(let s=-1;s<6;s++) {
            const tr=map.insertRow();
            tr.insertCell().textContent=s<0?'줄':s+1;
            for(let f=0;f<=24;f++) {
                const td=tr.insertCell(),list=areas.get(s+'-'+f);
                if (s<0) td.textContent=f;
                if (list) {
                    const pct=percent(list);
                    td.textContent=list.length;
                    td.style.background=['#236453','#836629','#8a3d4c'][Math.min(2,Math.floor(risk(list)*3))];
                    td.title=pointName({s,f})+' · '+pct;
                }
            }
        }
        wrap.append(map);
        out.append(wrap,node('p','숫자는 시도 횟수입니다. 초록은 안정적, 노랑은 복습 권장, 빨강은 집중 연습을 뜻합니다. 전체 지판 훈련은 직접 누른 위치만 이 표에 집계합니다.'));
        const slow = weak(areas).filter(([,r])=>risk(r)>=1/3).slice(0,3);
        const role = weak(roles).find(([,r])=>risk(r)>=1/3);
        if (slow.length) out.append(node('p','다시 짚어볼 위치　'+slow.map(([,r])=>pointName(r[0])).join(' · ')+(role?'　/　'+role[0]+'도':''),'tr-review'));
        out.append(node('h3','최근 훈련'));
        for(const s of sessions.slice(-6).reverse()) {
            const entry=node('div',null,'tr-entry');
            entry.append(node('span',new Date(s.date).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'})),
                node('b',modes[s.mode]),node('span',seconds(s.duration)),
                node('span',s.rows.length ? percent(s.rows)+' ('+s.rows.length+'회)' : '채점 없음'));
            out.append(entry);
        }
        out.append(node('p',writable?'이 브라우저에 최근 500회까지 보관합니다. 다른 기기에서는 기록 파일을 가져오세요.':'브라우저 저장이 제한되었습니다. 창을 닫기 전에 기록을 내보내세요.'));
    }
    ui('log').onclick=()=>{
        report();
        set('file-status','');
        ui('history').showModal();
    };
    ui('close').onclick=()=>ui('history').close();
    ui('export').onclick=()=>{
        const a=node('a');
        a.download='caged-training-'+new Date().toISOString().slice(0,10)+'.json';
        a.href=URL.createObjectURL(new Blob([JSON.stringify(db)],{type:'application/json'}));
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),2000);
    };
    ui('import').onclick=()=>ui('file').click();
    ui('file').onchange=async e=>{
        const file=e.target.files[0];
        e.target.value='';
        if (!file) return;
        try {
            if (file.size>3500000) throw Error('size');
            const data=JSON.parse(await file.text());
            if(!valid(data)) throw Error('format');
            const merged = new Map(db.sessions.map(s=>[s.date,s]));
            for(const s of data.sessions) if(!merged.has(s.date)) merged.set(s.date,s);
            const next=[...merged.values()].sort((a,b)=>a.date-b.date);
            if (next.length>500 && !confirm('기록이 500회를 넘습니다. 최근 500회만 남기시겠습니까?')) return;
            const updated={version:1,sessions:next.slice(-500)};
            localStorage.setItem(storeKey,JSON.stringify(updated));
            db=updated;
            writable=true;
            indexResults();report();
            set('file-status','기록을 합쳤습니다. 같은 시각에 시작한 훈련은 한 번만 반영했습니다.');
        } catch { set('file-status','가져오지 못했습니다. 기록 형식과 저장 공간을 확인하세요.'); }
    };

    function options(show) {
        ui('options').setAttribute('aria-expanded',String(show));
        ui('config').hidden=!show;
    }
    ui('options').onclick=()=>{
        options(ui('config').hidden);
        if (!ui('config').hidden && diagonal()) configure();
    };
    for (const [k,n] of [['lo',1],['hi',15],['lo2',8],['hi2',12]]) {
        ui(k).replaceChildren(...Array.from({length:25},(_,i)=>opt(i,i)));
        ui(k).value=n;
    }
    const descriptions = {
        notes:'줄과 프렛을 보고 음이름을 고르거나, 주어진 음을 지판에서 찾으세요. 느리거나 틀린 문제는 더 자주 나옵니다.',
        octave:'표시된 음에서 출발해 지정된 줄로 옮기세요. 근음 추적은 5·6번줄에서 출발해 같은 이름의 음을 찾습니다.',
        interval:'R을 기준으로 지정된 줄에서 위쪽 음정을 찾으세요. 1도는 한 옥타브 위의 근음입니다.',
        move:'밝은 영역에서 짧은 멜로디를 만들고 다음 영역으로 이어 보세요. 머무는 마디 수를 선택할 수 있습니다.',
        target:'전체 지판에서 같은 음이름의 과녁 중 하나만 맞히세요. 줄과 옥타브는 자유입니다. 코드에 없는 도수는 쉽니다.',
        combo:'지정된 영역에서 즉흥연주하며 표시된 박자에 목표음을 짚으세요. 다음 영역과 음을 미리 안내합니다.'
    };
    // 05에 들어갈 때만 음이름을 기본으로 선택하고, 나갈 때 이전 표시 방식을 복원한다.
    let previousView=null, startAnchor=null;
    const movementByMode={move:'diagonal',combo:'diag5'};
    function targetView(enter) {
        if (enter===(previousView!==null)) return;
        const view=enter?'NOTE':previousView;
        previousView=enter?selectedViewOpt:null;
        if (selectedViewOpt!==view) document.querySelector('.guide-row .view-btn[data-val="'+view+'"]').click();
    }
    function configure() {
        const m=mode();
        if (lastMode!==m) {
            if (Object.hasOwn(movementByMode,lastMode)) movementByMode[lastMode]=val('move');
            if (Object.hasOwn(movementByMode,m)) {
                for (const o of ui('move').options) {
                    if (E.isDiagonal(o.value)) o.hidden=(m==='move')!==(o.value==='diagonal');
                }
                ui('move').value=movementByMode[m];
            }
        }
        targetView(m==='target');
        if(lastMode!==m) {
            if (labels[lastMode]) levelMemory[lastMode]=val('level');
            if (labels[m]) {
                ui('level').replaceChildren(...labels[m].map((l,i)=>opt(i+1,(i+1)+' · '+l)));
                ui('level').value=levelMemory[m];
            }
            ui('source').replaceChildren(...(quiz()?[opt('touch','지판 터치'),opt('guitar','기타 단음'),opt('self','직접 확인')]:
                [opt('self','채점 없이 연주'),...(m==='move'?[]:[opt('touch','지판 터치'),opt('guitar','기타 단음')])]));
            if (['move','combo'].includes(m)) {ui('lo').value=1;ui('hi').value=15;}
            lastMode=m;
        }
        for(const label of panel.querySelectorAll('[data-for]')) {
            const tags=label.dataset.for.split(' ');
            label.hidden=!tags.some(t=>[m,'all',quiz()?'quiz':'band'].includes(t));
        }
        const ringOption=ui('hints').querySelector('[value=ring]');
        ringOption.disabled=m==='move';
        if (ringOption.disabled && val('hints')==='ring') ui('hints').value='full';
        const moving=['move','combo'].includes(m);
        ui('range2').hidden=!(moving && val('move')==='custom');
        if (diagonal() || (moving && val('move')==='forms')) ui('range').hidden=true;

        ui('delay').hidden=quiz() || !byMic();
        ui('lead').hidden=quiz() || manual() || ui('alternate').checked || !['change','1','13'].includes(val('beats'));
        ui('limit').options[0].disabled=m==='notes'&&val('level')==='6';
        if (ui('limit').options[0].disabled && val('limit')==='0') ui('limit').value=3;
        let help=descriptions[m];
        if (diagonal()) {
            help={
                move:'시작 위치를 선택하세요. 선택한 마디 수마다 옆 포지션으로 이동하고 끝에서 되돌아옵니다.',
                combo:'대각선을 옮기며 지정된 박자에 현재 코드의 목표음을 짚으세요.'
            }[m];
            if (val('hints')==='full') help+=' 얇은 테두리는 현재 코드톤입니다.';
            if (m!=='move') help+=' 선택한 음계 안에 목표음이 없으면 쉽니다.';
        }
        if (!quiz() && m!=='move') {
            if (ui('alternate').checked) help+=' 첫 마디는 자유, 둘째 마디는 목표입니다.';
            if (val('hints')!=='off') help+=' 과녁은 목표 2박 전에 돌기 시작합니다.';
        }
        if (byMic()) help+=' 상단 기타 입력을 켜세요.'+(m==='target'?'':' 단음의 높이만 판정하므로 줄은 직접 확인하세요.')+
            (quiz()?' 음 사이를 끊어 주세요.':' 헤드폰을 사용하고 반복음은 소리를 끊어 주세요.');
        if (m==='notes' && val('direction')!=='find' && byMic()) help+=' 음이름 문제는 화면 보기로 답합니다.';
        if (!quiz() && !manual()) help+=' 허용 오차는 한 박의 ±36%이며 최대 ±220ms입니다.';
        set('help',help);
        set('brief',quiz()?'오늘의 연습  ·  '+val('count')+'문제':'현재 코드 진행과 BPM 사용');
        set('go','시작');
        document.body.classList.toggle('tr-quiz',quiz());
        document.body.classList.toggle('tr-band',!quiz());
        document.body.classList.toggle('tr-position',m==='move');
        ui('stage').hidden=true;
        notice();
        preview();
    }
    function open() {
        if (running()) stopSequence();
        panel.hidden=false;
        toggle.setAttribute('aria-expanded','true');
        options(true);
        configure();
        if (!writable) notice('브라우저 저장이 제한되었습니다. 훈련 기록은 내보내기로 보관하세요.');
    }
    function close() {
        if (active) stop();
        clearPath();
        panel.hidden=true;
        targetView(false);
        toggle.setAttribute('aria-expanded','false');
        document.body.classList.remove('tr-quiz','tr-band','tr-position');
        toggle.focus({preventScroll:true});
    }
    toggle.onclick=()=>on()?close():open();
    ui('exit').onclick=close;
    ui('mode').onchange=()=>{
        if (running()) stopSequence();
        configure();
        options(true);
        const rect=panel.getBoundingClientRect();
        if (rect.top<0 || rect.bottom>innerHeight) panel.scrollIntoView({block:'nearest'});
    };
    ui('config').onchange=e=>{
        if (e.target===ui('move')) {
            if (val('move')==='custom'||val('move')==='octaves') {ui('lo').value=1;ui('hi').value=5;}
            else {ui('lo').value=1;ui('hi').value=15;}
        }
        configure();
    };
    ui('go').onclick=()=>{
        if (active) return stop();
        if (quiz()) startQuiz();
        else playButton.click();
    };
    function checkSource() {
        if(byMic() && !guitarInput.ready()) {
            notice('상단의 기타 입력을 연결한 뒤 시작하거나 입력 방식을 바꿔 주세요.');
            return false;
        }
        return true;
    }
    function start() {
        clearPath();
        sessionStart=performance.now();
        active={mode:mode(),date:Date.now(),duration:0,rows:[]};
        notice();
        options(false);
        for(const k of ['options','mode','log']) ui(k).disabled=true;
        set('go','종료');
        ui('stage').hidden=false;
        ui('track').hidden=quiz();
        ui('answers').hidden=true;
        ui('time').hidden=true;
        ui('actions').replaceChildren();
        for (const k of ['score','counter','detail','prompt']) set(k,'');
        document.body.classList.add('tr-live');
        snapshot=[...fretboardEl.querySelectorAll('td[data-f]')].map(td=>[td,td.title]);
        for (const [td] of snapshot) td.removeAttribute('title');
        const top=panel.getBoundingClientRect().top, bottom=wrapper.getBoundingClientRect().bottom;
        if (top<0 || (!diagonal() && bottom>innerHeight)) panel.scrollIntoView({block:'start'});
    }
    function record(to,ok,ms,id='',degree='',offset=null) {
        const {s,f,midi}=to;
        const r={s,f,midi,id,degree,ms:Math.round(ms),ok,offset};
        if (s===null) r.pc=to.pc;
        active.rows.push(r);
        if (active.rows.length>2000) active.rows.shift();
        if (id) reviews[id]=E.review(reviews[id],ok,r.ms);
        showScore();
    }
    function showScore() {
        const rows=active.rows;
        set('score', rows.length ? rows.filter(r=>r.ok).length+' / '+rows.length+'　'+percent(rows):'');
    }
    function stop() {
        if (!quiz() && progression.playing) stopSequence();
        else finish();
    }
    function finish() {
        if (!active) return;
        cancelAnimationFrame(frame);
        clearTimeout(autoNext);
        answered=true;
        active.duration=Math.round(performance.now()-sessionStart);
        if (active.rows.length || (!quiz() && active.duration>=1000)) {
            db.sessions.push(active);
            db.sessions=db.sessions.slice(-500);
            persist();
        }
        const rows=active.rows;
        set('counter','훈련 결과');
        set('prompt',seconds(active.duration)+' 연습'+(rows.length?'　'+rows.filter(r=>r.ok).length+' / '+rows.length+' 성공':''));
        set('score',rows.length?percent(rows):'');
        const stats=metrics(rows);
        const missed=rows.filter(r=>!r.ok);
        const slow=rows.filter(r=>r.ok && r.ms>=3000);
        const weak=[...new Set([...missed,...slow].map(p=>p.s===null?pcName(p):pointName(p)))].slice(0,3);
        const summary=(quiz()?stats[1]:stats[3]).join(' ');
        set('detail',rows.length ? summary+(weak.length?'　다시 연습할 위치　'+weak.join(' · '):''):'조건을 조정하거나 다시 시작하세요.');
        ui('answers').hidden=ui('track').hidden=ui('time').hidden=true;
        ui('actions').replaceChildren();
        for(const k of ['options','mode','log']) ui(k).disabled=false;
        set('go','다시 시작');
        document.body.classList.remove('tr-live');
        clearPath();
        for (const [td,title] of snapshot) td.title=title;
        active=card=timed=cache=snapshot=null;
    }


    const wrapper=fretboardEl.closest('.table-wrapper');
    const clearMarks=()=>{
        for (const elem of fretboardEl.querySelectorAll('.tr-dot,.tr-ring')) elem.remove();
        for (const elem of fretboardEl.querySelectorAll('[data-tr]')) delete elem.dataset.tr;
    };
    function mark(p,label,kind) {
        const dot=node('span',label,'tr-dot '+kind);
        cellAt(p).append(dot);
        return dot;
    }
    function focusRange(lo,hi,force=false) {
        if (wrapper.clientWidth>=wrapper.scrollWidth) return;
        const first=cellAt({s:0,f:lo}), last=cellAt({s:0,f:hi});
        const start=first.offsetLeft, end=last.offsetLeft+last.offsetWidth;
        const sticky=fretboardEl.rows[0].cells[0].offsetWidth;
        if (force || start<wrapper.scrollLeft+sticky || end>wrapper.scrollLeft+wrapper.clientWidth)
            wrapper.scrollLeft=(start+end-wrapper.clientWidth-sticky)/2;
    }
    function action(text,click,primary=false) {
        const btn=node('button',text,primary?'tr-primary':'');
        btn.type='button';
        btn.onclick=click;
        ui('actions').append(btn);
        return btn;
    }
    function disconnect() {
        if (!active || !byMic()) return;
        stop();
        notice('기타 입력 연결이 끊겨 훈련을 마쳤습니다.');
    }
    function startQuiz() {
        if(!checkSource()) return;
        pack=E.deck(openStringMidi,{mode:mode(),span:val('span').replace('–','-'),level:val('level'),
            jump:val('jump'),direction:val('direction'),anchor:val('anchor')});
        if(!pack.length) return notice('이 줄과 튜닝에서 가능한 문제가 없습니다. 범위나 이동 방식을 바꿔 주세요.');
        let weakCount=0;
        if(ui('weak').checked) {
            const weak=pack.filter(c=>reviews[c.id] && (reviews[c.id].slow>=3000 || reviews[c.id].hit<reviews[c.id].n));
            weakCount=weak.length;
            if (weakCount) pack=weak;
        }
        if(running()) stopSequence();
        stopAllGuitarNotes();
        trackPitch(null);
        recent=[];
        start();
        const reviewText=ui('weak').checked ? (weakCount?' · 취약 '+weakCount+'문제':' · 취약 기록 없음, 전체 연습'):'';
        set('brief',val('span')+'프렛　·　'+ui('source').selectedOptions[0].text+reviewText);
        ask();
    }
    function ask() {
        if (!active || !quiz()) return;
        clearTimeout(autoNext);
        cancelAnimationFrame(frame);
        if (active.rows.length>=+val('count')) return finish();
        answered=false;
        card=E.choose(pack,reviews,recent);
        const {to,from,type,degree,id}=card;
        recent=[...recent,id].slice(-Math.min(2,Math.max(1,pack.length-1)));
        clearMarks();
        const [lo,hi]=val('span').split('–').map(Number);
        for(let f=lo;f<=hi;f++) fretboardEl.rows[0].cells[f+1].dataset.tr='visible';
        for (const p of E.board(openStringMidi,lo,hi)) cellAt(p).dataset.tr= p.s===to.s?'string':'zone';
        fretboardEl.rows[to.s+1].cells[0].dataset.tr='label';
        set('counter',(active.rows.length+1)+' / '+val('count'));
        const read=type==='read';
        const str=(to.s+1)+'번줄';
        const cue = {up:'한 옥타브 위',down:'한 옥타브 아래',same:'같은 높이',trace:'같은 음이름',interval:degree+'도'};
        let question,detail;
        if(read) {
            question=pointName(to)+'의 음이름은?';
            detail='물음표의 음을 아래에서 고르세요.';
            mark(to,'?','tr-ask');
            focusRange(to.f,to.f);
        } else if (from) {
            const hideRoot = type==='interval' && +val('level')>=3;
            question=(hideRoot ? 'R' : pitch(from))+'에서 '+cue[type]+'　→　'+str;
            detail='출발 '+pointName(from)+'　·　'+(degree==='1'?'옥타브 위 근음':degree?'위로 센 음정':'도착할 줄을 확인하세요.');
            mark(from,type==='interval'?'R':pcName(from),'tr-origin');
            focusRange(from.f,from.f);
        } else {
            const flat=chromaticScaleFlats[to.pc];
            const name=pcName(to)+(flat.includes('b')?' / '+musicSpelling(flat):'');
            question=str+'에서 '+name+' 찾기';
            detail='밝은 줄에서 해당 음을 찾으세요.';
            focusRange(lo,lo);
        }
        set('prompt',question);
        set('detail',(manual()?'직접 짚어 본 뒤 정답을 확인하세요.':detail)+(byMic()&&!read?'　단음 입력 대기 중':''));
        ui('actions').replaceChildren();
        ui('answers').replaceChildren();
        ui('answers').hidden=!read||manual();
        if (read && !manual()) {
            const pcs=[1,2,4].includes(+val('level'))?E.natural:[...E.chromatic.keys()];
            for(const k of pcs) {
                const b=node('button',musicSpelling(chromaticScale[k]));
                if (!E.natural.includes(k)) b.append(node('small',musicSpelling(chromaticScaleFlats[k])));
                b.onclick=()=>answer(k===to.pc,k===to.pc?'':'선택 '+musicSpelling(chromaticScale[k]));
                ui('answers').append(b);
            }
        }
        action(manual()?'정답 확인':'모르겠어요',()=>manual()?reveal():answer(false,'복습 예약'),manual());
        const limit=+val('limit')*1000;
        ui('time').hidden=!limit;
        askedAt=performance.now();
        if (limit) {
            const step=()=>{
                const left=1-(performance.now()-askedAt)/limit;
                ui('time').firstElementChild.style.transform='scaleX('+Math.max(0,left)+')';
                if (left>0) frame=requestAnimationFrame(step);
                else answer(false,'시간 초과',limit);
            };
            step();
        }
    }
    function reveal() {
        if (answered) return;
        const ms=performance.now()-askedAt;
        cancelAnimationFrame(frame);
        ui('time').hidden=true;
        ui('actions').replaceChildren();
        set('detail','정답　'+fullName(card.to));
        mark(card.to,pcName(card.to),'tr-correct');
        focusRange(card.to.f,card.to.f);
        action('다시 연습',()=>answer(false,'직접 확인',ms));
        action('맞혔어요',()=>answer(true,'직접 확인',ms),true);
    }
    function answer(ok,feedback='',elapsed=performance.now()-askedAt) {
        if (!card || answered) return;
        answered=true;
        cancelAnimationFrame(frame);
        ui('time').hidden=true;
        const {to,id,degree}=card;
        record(to,ok,elapsed,id,degree);
        ui('actions').replaceChildren();
        ui('answers').hidden=true;
        const td=cellAt(to);
        td.querySelector('.tr-dot')?.remove();
        mark(to,pcName(to),'tr-correct');
        focusRange(to.f,to.f);
        set('detail',(ok?'정답　':'다시 연습　')+fullName(to)+'　·　'+seconds(elapsed)+(feedback?'　·　'+feedback:''));
        const end=active.rows.length>=+val('count');
        action(end?'결과 보기':'다음 문제',ask,true);
        if (ok && ui('auto').checked && !end) autoNext=setTimeout(ask,1150);
    }

    function input(midi,p=null) {
        if (!active || manual()) return;
        if (byMic() ? p!==null : p===null) return;
        if (!quiz()) return hitTarget(midi,p);
        if (!card || answered || card.type==='read') return;
        if(byMic() && performance.now()-askedAt<160) return;
        const correct=p ? E.loc(card.to)===E.loc(p) : midi===card.to.midi;
        if (!correct && p) mark(p,'×','tr-wrong');
        answer(correct,correct?'':'입력 '+noteWithOctave(chromaticScale[midi%12],midi));
    }

    // 터치 스크롤을 답안으로 처리하지 않도록 퀴즈는 click, 실시간 연주는 pointerdown.
    const coord = td=>({s:+td.dataset.s,f:+td.dataset.f});
    fretboardEl.addEventListener('pointerdown',e=>{
        if (!active) return;
        const td=e.target.closest('td[data-f]');
        if (!td) return;
        if (quiz()) { e.stopPropagation(); return; }
        if (e.isPrimary && !e.button) {
            const p=coord(td);
            input(openStringMidi[p.s]+p.f,p);
        }
    },true);
    fretboardEl.addEventListener('click',e=>{
        if(!active || !quiz() || byMic() || manual() || answered || card?.type==='read') return;
        const td=e.target.closest('td[data-f]');
        if(!td?.dataset.tr) return;
        const p=coord(td),midi=openStringMidi[p.s]+p.f;
        input(midi,p);
        playPreview([midi],null);
    });


    function formRegions(cells,root) {
        if (!supportsCagedForms()) return [];
        const family=currentScale.includes('Minor')?'Minor':'Major';
        const shapes=currentScale.includes('Pentatonic')?pentatonicShapes:diatonicShapes;
        const zones=[];
        for(const [name,anchor] of Object.entries(pentaRootOffsets[family])) {
            const shape=shapes[formToPentaShapeMap[family][name]];
            const start=E.mod(root-openStringMidi[anchor.s]-anchor.off);
            const end=Math.max(...shape.frets.map(r=>r[1]));
            const lo=start;
            const points=cells.filter(p=>p.f>=lo+shape.frets[p.s][0] && p.f<=lo+shape.frets[p.s][1]);
            zones.push({points,lo,hi:lo+end,label:name+'폼 '+lo+'–'+(lo+end)+'프렛'});
        }
        return zones.sort((a,b)=>a.lo-b.lo);
    }
    function bandSettings() {
        const cfg={mode:mode(),beats:val('beats'),tones:val('tones'),alternate:ui('alternate').checked,
            lo:+val('lo'),hi:+val('hi'),lo2:+val('lo2'),hi2:+val('hi2'),bars:+val('bars'),
            move:movement(),startAnchor,seed:Math.floor(Math.random()*1e8),
            lag:byMic()?Math.min(250,Math.max(0,+val('latency')||0))/1000:0};
        return cfg;
    }
    function zonesFor(cfg,chords=displayedChords) {
        cfg.tonic=chords[0].midi[0];
        cfg.minor=currentScale.includes('Minor');
        const cells=E.board(openStringMidi);
        const zones=E.regions(cells,scaleIntervals[currentScale],cfg,cfg.move==='forms'?formRegions(cells,cfg.tonic):[]);
        for (const z of zones) {
            if (z.anchor) z.label+=' '+musicSpelling(chords[cfg.minor?2:0].root)+' 기준';
        }
        return zones;
    }
    const noPath='현재 튜닝에서 이동할 대각선이 부족합니다. 다른 운지나 튜닝을 선택하세요.';
    function clearPath() {
        document.body.classList.remove('tr-diagonal','tr-whole');
        ui('path').hidden=true;
        clearMarks();
    }
    function showPositions(zones,zone) {
        const group=ui('positions');
        group.hidden=mode()!=='move';
        group.replaceChildren();
        if (group.hidden) return;
        const title=active?'현재 위치':'시작 위치';
        group.setAttribute('aria-label',title);
        group.append(node('span',title,'tr-position-title'));
        for (const z of zones) {
            const item=node(active?'span':'button',(z.anchor.s+1)+'번줄 '+z.anchor.f+'F','tr-position-item');
            item.dataset.anchor=E.loc(z.anchor);
            if (active) item.setAttribute('aria-current',z===zone?'step':'false');
            else {
                item.type='button';
                item.setAttribute('aria-pressed',String(z===zone));
                item.onclick=()=>{
                    startAnchor=E.loc(z.anchor);
                    preview();
                    group.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
                };
            }
            group.append(item);
        }
    }
    function showPath(zones,zone) {
        document.body.classList.add('tr-diagonal');
        ui('path').hidden=false;
        const minor=currentScale.includes('Minor'), name=musicSpelling(currentRoot);
        const major=musicSpelling(scalePitch(zone.anchor.midi).name);
        set('key',name+(minor?' 마이너':' 메이저')+(currentScale.includes('Pentatonic')?' 펜타토닉':''));
        set('tonic','으뜸음 '+name);
        ui('penta').hidden=mode()!=='move';
        ui('others').hidden=mode()==='move' && currentScale.includes('Pentatonic');
        set('anchor-info',minor ? major+' 메이저와 같은 운지' : '');
        showPositions(zones,zone);
    }
    function preview() {
        if (!on() || active || !ui('stage').hidden) return;
        if (mode()==='target') {
            clearPath();
            document.body.classList.add('tr-whole');
            const [zone]=zonesFor(bandSettings());
            set('brief',zone.label+' · 모든 옥타브');
            paintZone(zone,currentHarmony(),val('hints'));
            return;
        }
        document.body.classList.remove('tr-whole');
        if (!diagonal()) return clearPath();
        const cfg=bandSettings(), zones=zonesFor(cfg);
        if (!zones.length) {
            clearPath();
            set('brief',noPath);
            return;
        }
        const zone=E.positionAt(cfg,zones,0);
        showPath(zones,zone);
        set('brief',mode()==='move'?zones.length+'개 포지션 왕복  ·  '+zone.label:'시작 위치  ·  '+zone.label);
        paintZone(zone,currentHarmony(),'full');
        focusRange(zone.lo,zone.hi,true);
    }
    function ready() {
        if (!on() || active) return true;
        if (quiz() || !checkSource()) return false;
        const cfg=bandSettings();
        let msg='';
        if (cfg.mode==='target') return true;
        if (E.isDiagonal(cfg.move)) {
            if (!zonesFor(cfg).length) msg=noPath;
        } else if (cfg.move==='forms' && !supportsCagedForms()) msg='현재 튜닝에서는 폼 이동을 쓸 수 없습니다. 인접 왕복을 선택하세요.';
        else if(cfg.move!=='forms' && (cfg.hi-cfg.lo<3 || (cfg.move==='custom' && cfg.hi2-cfg.lo2<3)))
            msg='각 연주 영역은 4개 이상의 프렛을 포함해야 합니다.';
        else if(cfg.move==='octaves' && cfg.hi>12) msg='옥타브 이동은 시작 영역이 12프렛 이하여야 합니다.';
        else if(cfg.move==='custom' && cfg.lo===cfg.lo2 && cfg.hi===cfg.hi2) msg='두 영역을 다르게 지정하세요.';
        else if(zonesFor(cfg).length<2) msg='이동 가능한 영역이 부족합니다. 프렛 범위를 넓혀 주세요.';
        if (msg) { options(true); notice(msg); return false; }
        return true;
    }
    function begin(beat) {
        if(!on() || quiz()) return;
        if (!active) start();
        const cfg=bandSettings();
        timed={cfg, zones:zonesFor(cfg), startBar:Math.floor(beat/4), floor:beat, pass:0, last:-Infinity,
            queue:[], beat:null, cues:[], scale:currentScale, root:currentRoot};
        cache=null;
        if (cfg.mode==='target') document.body.classList.add('tr-whole');
        if (E.isDiagonal(cfg.move)) showPath(timed.zones,E.positionAt(cfg,timed.zones,0));
        set('brief',ui('source').selectedOptions[0].text+'  ·  '+(mode()==='move'?'영역 이동':ui('beats').selectedOptions[0].text+' 공략'));
        set('detail',manual()?'과녁이 2박 동안 좁아집니다. 중심이 빨갛게 빛날 때 연주하세요.':'목표 박자에 지정된 '+(byMic()?'높이의 음을 연주하세요.':'위치를 누르세요.'));
        if(mode()==='move') set('detail',E.isDiagonal(cfg.move)?
            '으뜸음을 찾고 짧은 멜로디를 다음 대각선으로 연결하세요.':'밝은 영역을 따라 연주하고 다음 위치로 연결하세요.');
        else if(val('hints')==='off' && manual()) set('detail','문장과 반주를 따라 목표음에 도착하세요.');
        if (cfg.mode==='target') set('detail',val('hints')==='off'?'목표음의 줄과 옥타브는 자유입니다.':
            '2박 뒤 과녁이 빨갛게 빛날 때 한 곳만 '+(val('source')==='touch'?'누르세요.':'연주하세요.'));
    }
    function advance() {
        if(!timed) return;
        timed.pass+=stage.to-stage.from+1;
        timed.floor=stage.from*4;
        for (const a of timed.queue) a.n+=timed.floor-clock.until;
        timed.forecast=null;
        timed.last=-Infinity;
        cache=null;
    }
    function resync(pos) {
        if (!timed) return;
        timed.last=-Infinity;
        timed.floor=Math.max(clock.first,Math.ceil(pos-.001));
        timed.queue=[];
        timed.forecast=null;
        cache=null;
    }
    function itemAt(n) {
        if (n<clock.first || (n>=clock.until && !progression.repeat)) return null;
        const {pass,startBar}=timed;
        let {cfg,zones}=timed;
        const b=chartBeat(n);
        let step=stepAt(b);
        if (!step) return null;
        // 반복 경계의 첫 목표도 2박 전부터 실제로 연주할 조와 운지로 예고한다.
        const change=+el('key-step').value;
        if (change && n>=clock.until) {
            if (n>=clock.until+(stage.to-stage.from+1)*4) return null;
            if (!timed.forecast) {
                const {chords}=nextPassHarmony(change);
                const next={...cfg};
                timed.forecast={chords,cfg:next,zones:zonesFor(next,chords)};
            }
            ({cfg,zones}=timed.forecast);
            if (!zones.length) return null;
            step={...step,chord:resolveChord(step.code,timed.forecast.chords)};
        }
        const bar=Math.max(0,Math.floor(n/4)+pass-startBar);
        return {...E.plan(cfg,zones,step,bar,n%4), n, bar, step, tonic:cfg.tonic};
    }
    function queueNear(n) {
        const t=timed;
        // 시각 예고와 별개로 채점 허용 시간은 원래의 정박 전후로 유지한다.
        for (let i=Math.max(n,t.floor); i<=n+1; i++) {
            if (i<=t.last) continue;
            const a=itemAt(i);
            if (!a) continue;
            if (a.point && !manual()) {
                const when=beatTime(i), tolerance=Math.min(.22,period()*.36);
                if (when+tolerance+t.cfg.lag>=audioCtx.currentTime && !t.queue.some(q=>Math.abs(q.when-when)<.001))
                    t.queue.push({...a,when,tolerance});
            }
            t.last=i;
        }
    }
    function hitTarget(midi,p) {
        if (!timed || !progression.playing) return;
        const time=audioCtx.currentTime-timed.cfg.lag;
        const hit=timed.queue.find(a=>!a.done && Math.abs(time-a.when)<=a.tolerance && E.matches(a,midi,p));
        if (!hit) return;
        hit.done=true;
        const delta=Math.round((time-hit.when)*1000);
        const played=hit.zone.whole ? {s:p?.s??null,f:p?.f??null,midi,pc:hit.point.pc} : hit.point;
        record(played,true,0,'',hit.role,delta);
        const name=hit.zone.whole && p ? pointName(p)+' · '+goalPitch(hit) : goalName(hit);
        set('detail','적중  ·  '+name+'  ·  '+(delta>0?'+':'')+delta+' ms');
    }
    function expireTargets() {
        const now=audioCtx.currentTime-timed.cfg.lag;
        while(timed.queue.length && now>timed.queue[0].when+timed.queue[0].tolerance) {
            const a=timed.queue.shift();
            if (!a.done) {
                record(a.zone.whole?{s:null,f:null,midi:null,pc:a.point.pc}:a.point,false,0,'',a.role);
                set('detail','놓친 목표  ·  '+goalName(a)+'  ·  '+a.role+'도');
            }
        }
    }
    function writeTrack(n) {
        const track=ui('track'),start=Math.floor(n/4)*4;
        const dots=[];
        for (let i=0;i<8;i++) {
            const beat=start+i, a=itemAt(beat);
            const box=node('div',null,beat===n?'tr-now':'');
            box.append(node('small',i%4+1));
            const note=a?.point;
            if (note) box.classList.add('tr-due');
            const text=note ? goalPitch(a) : a?.rest?'쉼': a && (!i || i===4 || beat%4===a.step.beat) ?
                (a.free && mode()!=='move'?'자유':chordLabel(a.step.chord)):'';
            box.append(node('b',text));
            if (a) box.title=chordLabel(a.step.chord)+(note?' · '+goalName(a):'');
            dots.push(box);
        }
        track.replaceChildren(...dots);
        timed.cursor=dots[n%4];
    }
    function paintZone(zone,chord,hint,upcoming) {
        clearMarks();
        const moving=mode()==='move';
        const penta=scaleIntervals[currentScale.includes('Minor')?'Minor Pentatonic':'Major Pentatonic'];
        if (zone.anchor) {
            // 작은 화면에서도 한 대각선이 통째로 보이도록 필요한 프렛만 남긴다.
            for (let f=zone.lo;f<=zone.hi;f++) {
                for (let s=0;s<6;s++) cellAt({s,f}).dataset.tr='gap';
            }
        } else if(upcoming && upcoming.zone!==zone) {
            for(const p of upcoming.zone.points) cellAt(p).dataset.tr='next';
        }
        for(const p of zone.points) {
            if (!zone.whole) cellAt(p).dataset.tr='zone';
            if (hint==='off' || hint==='ring') continue;
            const k=chord.midi.findIndex(m=>m%12===p.pc);
            const scale=scalePitch(p.midi);
            if(k<0 && (!scale || hint==='less')) continue;
            const role=chord.intervals[k];
            const name=musicSpelling(zone.anchor ? scale.name : k>=0?chord.tones[k]:scale.name);
            const label=selectedViewOpt==='NOTE'?name:
                selectedViewOpt==='INTERVAL'?(scale?.interval||name):role||name;
            const dot=mark(p,label,'tr-tone');
            if (zone.anchor || moving) {
                const interval=E.mod(p.midi-tonic());
                dot.dataset.tint=interval===0?'tonic':moving && penta[interval]?'penta':'path';
                if (k>=0) dot.classList.add('tr-member');
            } else dot.dataset.tint=k>=0?tint(role):'scale';
        }
        if (!zone.whole) for(let f=zone.lo;f<=zone.hi;f++) fretboardEl.rows[0].cells[f+1].dataset.tr='label';
    }
    const roleInKey=goal=>scaleIntervals[currentScale.includes('Minor')?'Minor Scale':'Major Scale']
        [E.mod(goal.point.midi-goal.tonic)];
    function drawZone(a,upcoming,goals) {
        const {zone,step:{chord}}=a;
        const hint=val('hints');
        paintZone(zone,chord,hint,upcoming);
        if (!zone.whole && timed.visible!==zone) {
            focusRange(zone.lo,zone.hi,true);
            timed.visible=zone;
        }
        timed.cues=[];
        if (!goals.length || hint==='off') return;
        const seen=new Set();
        // 같은 박의 모든 옥타브는 하나의 채점 항목과 같은 반주 시계를 공유한다.
        for (const goal of goals) for (const p of goal.targets || [goal.point]) {
            const td=cellAt(p);
            if (zone.anchor && (p.f<zone.lo || p.f>zone.hi)) {
                // 모바일에서는 다음 운지의 목표 프렛만 별도 열로 미리 표시한다.
                for (const row of fretboardEl.rows) row.cells[p.f+1].dataset.tr='cue';
            }
            if (!seen.has(td) && !(zone.whole && td.querySelector('.tr-dot'))) {
                const base=td.querySelector('.tr-dot') || mark(p,'','tr-tone');
                base.dataset.tint=zone.anchor ? (p.pc===E.mod(goal.tonic)?'tonic':'path') : tint(goal.role);
                const name=musicSpelling(goal.chord.tones[goal.k]);
                base.textContent=selectedViewOpt==='INTERVAL' ? roleInKey(goal)||name :
                    selectedViewOpt==='NOTE'?name:goal.role;
                seen.add(td);
            }
            const ring=node('span',null,'tr-ring');
            ring.setAttribute('aria-hidden','true');
            const dial=node('span',null,'tr-dial');
            dial.append(node('i'),node('i'));
            ring.append(dial);
            td.append(ring);
            timed.cues.push({ring,n:goal.n,goal});
        }
        if (zone.whole) return;
        const frets=goals.map(g=>g.point.f);
        focusRange(Math.min(...frets),Math.max(...frets));
    }
    function animateCues(cues,pos) {
        for (const {ring,n} of cues) {
            const phase=E.cuePhase(n-pos);
            if (!phase) continue;
            ring.style.setProperty('--angle',phase.rotation+'deg');
            ring.style.setProperty('--zoom',phase.size);
            ring.style.setProperty('--pulse',phase.pulse);
            ring.classList.toggle('tr-land',phase.landed);
        }
    }
    function waitingForCue(n) {
        return timed?.cues.some(c=>c.n===n && !c.ring.classList.contains('tr-land'));
    }
    function goalText(goal,nextBar) {
        const scaleRole=roleInKey(goal);
        let text='  →  '+(nextBar?'다음 마디 ':'')+chordLabel(goal.chord)+' '+(goal.n%4+1)+'박  ·  '+goalPitch(goal);
        text+=' (코드 '+goal.role+'도'+(selectedViewOpt==='INTERVAL' && scaleRole && scaleRole!==goal.role?' / 조성 '+scaleRole+'도':'')+')';
        if (!goal.zone.whole && val('hints')!=='off') text+='  ·  '+pointName(goal.point);
        return text;
    }
    function describe(n,a,pos) {
        const t=timed;
        const endBar=Math.floor(n/4)*4+4;
        const next=itemAt(endBar);
        const turn=a.bar%t.cfg.bars;
        const nextZone=t.zones.length<2?null:itemAt(endBar+(t.cfg.bars-turn-1)*4);
        const isCount=n<clock.first;
        const goals=[];
        if(mode()!=='move') {
            for(let i=Math.max(n,clock.first); i<=n+E.leadBeats; i++) {
                if (!E.cuePhase(i-pos)) continue;
                const at=i===n?a:itemAt(i);
                if (at?.point) goals.push(at);
            }
        }
        const goal=goals[0];
        t.landing=goal?.n===n;
        let prompt;
        if (isCount) prompt='준비  ·  '+(clock.first-n)+'박';
        else if (mode()==='move') prompt=nextZone?'자유 연주　·　'+(t.cfg.bars-turn)+'마디 후 이동':'자유 연주';
        else if (a.rest) prompt=a.reason==='chord'?'쉼  ·  현재 코드에 해당 도수가 없습니다':
            a.zone.anchor?'쉼  ·  목표음이 선택한 음계 밖에 있습니다':'쉼  ·  이 영역에 목표음이 없습니다';
        else if (a.free) prompt='자유 연주';
        else prompt=goal?.n===n?'지금':'준비';
        if (goal) prompt+=goalText(goal,!isCount && goal.n>=endBar);
        else if (!a.free && !a.rest && !isCount) prompt='자유 연주';
        set('counter',a.zone.label);
        if (mode()==='move' && a.zone.anchor && t.visible!==a.zone) {
            for (const item of ui('positions').querySelectorAll('[data-anchor]'))
                item.setAttribute('aria-current',item.dataset.anchor===E.loc(a.zone.anchor)?'step':'false');
        }
        set('prompt',prompt);
        if (nextZone) set('brief',(nextZone.zone.lo<a.zone.lo?'← ':'→ ')+'다음 '+nextZone.zone.label);
        else if (!next && !progression.repeat) set('brief','마지막 마디');
        else if (t.zones.length>1) set('brief','다음 반복 준비');
        if (mode()==='move' && a.zone.anchor && val('hints')==='full') {
            const pair=nextZone && E.bridge(a.zone,nextZone.zone,t.cfg.tonic);
            set('detail',pair ? '같은 '+noteWithOctave(currentRoot,pair[0].midi)+'로 연결　'+
                pointName(pair[0])+' → '+pointName(pair[1]) : '주황색 으뜸음에서 멜로디를 마무리하세요.');
        }
        writeTrack(isCount?clock.first:n);
        if(isCount) t.cursor=null;
        const key=[a.zone.label,a.step.index,goals.map(g=>g.n).join(','),nextZone?.zone.label,isCount].join('/');
        if(cache!==key) {
            drawZone(a,nextZone,goals);
            cache=key;
        }
        if ((a.zone.anchor || a.zone.whole) && !t.fitted) {
            t.fitted=true;
            const bottom=wrapper.getBoundingClientRect().bottom;
            if (bottom>innerHeight) {
                const available=Math.max(0,panel.getBoundingClientRect().top);
                window.scrollBy(0,Math.min(available,bottom-innerHeight+6));
            }
        }
    }
    function tick(pos) {
        const t=timed;
        if (!t) return;

        const n=Math.floor(pos);
        if (n>=clock.until && autoChange()) {
            if (clock.pending) {
                const arrival=t.cues.find(c=>c.n===clock.until);
                if (arrival) set('prompt','지금'+goalText(arrival.goal,false));
                animateCues(t.cues,pos);
            }
            return;
        }
        expireTargets();
        const a=itemAt(Math.max(clock.first,n));
        if (!a) return;
        queueNear(n);
        // 점등이 끝나는 프레임에 '지금' 안내와 운지 표시를 함께 갱신한다.
        if(t.beat!==n || cache===null || (t.landing && !E.cuePhase(n-pos))) {
            t.beat=n;
            describe(n,a,pos);
        }
        if (t.cursor) t.cursor.style.setProperty('--phase',String(Math.min(1,Math.max(0,pos-n))));
        animateCues(t.cues,pos);
    }
    function redraw() {
        if(!timed) return preview();
        if(timed.cfg.tonic!==tonic() || timed.scale!==currentScale || timed.root!==currentRoot) {
            timed.forecast=null;
            timed.zones=zonesFor(timed.cfg);
            if (E.isDiagonal(timed.cfg.move)) {
                if (!timed.zones.length) {
                    stopSequence();
                    notice(noPath);
                    return;
                }
                showPath(timed.zones,E.positionAt(timed.cfg,timed.zones,0));
                // 음계 변경 전에 준비했던 다음 박의 위치로 오채점하지 않는다.
                const beat=Math.floor(position());
                timed.queue=timed.queue.filter(a=>a.n<=beat);
                timed.last=Math.min(timed.last,beat);
            } else if (!timed.zones.length) {
                timed.zones=E.regions(E.board(openStringMidi),scaleIntervals[currentScale],{move:'fixed',lo:0,hi:24});
                notice('현재 음계에 맞는 이동 영역이 없어 전체 지판을 표시합니다.');
            }
            timed.scale=currentScale;
            timed.root=currentRoot;
        }
        cache=null;
    }
    document.addEventListener('visibilitychange',()=>{
        if(document.hidden && active) stop();
    });
    window.addEventListener('pagehide',()=>{if(active) stop();});
    toggle.hidden=false;
    // 첫 목표가 곡의 1·2박인 경우에도 필요한 만큼 앞에 준비 박을 붙인다.
    function leadIn(beat) {
        if (!on() || quiz() || mode()==='move' || ui('alternate').checked) return 0;
        if (!active && !ui('lead').hidden && ui('prep').checked) return 4;
        const beats=val('beats');
        for (let i=0;i<E.leadBeats;i++) {
            if (beats==='change' || beats.includes(String((beat+i)%4+1))) return E.leadBeats-i;
        }
        return 0;
    }
    return {begin,ready,leadIn,tick,waitingForCue,redraw,advance,resync,finish,disconnect,heard:midi=>input(midi),
        retune:()=>{if(active) stop();},blocksPlay:()=>on()&&quiz()};
})();
