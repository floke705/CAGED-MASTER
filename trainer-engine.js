// 훈련에 사용하는 지판 좌표는 내부적으로 0번부터 센다. s=0은 기타 1번줄.
const TrainerEngine = (() => {
    'use strict';
    const mod = (n, m = 12) => ((n % m) + m) % m;
    const chromatic = ['1', '♭2', '2', '♭3', '3', '4', '♯4', '5', '♭6', '6', '♭7', '7'];
    const natural = [0, 2, 4, 5, 7, 9, 11];
    const intervals = [[0,4,7], [0,2,4,7,9], natural, [...natural,3,8,10], [...chromatic.keys()]];
    const loc = p => p.s + '-' + p.f;
    function board(tuning, lo = 0, hi = 24) {
        return tuning.flatMap((open, s) => Array.from({length:hi-lo+1}, (_, i) => {
            const f = lo+i, midi = open+f;
            return {s, f, midi, pc:mod(midi)};
        }));
    }

    // 동일한 줄에서 12프렛 차이 나는 두 정답을 동시에 출제하지 않는다.
    function deck(tuning, cfg) {
        const [lo, hi] = cfg.span.split('-').map(Number);
        const cells = board(tuning,lo,hi), cards = [];
        const add = (type, to, from = null, degree = '') => {
            const id = [type,from ? loc(from) : 'x',loc(to),to.midi,degree].join('/');
            cards.push({id,type,from,to,degree});
        };
        const n = +cfg.level;
        if (cfg.mode === 'notes') {
            for (const p of cells) {
                if (p.s < (n === 1 ? 5 : n <= 3 ? 4 : 0)) continue;
                if ([1,2,4].includes(n) && !natural.includes(p.pc)) continue;
                if (cfg.direction !== 'read') add('find',p);
                if (cfg.direction !== 'find') add('read',p);
            }
        } else if (cfg.mode === 'octave') {
            for (const a of cells) for (const b of cells) {
                if (a.s === b.s) continue;
                const delta = b.midi-a.midi;
                if (cfg.jump === 'same' && !delta) add('same',b,a);
                if (cfg.jump === 'up' && delta === 12) add('up',b,a);
                if (cfg.jump === 'down' && delta === -12) add('down',b,a);
                if (cfg.jump === 'trace' && a.s >= 4 && !mod(delta)) add('trace',b,a);
            }
        } else {
            for (const a of cells) {
                if (a.s < 4 || (cfg.anchor !== 'both' && a.s+1 !== +cfg.anchor)) continue;
                for (const b of cells) {
                    const d = b.midi-a.midi;
                    if (d <= 0 || d > 12 || Math.abs(b.f-a.f)>4) continue;
                    if (intervals[n-1].includes(d%12)) add('interval',b,a,chromatic[d%12]);
                }
            }
        }
        return cards;
    }

    // 틀리거나 느렸던 카드를 우선하되, 직전 두 문제는 가능한 한 피한다.
    function choose(cards, reviews, recent, random = Math.random, now = Date.now()) {
        const pool = cards.length>recent.length ? cards.filter(c=>!recent.includes(c.id)) : cards;
        let total = 0;
        const weights = pool.map(c => {
            const r = reviews[c.id];
            const w = !r ? 1 : (now >= r.due ? 2 : .08) * (1+Math.min(5,r.slow/1500)+3*(1-r.hit/r.n));
            total += w;
            return w;
        });
        let pick = random()*total;
        return pool.find((_,i)=>(pick-=weights[i])<0) || pool.at(-1);
    }
    function review(prev, ok, ms, now=Date.now()) {
        const {n=0,hit=0,streak=0,slow=0} = prev || {};
        const next = ok && ms<3000 ? Math.min(streak+1,6) : 0;
        const delay = [0, 10, 60, 1440, 4320, 10080, 20160][next];
        return {n:n+1,hit:hit+Number(ok),streak:next,
            slow:Math.round(n ? slow*.65+ms*.35 : ms), due:now+delay*60000};
    }

    const isDiagonal = move => move==='diagonal' || move==='diag5' || move==='diag6';

    // 장조 기준 두 줄 한 묶음. 7-1-2-3-4 / 5-6을 한 옥타브씩 반복한다.
    // 실제 음높이로 찾으면 2번줄 보정과 드롭 튜닝도 함께 처리된다.
    function diagonals(cells, scale, cfg, string) {
        const major = mod(cfg.tonic + (cfg.minor ? 3 : 0));
        const moving = cfg.mode==='move';
        const starts = cells.filter(p => p.s===string-1 && p.pc===major && (moving || p.f>0));
        const rows = [[-1,0,2,4,5],[7,9]];
        const zones=[];
        for (const anchor of starts) {
            const points=[];
            let usable=true;
            for (let row=0; row<string && usable; row++) {
                const base=anchor.midi+12*Math.floor(row/2);
                for (const offset of rows[row%2]) {
                    const midi=base+offset;
                    const selected=scale[mod(midi-cfg.tonic)];
                    // 04는 첫 한 옥타브가 온전히 들어가는 위치를 공통으로 사용한다.
                    // 펜타토닉을 켜도 자리가 바뀌지 않게 장조 기준 1~8도로 검사한다.
                    const core=moving && midi>=anchor.midi && midi<=anchor.midi+12;
                    if (!selected && !core) continue;
                    const p=cells.find(c=>c.s===anchor.s-row && c.midi===midi);
                    if (!p && (core || !moving)) { usable=false; break; }
                    if (p && selected) points.push(p);
                }
            }
            if (!usable || !points.length) continue;
            const frets=points.map(p=>p.f);
            zones.push({anchor,points,lo:Math.min(...frets),hi:Math.max(...frets),
                label:string+'번줄 '+anchor.f+'F'});
            if (!moving) break; // 06은 기존의 두 완전한 대각선만 사용한다.
        }
        return zones;
    }
    // 다음 운지로 이동할 때 옥타브가 바뀌지 않는 공통 으뜸음을 안내한다.
    function bridge(from, to, tonic) {
        const roots=from.points.filter(p=>p.pc===mod(tonic));
        // 왕복 방향과 관계없이 같은 두 자리를 고른다.
        const center=(from.anchor.s===4 ? from : to).anchor.midi+12;
        roots.sort((a,b)=>Math.abs(a.midi-center)-Math.abs(b.midi-center));
        for (const p of roots) {
            const q=to.points.find(c=>c.midi===p.midi && c.s!==p.s);
            if (q) return [p,q];
        }
    }
    function regions(cells, scale, cfg, forms=[]) {
        // 05는 튜닝에 따른 전체 지판을 그대로 사용한다. 음계 밖의 코드톤도 포함한다.
        if (cfg.mode==='target') return [{lo:0,hi:24,points:cells,whole:true,label:'전체 지판 · 0–24F'}];
        if (isDiagonal(cfg.move)) {
            const order=cfg.move==='diag5' ? [5,6] : [6,5];
            const zones=order.flatMap(string=>diagonals(cells,scale,cfg,string));
            if (zones.length<2) return [];
            return cfg.mode==='move' ? zones.sort((a,b)=>a.anchor.f-b.anchor.f) : zones;
        }
        const range = (a,b) => cells.filter(p=>p.f>=a && p.f<=b);
        const box = (lo,hi) => ({lo,hi,points:range(lo,hi),label:lo+'–'+hi+'프렛'});
        const {move,lo,hi} = cfg;
        if (move === 'fixed') return [box(lo,hi)];
        let zones;
        if (move === 'forms') zones = forms;
        else if (move === 'custom') zones = [box(lo,hi),box(cfg.lo2,cfg.hi2)];
        else if (move === 'octaves') zones = [box(lo,hi),box(lo+12,hi+12)];
        else {
            const width = Math.min(5,hi-lo+1), last = hi-width+1;
            const starts = [];
            for (let f=lo; f<last; f+=3) starts.push(f);
            if (last-starts.at(-1)<2) starts.pop();
            starts.push(last);
            zones = starts.map(f=>box(f,f+width-1));
        }
        return zones.filter(z => {
            const usable = z.points.filter(p=>scale[mod(p.midi-cfg.tonic)]);
            return usable.length>=5 && new Set(usable.map(p=>p.pc)).size>=3;
        });
    }

    function hash(seed,n) {
        let v = Math.imul(seed+n,0x45d9f3b);
        v = Math.imul(v ^ v>>>16,0x45d9f3b);
        return (v ^ v>>>16)>>>0;
    }
    function regionIndex(turn, size, move, seed) {
        if (size<2) return 0;
        if (move==='adjacent') {
            const p = mod(turn,2*(size-1));
            return Math.min(p,2*(size-1)-p);
        }
        if (move==='random') {
            // 두 묶음을 번갈아 선택해 연속 중복 방지
            return (turn%2)+2*(hash(seed,turn)%Math.ceil((size-turn%2)/2));
        }
        return mod(turn,size);
    }

    // 시계 단위는 반주의 박. 프레임 수, BPM, 브라우저 타이머 속도와 무관하다.
    const leadBeats=2;
    function cuePhase(left) {
        if (left>leadBeats || left<=-.45) return null;
        const progress=1-Math.max(0,left)/leadBeats;
        return {
            rotation:90*progress,
            size:1+.52*(1-progress),
            landed:left<=0,
            pulse:Math.max(0,-left)/.45
        };
    }

    function positionAt(cfg,zones,bar) {
        const turn=Math.floor(bar/cfg.bars);
        if (cfg.mode==='move' && isDiagonal(cfg.move)) {
            const start=cfg.startAnchor ? zones.findIndex(z=>loc(z.anchor)===cfg.startAnchor) : 0;
            return zones[regionIndex(turn+Math.max(0,start),zones.length,'adjacent')];
        }
        return zones[regionIndex(turn,zones.length,cfg.move,cfg.seed)];
    }

    // 코드가 한 마디에 여럿이면 해당 박자에 실제로 울리는 코드만 참조한다.
    function plan(cfg, zones, step, bar, beat) {
        const zone = positionAt(cfg,zones,bar);
        const free = cfg.mode==='move' || (cfg.alternate && bar%2===0);
        const due = cfg.beats==='change' ? beat===step.beat : cfg.beats.includes(String(beat+1));
        if (free || !due) return {zone,free};
        const chord = step.chord;
        let indexes = chord.intervals.map((_,i)=>i).filter(i=>cfg.tones.includes(chord.intervals[i].at(-1)));
        if (cfg.tones==='all') indexes=chord.midi.map((_,i)=>i);
        // 실제로 없는 도수는 만들어 내지 않는다. 해당 박을 쉼으로 안내.
        if (!indexes.length) return {zone,rest:true,reason:'chord'};
        const order = hash(cfg.seed,bar*4+beat);
        const middle = (zone.lo+zone.hi)/2;
        for(let i=0;i<indexes.length;i++) {
            const k = indexes[(order+i)%indexes.length];
            const points = zone.points.filter(p=>p.pc===mod(chord.midi[k]));
            if (!points.length) continue;
            if (zone.whole) return {zone,point:points[0],targets:points,k,chord,role:chord.intervals[k]};
            const distance = p => Math.abs(p.f-middle)+Math.abs(p.s-2)*.75;
            points.sort((a,b)=>distance(a)-distance(b));
            const point = points[cfg.tones.length===1 ? 0 : (order>>>10)%Math.min(points.length,3)];
            return {zone,point,k,chord,role:chord.intervals[k]};
        }
        return {zone,rest:true,reason:'position'};
    }
    function matches(goal,midi,cell) {
        if (!goal.point) return false;
        if (goal.zone.whole) return cell
            ? goal.targets.some(p=>p.s===cell.s && p.f===cell.f)
            : mod(midi)===goal.point.pc;
        return cell ? loc(cell)===loc(goal.point) : midi===goal.point.midi;
    }
    return {board, deck, choose, review, regions, plan, positionAt, matches, loc, mod, natural, chromatic, isDiagonal, bridge,
        leadBeats, cuePhase};
})();
if (typeof module !== 'undefined') module.exports = TrainerEngine;
